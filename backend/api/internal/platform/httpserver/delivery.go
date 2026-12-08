package httpserver

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/easyhaloo/agentforge/backend/api/internal/comments"
	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/events"
	"github.com/easyhaloo/agentforge/backend/api/internal/execution"
	"github.com/easyhaloo/agentforge/backend/api/internal/githttp"
	"github.com/easyhaloo/agentforge/backend/api/internal/identity"
	"github.com/easyhaloo/agentforge/backend/api/internal/issues"
	"github.com/easyhaloo/agentforge/backend/api/internal/labels"
	"github.com/easyhaloo/agentforge/backend/api/internal/milestones"
	"github.com/easyhaloo/agentforge/backend/api/internal/notifications"
	"github.com/easyhaloo/agentforge/backend/api/internal/pipeline"
	"github.com/easyhaloo/agentforge/backend/api/internal/platform/authz"
	"github.com/easyhaloo/agentforge/backend/api/internal/reactions"
	"github.com/easyhaloo/agentforge/backend/api/internal/tasks"
	"github.com/easyhaloo/agentforge/backend/api/internal/workspace"
)

type Principal = identity.Principal

type PrincipalResolver = identity.PrincipalResolver

type AccountRepository interface {
	CurrentAccount(context.Context, string) (identity.AccountContext, error)
}

type MembershipRepository interface {
	FindMemberMentions(context.Context, string, string) ([]identity.MemberMention, error)
	ListMembers(context.Context, string, int, int) ([]identity.OrganizationMember, error)
	UpdateMembership(context.Context, string, string, string, *string, *string) (identity.OrganizationMember, error)
	RemoveMembership(context.Context, string, string, string) error
	CreateInvitation(context.Context, string, string, string, string, string, time.Time) (identity.OrganizationInvitation, error)
	ListInvitations(context.Context, string, int, int) ([]identity.OrganizationInvitation, error)
	RevokeInvitation(context.Context, string, string, string) error
	ListMembershipAudit(context.Context, string, int, int) ([]identity.MembershipAuditEvent, error)
}

type ReviewerAuthorizer interface {
	IsActiveMember(context.Context, string, string) (bool, error)
}

type LocalAuthHandler interface {
	Login(http.ResponseWriter, *http.Request)
	Register(http.ResponseWriter, *http.Request)
}

type CommentRepository interface {
	Create(ctx context.Context, organizationID string, comment *comments.Comment) (*comments.Comment, error)
	List(ctx context.Context, organizationID string, resourceType comments.ResourceType, resourceID comments.ID) ([]*comments.Comment, error)
	Get(ctx context.Context, organizationID string, commentID comments.ID) (*comments.Comment, error)
	Update(ctx context.Context, organizationID string, comment *comments.Comment) (*comments.Comment, error)
	Delete(ctx context.Context, organizationID string, commentID comments.ID) error
	Minimize(ctx context.Context, organizationID string, commentID comments.ID, reason comments.MinimizedReason) (*comments.Comment, error)
	Unminimize(ctx context.Context, organizationID string, commentID comments.ID) (*comments.Comment, error)
}

type LabelRepository interface {
	Create(ctx context.Context, organizationID string, label *labels.Label) (*labels.Label, error)
	Get(ctx context.Context, organizationID string, labelID labels.ID) (*labels.Label, error)
	List(ctx context.Context, organizationID string, filter labels.ListFilter) ([]*labels.Label, error)
	Update(ctx context.Context, organizationID string, label *labels.Label) (*labels.Label, error)
	Delete(ctx context.Context, organizationID string, labelID labels.ID) error
	AddLabelToIssue(ctx context.Context, organizationID string, issueID string, labelID labels.ID) error
	RemoveLabelFromIssue(ctx context.Context, organizationID string, issueID string, labelID labels.ID) error
	GetLabelsForIssue(ctx context.Context, organizationID string, issueID string) ([]*labels.Label, error)
}

type MilestoneRepository interface {
	Create(ctx context.Context, organizationID string, milestone *milestones.Milestone) (*milestones.Milestone, error)
	Get(ctx context.Context, organizationID string, milestoneID milestones.ID) (*milestones.Milestone, error)
	List(ctx context.Context, organizationID, repository string, state milestones.State) ([]*milestones.Milestone, error)
	Update(ctx context.Context, organizationID string, milestone *milestones.Milestone) (*milestones.Milestone, error)
	Delete(ctx context.Context, organizationID string, milestoneID milestones.ID) error
	Close(ctx context.Context, organizationID string, milestoneID milestones.ID, closedAt time.Time) (*milestones.Milestone, error)
	SetMilestone(ctx context.Context, organizationID, issueID, milestoneID string) error
	ClearMilestone(ctx context.Context, organizationID, issueID string) error
	GetProgress(ctx context.Context, organizationID string, milestoneID milestones.ID) (*milestones.Progress, error)
}

type ReactionRepository interface {
	Add(ctx context.Context, organizationID string, reaction *reactions.Reaction) (*reactions.Reaction, error)
	List(ctx context.Context, organizationID string, reactableType reactions.ReactableType, reactableID reactions.ID) ([]*reactions.Reaction, error)
	RemoveOwn(ctx context.Context, organizationID string, resourceType reactions.ReactableType, resourceID, reactionID reactions.ID, userID string) error
}

type EventRepository interface {
	Record(ctx context.Context, organizationID string, event *events.Event) error
	List(ctx context.Context, organizationID string, issueID string) ([]*events.Event, error)
	ListByType(ctx context.Context, organizationID string, issueID string, eventType events.EventType) ([]*events.Event, error)
}

type NotificationRepository = notifications.Repository

type DeliveryDependencies struct {
	Repository        delivery.Repository
	Identity          identity.PrincipalResolver
	RevokeSession     func(context.Context, string) error
	CSRF              identity.CSRFValidator
	AllowedOrigin     string
	SSO               map[string]identity.OIDCHandler
	LocalAuth         LocalAuthHandler
	Membership        MembershipRepository
	Account           AccountRepository
	Settings          SettingsRepository
	NotificationEmail NotificationEmailRepository
	Git               delivery.GitProvider
	IntegrationGit    delivery.IntegrationGitProvider
	GitHTTP           *githttp.Transport
	GitCredentials    GitCredentialStore
	Evaluator         delivery.Evaluator
	Evidence          delivery.EvidenceStore
	Reviewers         ReviewerAuthorizer
	WebhookDirectory  string
	Runs              execution.Store
	Pipelines         pipeline.Store
	Catalog           delivery.RepositoryCatalog
	Preview           delivery.RepositoryPreviewReader
	Locker            delivery.ChangesetLocker
	Workspaces        workspace.Repository
	Tasks             *tasks.PostgresStore
	IssueRepo         issues.Repository
	IssueDetailRepo   issues.DetailRepository
	ProjectRepo       issues.ProjectRepository
	CommentRepo       CommentRepository
	LabelRepo         LabelRepository
	MilestoneRepo     MilestoneRepository
	ReactionRepo      ReactionRepository
	EventRepo         EventRepository
	NotificationRepo  NotificationRepository

	RepositoryWebhooks RepositoryWebhookStore

	// Organization lifecycle store and settings. Lifecycle is nil when the
	// lifecycle endpoints are unavailable; OrganizationDeletionGrace backs
	// slug redirect reservations and the deletion deadline.
	Lifecycle                 OrganizationLifecycleStore
	OrganizationDeletionGrace time.Duration
	// OrgSelfServiceCreate enables POST /api/v1/organizations.
	OrgSelfServiceCreate bool

	// IdentityAdmin gates /api/v1/admin/identity and the org identity-health
	// banner endpoint. Nil disables both surfaces.
	IdentityAdmin *identityAdmin
}

type storedChangesetResponse struct {
	Checks     *delivery.CommitChecksSummary `json:"checks,omitempty"`
	PullNumber *int64                        `json:"pull_number,omitempty"`
	Changeset  *delivery.Changeset           `json:"changeset"`
	Status     string                        `json:"status"`
	Version    int64                         `json:"version"`
	CreatedAt  time.Time                     `json:"created_at"`
	UpdatedAt  time.Time                     `json:"updated_at"`
}

type changesetListResponse struct {
	Items       []storedChangesetResponse `json:"items"`
	Total       int                       `json:"total"`
	Limit       int                       `json:"limit"`
	Offset      int                       `json:"offset"`
	OpenCount   *int                      `json:"open_count,omitempty"`
	ClosedCount *int                      `json:"closed_count,omitempty"`
}

type createChangesetRequest struct {
	Targets         []createTargetRequest `json:"targets,omitempty"`
	Repository      string                `json:"repository"`
	Title           string                `json:"title"`
	SourceBranch    *string               `json:"source_branch,omitempty"`
	BaseBranch      *string               `json:"base_branch,omitempty"`
	ExpectedHeadSHA *string               `json:"expected_head_sha,omitempty"`
	IssueNumber     *int32                `json:"issue_number,omitempty"`
	Description     *string               `json:"description,omitempty"`
	Draft           *bool                 `json:"draft,omitempty"`
}

type problemResponse struct {
	Type   string `json:"type"`
	Title  string `json:"title"`
	Status int    `json:"status"`
	Detail string `json:"detail,omitempty"`
}

func newDeliveryHandler(deps DeliveryDependencies) http.Handler {
	mux := http.NewServeMux()
	deps.pipelineRoutes(mux)
	deps.executionRoutes(mux)
	deps.mergePreviewRoutes(mux)
	deps.repositoryWebhookRoutes(mux)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/workspaces", deps.createWorkspace)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/workspaces/{workspaceID}", deps.getWorkspaceHandler)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/workspaces/{workspaceID}/tree", deps.listWorkspaceTree)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/workspaces/{workspaceID}/diff", deps.getWorkspaceDiff)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/workspaces/{workspaceID}/changesets", deps.createWorkspaceChangeset)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/workspaces/{workspaceID}/files", deps.readWorkspaceFile)
	mux.HandleFunc("PUT /api/v1/organizations/{organizationID}/workspaces/{workspaceID}/files", deps.writeWorkspaceFile)
	deps.taskExecutionRoutes(mux)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/members", deps.listMembers)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/members/{userID}", deps.updateMember)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/members/{userID}", deps.removeMember)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/invitations", deps.listInvitations)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/invitations", deps.createInvitation)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/invitations/{invitationID}", deps.revokeInvitation)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/membership-audit", deps.listMembershipAudit)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories", deps.listRepositories)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/refs", deps.listRepositoryRefs)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/settings", deps.repositorySettings)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/settings", deps.updateRepositorySettings)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/actions", deps.listRepositoryActions)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/actions/workflows", deps.listRepositoryWorkflows)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/tree", deps.listRepositoryTree)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/blob", deps.readRepositoryBlob)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/history", deps.listRepositoryHistory)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/commit-issues", deps.listCommitIssues)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/commit/{sha}", deps.getRepositoryCommit)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/compare", deps.compareRepositoryCommits)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/file-history", deps.listRepositoryFileHistory)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/blame", deps.blameRepositoryFile)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/repositories", deps.registerRepository)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/changesets", deps.listChangesets)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets", deps.createChangeset)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/changesets/{id}", deps.getChangeset)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/changesets/{id}/comparison", deps.getChangesetComparison)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/revisions", deps.addRevision)
	mux.HandleFunc("PUT /api/v1/organizations/{organizationID}/changesets/{id}/files", deps.saveChangesetFile)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/evaluations", deps.recordEvaluation)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/evidence", deps.attachEvidence)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/reviews", deps.submitReview)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/reviews/{reviewID}/decision", deps.decideReview)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/changesets/{id}/merge", deps.getPullMergeMessage)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/merge", deps.mergeChangeset)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/changesets/{id}/pull-request/required-workflows", deps.getPullRequestRequiredWorkflows)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/pull-request/update-branch", deps.updatePullRequestBranch)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/state", deps.changeChangesetState)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/pull-request/state", deps.changePRState)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/changesets/{id}/pull-request/title", deps.changePRTitle)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/changesets/{id}/pull-request/base", deps.changePullRequestBase)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/changesets/{id}/pull-request/comments", deps.addPRComment)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/changesets/{id}/pull-request/comments/{commentID}/resolution", deps.setPRCommentResolution)

	// Issue tracking routes
	deps.registerAdminIdentity(mux)
	deps.registerOrganizationIdentityHealth(mux)
	deps.registerOrganizationLifecycleRoutes(mux)
	deps.registerIssueDetail(mux)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issue-attachments", deps.stageIssueAttachment)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issue-attachments/{attachmentID}", deps.getIssueAttachment)
	deps.registerIssueProjects(mux)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues", deps.listIssues)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues/member-mentions", deps.findIssueMemberMentions)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues/references", deps.issueReferences)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues/github-reference", deps.resolveGitHubIssueReference)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues/github-pull-search", deps.searchGitHubPullReferences)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issues", deps.createIssue)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues/{number}", deps.getIssue)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/issues/{number}", deps.updateIssue)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issues/{number}/close", deps.closeIssue)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issues/{number}/reopen", deps.reopenIssue)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issues/{number}/lock", deps.lockIssue)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/issues/{number}/lock", deps.unlockIssue)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issues/{number}/assignees", deps.addAssignees)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/issues/{number}/assignees", deps.removeAssignees)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issues/{number}/labels", deps.addLabelsToIssue)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/issues/{number}/labels/{labelName}", deps.removeLabelFromIssue)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues/{number}/timeline", deps.getIssueTimeline)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues/{number}/subscription", deps.getIssueSubscription)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issues/{number}/subscription", deps.subscribeToIssue)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/issues/{number}/subscription", deps.unsubscribeFromIssue)

	// Notification routes
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/watch", deps.repositoryWatch)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/watch", deps.repositoryWatch)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/notifications", deps.listNotifications)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/notifications/{id}/read", deps.markNotificationAsRead)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/notifications/read-all", deps.markAllNotificationsAsRead)

	// Comment routes
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues/{number}/comments", deps.listComments)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issues/{number}/comments", deps.createComment)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/comments/{commentID}", deps.getComment)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/comments/{commentID}", deps.updateComment)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/comments/{commentID}", deps.deleteComment)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/comments/{commentID}/minimize", deps.minimizeComment)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/comments/{commentID}/minimize", deps.unminimizeComment)

	// Reaction routes
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/issues/{number}/reactions", deps.listReactions)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/issues/{number}/reactions", deps.addReaction)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/issues/{number}/reactions/{reactionID}", deps.removeReaction)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/comments/{commentID}/reactions", deps.listReactions)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/comments/{commentID}/reactions", deps.addReaction)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/comments/{commentID}/reactions/{reactionID}", deps.removeReaction)

	// Label routes
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/labels", deps.listLabels)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/labels", deps.createLabel)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/labels/{name}", deps.updateLabel)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/labels/{name}", deps.deleteLabel)

	// Milestone routes
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/milestones", deps.listMilestones)
	mux.HandleFunc("POST /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/milestones", deps.createMilestone)
	mux.HandleFunc("GET /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/milestones/{milestoneID}", deps.getMilestone)
	mux.HandleFunc("PATCH /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/milestones/{milestoneID}", deps.updateMilestone)
	mux.HandleFunc("DELETE /api/v1/organizations/{organizationID}/repositories/{owner}/{repo}/milestones/{milestoneID}", deps.deleteMilestone)

	return mux
}

type repositoryRegistrationRequest struct {
	Slug          string `json:"slug"`
	DefaultBranch string `json:"default_branch"`
	Visibility    string `json:"visibility"`
	Fork          bool   `json:"fork"`
	Description   string `json:"description"`
	Initialize    *struct {
		Template           string `json:"template"`
		IncludeAllBranches bool   `json:"include_all_branches"`
		Readme             bool   `json:"readme"`
		Gitignore          string `json:"gitignore"`
		License            string `json:"license"`
	} `json:"initialize"`
}

func (d DeliveryDependencies) listRepositories(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, false)
	if !ok {
		return
	}
	if d.Catalog == nil {
		writeProblem(w, 503, "Repository catalog unavailable", "Repository metadata storage is not configured")
		return
	}
	items, err := d.Catalog.ListRepositories(r.Context(), principal.OrganizationID)
	if err != nil {
		writeProblem(w, 500, "Unable to list repositories", "The repository catalog query failed")
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	if r.URL.Query().Get("details") == "1" {
		writeJSON(w, 200, map[string]any{"items": d.repositorySummaries(r.Context(), principal.OrganizationID, items)})
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}
func (d DeliveryDependencies) registerRepository(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	if principal.Role != "owner" && principal.Role != "admin" {
		writeProblem(w, 403, "Insufficient permissions", "Only organization owners and administrators can register repositories")
		return
	}
	if d.Catalog == nil || d.Git == nil {
		writeProblem(w, 503, "Repository integration unavailable", "A repository catalog and trusted Git provider are required")
		return
	}
	var input repositoryRegistrationRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	input.Slug = strings.TrimSpace(input.Slug)
	input.DefaultBranch = strings.TrimSpace(input.DefaultBranch)
	switch input.Visibility {
	case "", "public", "private":
	default:
		writeProblem(w, http.StatusBadRequest, "Invalid repository visibility", "visibility must be public, private, or empty")
		return
	}
	input.Description = strings.TrimSpace(input.Description)
	if utf8.RuneCountInString(input.Description) > 350 || strings.ContainsRune(input.Description, 0) {
		writeProblem(w, 422, "Invalid description", "Repository descriptions must be at most 350 characters")
		return
	}
	if input.Initialize != nil {
		d.initializeRepository(w, r, principal, input)
		return
	}
	if _, err := d.Git.ResolveRevision(r.Context(), principal.OrganizationID, input.Slug, input.DefaultBranch); err != nil {
		writeProblem(w, 422, "Repository not available", "The repository must exist under the configured organization Git root and its default branch must resolve")
		return
	}
	item, err := d.Catalog.RegisterRepository(r.Context(), delivery.RepositoryMetadata{
		OrganizationID: principal.OrganizationID,
		Slug:           input.Slug,
		DefaultBranch:  input.DefaultBranch,
		Visibility:     input.Visibility,
		Fork:           input.Fork,
		CreatedBy:      principal.UserID,
		Description:    input.Description,
	})
	if errors.Is(err, delivery.ErrVersionConflict) {
		writeProblem(w, 409, "Repository already registered", "This repository is already registered for the organization")
		return
	}
	if err != nil {
		writeProblem(w, 500, "Unable to register repository", "Repository metadata could not be persisted")
		return
	}
	writeJSON(w, 201, item)
}

// maxChangesetQueryLength bounds the free-text q filter, counted in characters.
const maxChangesetQueryLength = 200

func (d DeliveryDependencies) listChangesets(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, false)
	if !ok {
		return
	}
	if d.Repository == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Delivery storage unavailable", "The delivery repository is not configured")
		return
	}
	limit, offset := 20, 0
	var err error
	if raw := r.URL.Query().Get("limit"); raw != "" {
		limit, err = strconv.Atoi(raw)
		if err != nil {
			writeProblem(w, http.StatusBadRequest, "Invalid limit", "limit must be an integer")
			return
		}
	}
	if raw := r.URL.Query().Get("offset"); raw != "" {
		offset, err = strconv.Atoi(raw)
		if err != nil {
			writeProblem(w, http.StatusBadRequest, "Invalid offset", "offset must be an integer")
			return
		}
	}
	values := r.URL.Query()
	filter := delivery.ListFilter{
		Repository: values.Get("repository"),
		Status:     delivery.Lifecycle(values.Get("status")),
		Reviewer:   values.Get("reviewer"),
		Author:     values.Get("author"),
		Sort:       delivery.ListSort(values.Get("sort")),
		Query:      values.Get("q"),
		State:      values.Get("state"),
		Kind:       values.Get("kind"),
	}
	if filter.Status != "" && !filter.Status.Valid() {
		writeProblem(w, http.StatusBadRequest, "Invalid status", "status must be one of draft, evaluation_pending, evaluation_failed, evidence_required, review_required, in_review, changes_requested, ready_to_merge, merged, closed")
		return
	}
	if filter.State != "" && filter.State != "open" && filter.State != "closed" {
		writeProblem(w, http.StatusBadRequest, "Invalid state", "state must be open or closed")
		return
	}
	if filter.Kind != "" && filter.Kind != "all" && filter.Kind != "pr" && filter.Kind != "changeset" {
		writeProblem(w, http.StatusBadRequest, "Invalid kind", "kind must be all, pr, or changeset")
		return
	}
	if utf8.RuneCountInString(filter.Query) > maxChangesetQueryLength {
		writeProblem(w, http.StatusBadRequest, "Invalid query", fmt.Sprintf("q must be at most %d characters", maxChangesetQueryLength))
		return
	}
	if !filter.Sort.Valid() {
		writeProblem(w, http.StatusBadRequest, "Invalid sort", "sort must be updated-desc, created-desc, or created-asc")
		return
	}
	if !utf8.ValidString(filter.Author) || strings.ContainsRune(filter.Author, 0) {
		writeProblem(w, http.StatusBadRequest, "Invalid author", "author must be valid UTF-8 text")
		return
	}
	if filter.Author == "me" {
		filter.Author = principal.UserID
	}
	if filter.Reviewer == "me" {
		filter.Reviewer = principal.UserID
	}
	items, counts, err := d.Repository.List(r.Context(), principal.OrganizationID, filter, limit, offset)
	if errors.Is(err, delivery.ErrInvalidInput) {
		writeProblem(w, http.StatusBadRequest, "Invalid pagination", err.Error())
		return
	}
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to list changesets", "The changeset query failed")
		return
	}
	response := changesetListResponse{Items: make([]storedChangesetResponse, 0, len(items)), Total: counts.Total, Limit: limit, Offset: offset}
	if filter.Repository != "" {
		response.OpenCount, response.ClosedCount = &counts.Open, &counts.Closed
	}
	for _, item := range items {
		response.Items = append(response.Items, toChangesetResponse(item))
	}
	writeJSON(w, http.StatusOK, response)
}

func (d DeliveryDependencies) createChangeset(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	if d.Repository == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Delivery storage unavailable", "The delivery repository is not configured")
		return
	}
	var input createChangesetRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	if !wellFormedText(input.Title) || (input.Description != nil && !wellFormedText(*input.Description)) {
		writeProblem(w, http.StatusBadRequest, "Invalid changeset text", "Title and description must be valid text without NUL characters")
		return
	}
	if input.Targets != nil {
		if len(input.Targets) == 0 || input.Repository != "" || input.BaseBranch != nil || input.SourceBranch != nil || input.ExpectedHeadSHA != nil || input.IssueNumber != nil {
			writeProblem(w, http.StatusBadRequest, "Invalid changeset targets", "Supply at least one target and put repository and branch fields inside targets")
			return
		}
		input.Repository = input.Targets[0].Repository
	}
	if input.IssueNumber != nil {
		if *input.IssueNumber <= 0 || input.BaseBranch == nil {
			writeProblem(w, http.StatusBadRequest, "Invalid linked issue", "A positive issue number can be linked only when creating a pull request")
			return
		}
		if principal.Role != "owner" && principal.Role != "admin" {
			writeProblem(w, http.StatusForbidden, "Insufficient permissions", "Only organization owners and admins can link pull requests to issues")
			return
		}
		if d.IssueDetailRepo == nil {
			writeProblem(w, http.StatusServiceUnavailable, "Issue detail unavailable", "The issue detail repository is not configured")
			return
		}
	}
	id, err := newID()
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to create changeset", "An identifier could not be generated")
		return
	}
	if input.Targets == nil && d.Catalog != nil {
		repositories, catalogErr := d.Catalog.ListRepositories(r.Context(), principal.OrganizationID)
		if catalogErr != nil {
			writeProblem(w, 503, "Repository catalog unavailable", "Registered repositories could not be verified")
			return
		}
		registered := false
		for _, repository := range repositories {
			if repository.Slug == strings.TrimSpace(input.Repository) {
				registered = true
				break
			}
		}
		if !registered {
			writeProblem(w, 422, "Repository is not registered", "Register this repository with the organization before creating a changeset")
			return
		}
	}
	changeset, err := delivery.NewChangeset(delivery.ID(id), strings.TrimSpace(input.Repository), strings.TrimSpace(input.Title), principal.UserID, time.Now().UTC())
	if err != nil {
		writeProblem(w, http.StatusBadRequest, "Invalid changeset", err.Error())
		return
	}

	if input.Description != nil {
		changeset.Description = *input.Description
	}
	if input.Draft != nil {
		changeset.Draft = *input.Draft
	}
	if input.Targets != nil {
		if !d.createTargetRevision(w, r, principal, changeset, input.Targets) {
			return
		}
	} else if input.BaseBranch != nil {
		if d.Git == nil {
			writeProblem(w, http.StatusServiceUnavailable, "Git provider unavailable", "Configure the trusted Git provider before creating pull requests")
			return
		}
		if input.SourceBranch == nil || strings.TrimSpace(*input.SourceBranch) == "" {
			writeProblem(w, http.StatusBadRequest, "Source branch required", "Pull requests require both base_branch and source_branch")
			return
		}
		baseBranch := strings.TrimSpace(*input.BaseBranch)
		sourceBranch := strings.TrimSpace(*input.SourceBranch)

		if !validPullBranch(baseBranch) || !validPullBranch(sourceBranch) || baseBranch == sourceBranch || input.ExpectedHeadSHA == nil || *input.ExpectedHeadSHA == "" {
			writeProblem(w, 400, "Invalid pull request branches", "Distinct published branches and the compared head SHA are required")
			return
		}
		release, locked := d.lockPullRequestBranches(w, r, principal.OrganizationID, changeset.Repository)
		if !locked {
			return
		}
		defer release()
		baseRevision, err := d.Git.ResolveRevision(r.Context(), principal.OrganizationID, changeset.Repository, "refs/heads/"+baseBranch)
		if err != nil {
			writeProblem(w, http.StatusUnprocessableEntity, "Base branch unavailable", "The base branch could not be resolved in the configured repository")
			return
		}
		sourceRevision, err := d.Git.ResolveRevision(r.Context(), principal.OrganizationID, changeset.Repository, "refs/heads/"+sourceBranch)
		if err != nil {
			writeProblem(w, http.StatusUnprocessableEntity, "Source branch unavailable", "The source branch could not be resolved in the configured repository")
			return
		}

		if *input.ExpectedHeadSHA != sourceRevision.CommitSHA {
			writeProblem(w, 409, "Source branch moved", "Compare the current source branch before creating this pull request")
			return
		}

		// Validate non-empty three-dot diff
		if d.Preview == nil {
			writeProblem(w, http.StatusServiceUnavailable, "Repository preview unavailable", "A Git preview reader is required to verify the diff")
			return
		}
		comparison, err := d.compareCommits(r.Context(), principal.OrganizationID, changeset.Repository, baseRevision.CommitSHA, sourceRevision.CommitSHA, "merge-base", false)
		if err != nil {
			writeProblem(w, http.StatusUnprocessableEntity, "Branch comparison failed", "Could not compute the three-dot diff between base and source branches")
			return
		}
		if comparison.Patch == "" {
			writeProblem(w, http.StatusUnprocessableEntity, "Empty diff", "The source branch has no commits ahead of the base branch")
			return
		}

		// Create PullRequest metadata
		changeset.PullRequest = &delivery.PullRequest{
			BaseBranch:   baseBranch,
			SourceBranch: sourceBranch,
			Description:  changeset.Description,
			Draft:        changeset.Draft,
			Closed:       false,
			Comments:     []delivery.PRComment{},
		}

		// Add initial revision
		revisionID, err := newID()
		if err != nil {
			writeProblem(w, http.StatusInternalServerError, "Unable to create revision", "An identifier could not be generated")
			return
		}
		if err = changeset.AddPullRequestRevision(delivery.ID(revisionID), sourceRevision, baseRevision.CommitSHA, principal.UserID, time.Now().UTC()); err != nil {
			writeDeliveryError(w, err)
			return
		}
	} else if input.SourceBranch != nil && strings.TrimSpace(*input.SourceBranch) != "" {
		// Legacy: source_branch without base_branch (non-PR changeset with initial revision)
		if d.Git == nil {
			writeProblem(w, http.StatusServiceUnavailable, "Git provider unavailable", "Configure the trusted Git provider before creating changesets with source branches")
			return
		}
		sourceBranch := strings.TrimPrefix(strings.TrimSpace(*input.SourceBranch), "refs/heads/")
		if !validPullBranch(sourceBranch) {
			writeProblem(w, 400, "Invalid source branch", "source_branch must name a Git branch")
			return
		}
		changeset.SourceBranch = sourceBranch
		revision, err := d.Git.ResolveRevision(r.Context(), principal.OrganizationID, changeset.Repository, "refs/heads/"+sourceBranch)
		if err != nil {
			writeProblem(w, http.StatusUnprocessableEntity, "Source branch unavailable", "The source branch could not be resolved in the configured repository")
			return
		}
		revisionID, err := newID()
		if err != nil {
			writeProblem(w, http.StatusInternalServerError, "Unable to create revision", "An identifier could not be generated")
			return
		}
		if err = changeset.AddGitRevision(delivery.ID(revisionID), sourceBranch, revision.CommitSHA, revision.ParentSHA, principal.UserID, time.Now().UTC()); err != nil {
			writeDeliveryError(w, err)
			return
		}
	}

	var stored delivery.StoredChangeset
	if input.IssueNumber == nil {
		stored, err = d.Repository.Create(r.Context(), principal.OrganizationID, changeset)
	} else {
		stored, err = d.IssueDetailRepo.CreateLinkedPullRequest(r.Context(), issues.DetailScope{
			OrganizationID: principal.OrganizationID, Repository: changeset.Repository, Number: int(*input.IssueNumber),
			UserID: principal.UserID, CanManage: principal.Role == "owner" || principal.Role == "admin",
		}, changeset)
		if errors.Is(err, issues.ErrDetailNotFound) || errors.Is(err, issues.ErrDetailForbidden) {
			issueDetailError(w, err)
			return
		}
	}
	if errors.Is(err, delivery.ErrVersionConflict) {
		writeProblem(w, http.StatusConflict, "Changeset conflict", "A changeset with this identifier already exists in this organization")
		return
	}
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to create changeset", "The changeset could not be persisted")
		return
	}
	writeJSON(w, http.StatusCreated, toChangesetResponse(stored))
}

func (d DeliveryDependencies) getChangeset(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, false)
	if !ok {
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, toChangesetResponse(stored))
}

func (d DeliveryDependencies) addRevision(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	if d.Git == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Git provider unavailable", "Configure the trusted local Git provider before creating revisions")
		return
	}
	var input addRevisionRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	if len(stored.Changeset.Targets) != 0 {
		if !d.refreshTargetRevision(w, r, principal, stored.Changeset, input) {
			return
		}
	} else if input.Targets != nil {
		writeProblem(w, http.StatusBadRequest, "Invalid revision targets", "This changeset accepts a single ref")
		return
	} else if !d.addSingleRevision(w, r, principal, stored.Changeset, input.Ref) {
		return
	}
	updated, err := d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version)
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toChangesetResponse(updated))
}

func (d DeliveryDependencies) addSingleRevision(w http.ResponseWriter, r *http.Request, principal Principal, changeset *delivery.Changeset, ref string) bool {
	if pull := changeset.PullRequest; pull != nil {
		if ref != pull.SourceBranch {
			writeProblem(w, 422, "Invalid source branch", "Refresh from the pull request source branch")
			return false
		}
		ref = "refs/heads/" + pull.SourceBranch
	}
	revision, err := d.Git.ResolveRevision(r.Context(), principal.OrganizationID, changeset.Repository, ref)
	if err != nil {
		writeProblem(w, http.StatusUnprocessableEntity, "Git revision unavailable", "The requested ref could not be resolved in the organization's configured repository")
		return false
	}
	if current, ok := changeset.CurrentRevision(); changeset.PullRequest != nil && ok && current.CommitSHA == revision.CommitSHA {
		writeProblem(w, 409, "Revision unchanged", "The source branch has no new commit")
		return false
	}
	id, err := newID()
	if err != nil {
		writeProblem(w, 500, "Unable to create revision", "An identifier could not be generated")
		return false
	}
	if pull := changeset.PullRequest; pull != nil {
		base, baseErr := d.Git.ResolveRevision(r.Context(), principal.OrganizationID, changeset.Repository, "refs/heads/"+pull.BaseBranch)
		if baseErr != nil {
			writeProblem(w, http.StatusUnprocessableEntity, "Base branch unavailable", "The base branch could not be resolved")
			return false
		}
		err = changeset.AddPullRequestRevision(delivery.ID(id), revision, base.CommitSHA, principal.UserID, time.Now().UTC())
	} else {
		err = changeset.AddGitRevision(delivery.ID(id), revision.Ref, revision.CommitSHA, revision.ParentSHA, principal.UserID, time.Now().UTC())
	}
	if err != nil {
		writeDeliveryError(w, err)
		return false
	}
	return true
}

func (d DeliveryDependencies) saveChangesetFile(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	writer, supported := d.Git.(delivery.RepositoryFileWriter)
	if !supported {
		writeProblem(w, http.StatusServiceUnavailable, "Repository editing unavailable", "The configured Git provider does not support safe changeset writes")
		return
	}
	if d.Preview == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Repository preview unavailable", "A trusted repository preview reader is required to verify the base blob")
		return
	}
	var input struct {
		Path          string `json:"path"`
		BaseCommitSHA string `json:"base_commit_sha"`
		BaseBlobSHA   string `json:"base_blob_sha"`
		Signoff       bool   `json:"signoff"`
		Content       string `json:"content"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	if len(input.Content) > 1<<20 || !utf8.ValidString(input.Content) {
		writeProblem(w, http.StatusRequestEntityTooLarge, "File content too large or invalid", "WebIDE accepts UTF-8 text files up to 1 MiB")
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	if len(stored.Changeset.Targets) != 0 {
		writeProblem(w, http.StatusConflict, "Target branch update required", "Commit changes to a target source branch and refresh the changeset revision")
		return
	}
	if stored.Changeset.PullRequest != nil {
		writeProblem(w, http.StatusConflict, "Pull request edits require a source branch update", "Commit changes to the source branch and refresh the pull request")
		return
	}
	if stored.Changeset.Merge != nil {
		writeProblem(w, http.StatusConflict, "Changeset already merged", "A merged changeset cannot receive additional file revisions")
		return
	}
	revision, exists := stored.Changeset.CurrentRevision()
	if !exists || revision.CommitSHA == "" {
		writeProblem(w, http.StatusConflict, "Revision required", "Resolve an initial Git revision before editing files")
		return
	}
	if input.BaseCommitSHA != revision.CommitSHA {
		writeProblem(w, http.StatusConflict, "Stale editor revision", "The changeset revision advanced; reload the file before saving")
		return
	}
	_, currentBlob, readErr := d.Preview.ReadBlob(r.Context(), principal.OrganizationID, stored.Changeset.Repository, revision.CommitSHA, input.Path, 1<<20)
	if readErr != nil || currentBlob != input.BaseBlobSHA {
		writeProblem(w, http.StatusConflict, "Stale file content", "The file changed or is not a regular text blob at the current changeset revision")
		return
	}
	policy, release, err := d.lockBranchWritePolicy(r.Context(), principal.OrganizationID, stored.Changeset.Repository)
	if err != nil {
		writeProblem(w, http.StatusServiceUnavailable, "Repository policy lock unavailable", "The repository policy could not be safely locked for the file update")
		return
	}
	defer release()
	signoff, ok := d.webCommitSignoff(w, r, principal, policy.WebCommitSignoffRequired, input.Signoff)
	if !ok {
		return
	}
	check := func(ref string, creating bool) error {
		if err := policy.CheckBranchWrite(ref, creating); err != nil {
			return err
		}
		if creating && githttp.LinearHistoryRule(policy.RefRules, strings.TrimPrefix(ref, "refs/heads/"), policy.DefaultBranch) != "" {
			git, ok := writer.(*delivery.LocalGitProvider)
			if !ok {
				return delivery.ErrProviderUnavailable
			}
			// The editor introduces one single-parent commit. Check any history
			// under its parent that is not yet reachable from a branch.
			return git.CheckLinearHistory(r.Context(), principal.OrganizationID, stored.Changeset.Repository, "", revision.CommitSHA)
		}
		return nil
	}
	result, err := writer.SaveTextFile(r.Context(), principal.OrganizationID, stored.Changeset.Repository, string(stored.Changeset.ID), revision.CommitSHA, input.BaseBlobSHA, input.Path, []byte(input.Content), check, signoff)
	if writeBranchRuleConflict(w, err) {
		return
	}
	if errors.Is(err, delivery.ErrWriteConflict) {
		writeProblem(w, http.StatusConflict, "Concurrent file update", "The changeset branch or file changed while saving; reload and reapply your edits")
		return
	}
	if errors.Is(err, delivery.ErrWriteInvalid) {
		writeProblem(w, http.StatusBadRequest, "Invalid file update", "Only normalized paths to existing regular UTF-8 text files up to 1 MiB can be edited")
		return
	}
	if err != nil {
		writeProblem(w, http.StatusServiceUnavailable, "Unable to save file", "The trusted Git provider could not complete the lease-protected write")
		return
	}
	id, err := newID()
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to record file revision", "An identifier could not be generated")
		return
	}
	if err = stored.Changeset.AddGitRevision(delivery.ID(id), result.Branch, result.CommitSHA, revision.CommitSHA, principal.UserID, time.Now().UTC()); err != nil {
		writeDeliveryError(w, err)
		return
	}
	var updated delivery.StoredChangeset
	if repo, ok := d.Repository.(interface {
		UpdateWebFileRevision(context.Context, string, *delivery.Changeset, int64, delivery.GitFileWrite) (delivery.StoredChangeset, error)
	}); ok {
		updated, err = repo.UpdateWebFileRevision(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version, result)
	} else {
		updated, err = d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version)
	}
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"changeset":  toChangesetResponse(updated),
		"path":       input.Path,
		"branch":     result.Branch,
		"commit_sha": result.CommitSHA,
		"blob_sha":   result.BlobSHA,
	})
}

func (d DeliveryDependencies) recordEvaluation(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	if d.Evaluator == nil || d.Git == nil {
		writeProblem(w, 503, "Evaluation worker unavailable", "A trusted evaluation adapter and Git provider are required")
		return
	}
	if d.Evidence == nil {
		writeProblem(w, 503, "Evidence storage unavailable", "A content-addressed evidence store is not configured")
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	revision, exists := stored.Changeset.CurrentRevision()
	if !exists || revision.CommitSHA == "" {
		writeProblem(w, 409, "Revision required", "Resolve a Git commit before evaluating this changeset")
		return
	}
	evaluationID, err := newID()
	if err != nil {
		writeProblem(w, 500, "Unable to create evaluation job", "An identifier could not be generated")
		return
	}
	result, baseSHA, ok := d.evaluateRevision(w, r, principal.OrganizationID, stored.Changeset, revision, evaluationID)
	if !ok {
		return
	}
	status := delivery.EvaluationFailed
	if result.Passed {
		status = delivery.EvaluationPassed
	}
	if err = stored.Changeset.RecordEvaluationAgainstBase(delivery.ID(evaluationID), revision.ID, baseSHA, status, result.Summary, principal.UserID, time.Now().UTC()); err != nil {
		writeDeliveryError(w, err)
		return
	}
	if len(result.Report) > 0 {
		artifact, putErr := d.Evidence.Put(r.Context(), principal.OrganizationID, string(stored.Changeset.ID), result.Report)
		if putErr != nil {
			writeProblem(w, 503, "Evidence storage failed", "The evaluation report could not be persisted")
			return
		}
		if status == delivery.EvaluationPassed {
			evidenceID, idErr := newID()
			if idErr != nil {
				writeProblem(w, 500, "Unable to record evidence", "An identifier could not be generated")
				return
			}
			if err = stored.Changeset.AttachEvidenceArtifact(delivery.ID(evidenceID), revision.ID, delivery.ID(evaluationID), "evaluation-report", artifact.URI, artifact.SHA256, artifact.Size, principal.UserID, time.Now().UTC()); err != nil {
				writeDeliveryError(w, err)
				return
			}
		}
	}
	updated, err := d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version)
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toChangesetResponse(updated))
}

func (d DeliveryDependencies) attachEvidence(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	if d.Evidence == nil {
		writeProblem(w, 503, "Evidence storage unavailable", "A content-addressed evidence store is not configured")
		return
	}
	var input struct {
		EvaluationID string `json:"evaluation_id"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	revision, exists := stored.Changeset.CurrentRevision()
	if !exists {
		writeProblem(w, 409, "Revision required", "A current revision is required")
		return
	}
	var report []byte
	for _, evaluation := range stored.Changeset.Evaluations {
		if string(evaluation.ID) == input.EvaluationID && evaluation.RevisionID == revision.ID && evaluation.Status == delivery.EvaluationPassed {
			report, _ = json.Marshal(evaluation)
		}
	}
	if len(report) == 0 {
		writeProblem(w, 409, "Passed evaluation required", "Evidence can only be derived from a persisted passing evaluation for the current revision")
		return
	}
	artifact, err := d.Evidence.Put(r.Context(), principal.OrganizationID, string(stored.Changeset.ID), report)
	if err != nil {
		writeProblem(w, 503, "Evidence storage failed", "The evidence artifact could not be persisted")
		return
	}
	id, err := newID()
	if err != nil {
		writeProblem(w, 500, "Unable to attach evidence", "An identifier could not be generated")
		return
	}
	if err = stored.Changeset.AttachEvidenceArtifact(delivery.ID(id), revision.ID, delivery.ID(input.EvaluationID), "evaluation-report", artifact.URI, artifact.SHA256, artifact.Size, principal.UserID, time.Now().UTC()); err != nil {
		writeDeliveryError(w, err)
		return
	}
	updated, err := d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version)
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toChangesetResponse(updated))
}

func (d DeliveryDependencies) submitReview(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	if d.Reviewers == nil {
		writeProblem(w, 503, "Review assignment unavailable", "Organization membership verification is not configured")
		return
	}
	var input struct {
		ReviewerID string `json:"reviewer_id"`
		Comment    string `json:"comment"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	active, err := d.Reviewers.IsActiveMember(r.Context(), principal.OrganizationID, input.ReviewerID)
	if err != nil {
		writeProblem(w, 503, "Review assignment unavailable", "The reviewer membership could not be verified")
		return
	}
	if !active {
		writeProblem(w, 422, "Invalid reviewer", "The assigned reviewer must be an active member of this organization")
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	revision, exists := stored.Changeset.CurrentRevision()
	if !exists {
		writeProblem(w, 409, "Revision required", "A current revision is required")
		return
	}
	id, err := newID()
	if err != nil {
		writeProblem(w, 500, "Unable to assign review", "An identifier could not be generated")
		return
	}
	if err = stored.Changeset.AssignReview(delivery.ID(id), revision.ID, input.ReviewerID, principal.UserID, input.Comment, time.Now().UTC()); err != nil {
		writeDeliveryError(w, err)
		return
	}
	updated, err := d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version)
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, toChangesetResponse(updated))
}

func (d DeliveryDependencies) decideReview(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	var input struct {
		Approved bool   `json:"approved"`
		Comment  string `json:"comment"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	if err := stored.Changeset.DecideReview(delivery.ID(r.PathValue("reviewID")), input.Approved, principal.UserID, input.Comment, time.Now().UTC()); err != nil {
		writeDeliveryError(w, err)
		return
	}
	updated, err := d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version)
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toChangesetResponse(updated))
}

func (d DeliveryDependencies) mergeChangeset(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	if d.Git == nil {
		writeProblem(w, 503, "Git provider unavailable", "A trusted Git provider is not configured")
		return
	}
	var input struct {
		TargetRef     string                   `json:"target_ref"`
		MergeMethod   string                   `json:"merge_method"`
		CommitMessage *pullMergeMessageRequest `json:"commit_message"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	if len(stored.Changeset.Targets) > 0 {
		if input.TargetRef != "" || input.MergeMethod != "" || input.CommitMessage != nil {
			writeProblem(w, 422, "Invalid merge options", "Each repository uses its recorded target branch and merge policy")
			return
		}
		d.mergeTargets(w, r, principal, stored)
		return
	}
	repo := stored.Changeset.Repository
	policy, unlockRepository, locked := d.lockBranchMergePolicy(w, r, principal.OrganizationID, repo)
	if !locked {
		return
	}
	unlockRepository = sync.OnceFunc(unlockRepository)
	defer unlockRepository()
	// Promotion can complete a Changeset without the Changeset advisory lock.
	// Refresh its state after taking the repository lock shared by both paths.
	stored, ok = d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	if stored.Changeset.Repository != repo {
		writeRepositoryError(w, delivery.ErrVersionConflict)
		return
	}
	allowedTarget := policy.DefaultBranch
	pull := stored.Changeset.PullRequest
	if allowedTarget != "" && pull != nil {
		allowedTarget = pull.BaseBranch
	}
	if allowedTarget == "" || input.TargetRef != allowedTarget {
		writeProblem(w, 422, "Invalid merge target", "Use the recorded target branch")
		return
	}
	if d.recoverPullMerge(w, r, principal.OrganizationID, stored, unlockRepository) {
		return
	}
	linear := githttp.LinearHistoryRule(policy.RefRules, allowedTarget, policy.DefaultBranch) != ""
	strategy := ""
	if input.MergeMethod != "" && input.MergeMethod != "merge" && input.MergeMethod != "squash" && input.MergeMethod != "rebase" {
		writeProblem(w, 422, "Invalid merge method", "Choose merge, squash, or rebase")
		return
	}
	hostedPull := pull != nil && d.repositoryHostingKind(r.Context(), delivery.RepositoryMetadata{OrganizationID: principal.OrganizationID, Slug: repo}) == "hosted"
	if hostedPull {
		methods := policy.MergeMethods.PullRequestMethods(policy.RefRules, allowedTarget, policy.DefaultBranch)
		method := input.MergeMethod
		if method == "" && len(methods) > 0 {
			method = methods[0]
		}
		if !slices.Contains(methods, method) {
			writeProblem(w, 409, "Merge method unavailable", "Choose an enabled method for this target branch")
			return
		}
		strategy = githttp.PullRequestMergeStrategy(method)
	} else if input.MergeMethod != "" {
		writeProblem(w, 409, "Merge method unavailable", "A native Git pull request is required to choose a merge method")
		return
	}
	revision, exists := stored.Changeset.CurrentRevision()
	if !exists || revision.CommitSHA == "" {
		writeProblem(w, 409, "Revision required", "A resolved Git revision is required")
		return
	}
	if err := stored.Changeset.ValidateMerge(); err != nil {
		writeDeliveryError(w, err)
		return
	}
	if err := githttp.CheckBranchMerge(policy.RefRules, allowedTarget, policy.DefaultBranch, pull != nil && pull.BaseBranch == allowedTarget, false); err != nil {
		writeProblem(w, http.StatusConflict, "Repository ruleset blocks merge", err.Error())
		return
	}
	if githttp.BranchRequiresConversationResolution(policy.RefRules, allowedTarget, policy.DefaultBranch) && stored.Changeset.HasUnresolvedPRConversations() {
		writeUnresolvedConversations(w)
		return
	}
	baseRef := allowedTarget
	if pull := stored.Changeset.PullRequest; pull != nil {
		baseRef = "refs/heads/" + allowedTarget
		source, err := d.Git.ResolveRevision(r.Context(), principal.OrganizationID, stored.Changeset.Repository, "refs/heads/"+pull.SourceBranch)
		if err != nil || source.CommitSHA != revision.CommitSHA {
			writeProblem(w, 409, "Source branch moved", "Refresh the pull request before merging")
			return
		}
	}
	baseRevision, baseErr := d.Git.ResolveRevision(r.Context(), principal.OrganizationID, stored.Changeset.Repository, baseRef)
	if baseErr != nil {
		writeProblem(w, 409, "Target branch unavailable", "The recorded base branch could not be resolved under the merge lock")
		return
	}
	currentEvaluation, hasEvaluation := stored.Changeset.LatestEvaluation(revision.ID)
	if !hasEvaluation || currentEvaluation.Status != delivery.EvaluationPassed || currentEvaluation.BaseSHA == "" || currentEvaluation.BaseSHA != baseRevision.CommitSHA {
		writeProblem(w, 409, "Evaluation is stale", "The target branch changed after evaluation; rerun trusted evaluation before merging")
		return
	}
	if !d.checkMergeWorkflows(w, r, principal.OrganizationID, repo, stored.Changeset, revision, baseRevision.CommitSHA, allowedTarget, policy) {
		return
	}
	if input.CommitMessage != nil && strategy != "merge-commit" && strategy != "squash" {
		writeProblem(w, 422, "Invalid commit message", "Only merge and squash commits support a custom message")
		return
	}
	if strategy != "" {
		message := stored.Changeset.PullMergeMessage(policy.MergeMessageFormats)
		if input.CommitMessage != nil {
			if input.CommitMessage.RevisionID != revision.ID || input.CommitMessage.BaseSHA != baseRevision.CommitSHA {
				writeProblem(w, 409, "Merge message is stale", "Refresh the pull request before merging")
				return
			}
			if input.CommitMessage.MergeCommitMessage != nil {
				text, valid := input.CommitMessage.Text()
				if !valid {
					writeProblem(w, 422, "Invalid commit message", "Provide a single-line commit title and a valid optional description")
					return
				}
				message.SetCustomMessage(text)
			}
		}
		d.mergeNativePull(w, r, principal.OrganizationID, principal.UserID, stored, revision, baseRevision.CommitSHA, strategy, message, unlockRepository)
		return
	}
	id, err := newID()
	if err != nil {
		writeProblem(w, 500, "Unable to record merge", "An identifier could not be generated")
		return
	}
	merge := d.Git.MergeRevision
	strategy = "merge-commit"
	if linear {
		git, ok := d.Git.(*delivery.LocalGitProvider)
		if !ok {
			writeProblem(w, 503, "Linear history check unavailable", "The Git provider cannot verify a linear merge")
			return
		}
		merge = git.FastForwardRevision
		strategy = "ff-only"
	}
	if err := policy.MergeMethods.CheckBranch(strategy, policy.RefRules, allowedTarget, policy.DefaultBranch); err != nil {
		writeProblem(w, 409, "Merge method disabled", err.Error())
		return
	}
	merged, err := merge(r.Context(), principal.OrganizationID, stored.Changeset.Repository, revision.CommitSHA, input.TargetRef, baseRevision.CommitSHA)
	if errors.Is(err, githttp.ErrLinearHistoryRequired) {
		writeProblem(w, 409, "Repository ruleset blocks merge", "Rebase the source onto the target with no merge commits and verify the new revision before merging")
		return
	}
	if err != nil {
		writeProblem(w, 409, "Git merge rejected", "The target branch could not be merged cleanly; no merge record was written")
		return
	}
	if err = stored.Changeset.CompleteMerge(delivery.ID(id), principal.UserID, merged.TargetRef, merged.CommitSHA, time.Now().UTC()); err != nil {
		writeDeliveryError(w, err)
		return
	}
	git, _ := d.Git.(*delivery.LocalGitProvider)
	var updated delivery.StoredChangeset
	if local, ok := d.Repository.(interface {
		CompleteLocalMerge(context.Context, string, delivery.StoredChangeset, string, *delivery.LocalGitProvider) (delivery.StoredChangeset, error)
	}); ok && git != nil {
		updated, err = local.CompleteLocalMerge(r.Context(), principal.OrganizationID, stored, baseRevision.CommitSHA, git)
	} else {
		updated, err = d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version)
	}
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	d.cleanupPullMerge(r.Context(), principal.OrganizationID, updated, git, unlockRepository)
	writeJSON(w, http.StatusOK, toChangesetResponse(updated))
}

func (d DeliveryDependencies) checkMergeWorkflows(w http.ResponseWriter, r *http.Request, org, repo string, changeset *delivery.Changeset, revision delivery.Revision, base, branch string, policy githttp.PushPolicy) bool {
	checks := githttp.BranchRequiredWorkflows(policy.RefRules, branch, policy.DefaultBranch)
	if len(checks) > 0 {
		local, _ := d.Git.(*delivery.LocalGitProvider)
		err := local.CheckRequiredWorkflowBase(r.Context(), org, repo, base, revision.CommitSHA, checks)
		if errors.Is(err, githttp.ErrStrictWorkflowBase) {
			writeProblem(w, 409, "Source branch is behind", err.Error())
			return false
		}
		if err != nil {
			writeProblem(w, 503, "Required workflows unavailable", "The source branch could not be verified")
			return false
		}
		store, ok := d.Runs.(interface {
			CheckRequiredWorkflows(context.Context, string, *delivery.Changeset, delivery.Revision, string, map[string]bool) error
		})
		if !ok {
			writeProblem(w, 503, "Required workflows unavailable", "The repository workflow results could not be verified")
			return false
		}
		err = store.CheckRequiredWorkflows(r.Context(), org, changeset, revision, base, checks)
		if errors.Is(err, githttp.ErrRequiredWorkflows) {
			writeProblem(w, 409, "Required workflows pending", err.Error())
			return false
		}
		if err != nil {
			writeProblem(w, 503, "Required workflows unavailable", "The repository workflow results could not be verified")
			return false
		}
	}
	return true
}

func (d DeliveryDependencies) lockBranchMergePolicy(w http.ResponseWriter, r *http.Request, org, repo string) (githttp.PushPolicy, func(), bool) {
	if d.Catalog == nil || d.Locker == nil {
		writeProblem(w, 503, "Repository merge lock unavailable", "A repository catalog and distributed lock are required before merging")
		return githttp.PushPolicy{}, nil, false
	}
	if catalog, ok := d.Catalog.(interface {
		LockGitPolicy(context.Context, string, string) (githttp.PushPolicy, func(), error)
	}); ok {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		policy, release, err := catalog.LockGitPolicy(ctx, org, repo)
		if err != nil {
			writeProblem(w, 503, "Repository merge lock unavailable", "The repository policy could not be safely locked for merge")
			return githttp.PushPolicy{}, nil, false
		}
		return policy, release, true
	}
	// Legacy catalogs can still merge if they have no enabled branch merge rules.
	repositories, err := d.Catalog.ListRepositories(r.Context(), org)
	if err != nil {
		writeProblem(w, 503, "Repository catalog unavailable", "The merge target could not be loaded")
		return githttp.PushPolicy{}, nil, false
	}
	var policy githttp.PushPolicy
	for _, repository := range repositories {
		if repository.Slug != repo {
			continue
		}
		for _, rule := range repository.RefRules {
			if rule.Enabled && rule.Target == "branch" && (rule.RestrictUpdate || rule.RequirePullRequest || rule.RequireMergeQueue || rule.RequireLinearHistory || rule.RequiredWorkflows != nil || len(rule.NamePatterns) > 0) {
				writeProblem(w, 503, "Repository merge lock unavailable", "The repository ruleset requires a policy lock")
				return githttp.PushPolicy{}, nil, false
			}
		}
		policy.DefaultBranch = repository.DefaultBranch
		policy.MergeMethods = repository.MergeMethods
		break
	}
	release, err := d.Locker.LockChangeset(r.Context(), org, "repository:"+repo)
	if err != nil {
		writeProblem(w, 503, "Repository merge lock unavailable", "The repository could not be safely locked for merge")
		return githttp.PushPolicy{}, nil, false
	}
	return policy, release, true
}

func (d DeliveryDependencies) getChangesetComparison(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, false)
	if !ok {
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	if len(stored.Changeset.Targets) != 0 {
		d.compareChangesetTargets(w, r, principal, stored.Changeset)
		return
	}
	if stored.Changeset.PullRequest == nil {
		writeProblem(w, http.StatusNotFound, "Not a pull request", "Only pull requests support this comparison")
		return
	}
	revision, exists := stored.Changeset.CurrentRevision()
	if !exists || revision.BaseSHA == "" {
		writeProblem(w, http.StatusConflict, "Revision required", "A pinned Git comparison is required")
		return
	}
	if d.Preview == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Repository preview unavailable", "A Git preview reader is required")
		return
	}
	comparison, err := d.compareCommits(r.Context(), principal.OrganizationID, stored.Changeset.Repository, revision.BaseSHA, revision.CommitSHA, "merge-base", true)
	if errors.Is(err, errCommitChecks) {
		writeChecksUnavailable(w)
		return
	}
	if err != nil {
		writeProblem(w, http.StatusUnprocessableEntity, "Comparison failed", "Could not compute the diff")
		return
	}
	writeJSON(w, http.StatusOK, comparison)
}

func (d DeliveryDependencies) lockPullRequestBranches(w http.ResponseWriter, r *http.Request, org, repo string) (func(), bool) {
	if catalog, ok := d.Catalog.(interface {
		LockPullRequestBranches(context.Context, string, string) (func(), error)
	}); ok {
		release, err := catalog.LockPullRequestBranches(r.Context(), org, repo)
		if err != nil {
			writeProblem(w, 503, "Pull request branches unavailable", "The repository branches could not be safely locked")
			return nil, false
		}
		return release, true
	}
	return func() {}, true
}

func (d DeliveryDependencies) changePRState(w http.ResponseWriter, r *http.Request) {
	d.changeState(w, r, true)
}

func (d DeliveryDependencies) changeChangesetState(w http.ResponseWriter, r *http.Request) {
	d.changeState(w, r, false)
}

func (d DeliveryDependencies) changeState(w http.ResponseWriter, r *http.Request, prOnly bool) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	var input struct {
		Action string `json:"action"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.Action != "close" && input.Action != "reopen" && input.Action != "ready" && input.Action != "draft" {
		writeProblem(w, http.StatusBadRequest, "Invalid action", "action must be ready, draft, close, or reopen")
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	if prOnly && stored.Changeset.PullRequest == nil {
		writeProblem(w, http.StatusBadRequest, "Not a pull request", "Only pull requests support state transitions")
		return
	}
	// Authorization: only author, owner or admin can transition
	if principal.UserID != stored.Changeset.CreatedBy && principal.Role != "owner" && principal.Role != "admin" {
		writeProblem(w, http.StatusForbidden, "Insufficient permissions", "Only the author, owner or admin can change changeset state")
		return
	}

	now := time.Now().UTC()
	var err error
	wasClosed := stored.Changeset.IsClosed()
	auditCount := len(stored.Changeset.Audit)
	switch input.Action {
	case "draft":
		err = stored.Changeset.SetDraftState(principal.UserID, now)
	case "ready":
		err = stored.Changeset.SetReadyState(principal.UserID, now)
	case "close":
		err = stored.Changeset.CloseChangeset(principal.UserID, now)
	case "reopen":
		err = stored.Changeset.ReopenChangeset(principal.UserID, now)
		if _, local := d.Git.(*delivery.LocalGitProvider); err == nil && local && wasClosed && stored.Changeset.PullRequest != nil {
			repo, pr := stored.Changeset.Repository, stored.Changeset.PullRequest
			release, locked := d.lockPullRequestBranches(w, r, principal.OrganizationID, repo)
			if !locked {
				return
			}
			defer release()
			for _, branch := range []string{pr.SourceBranch, pr.BaseBranch} {
				if _, err := d.Git.ResolveRevision(r.Context(), principal.OrganizationID, repo, "refs/heads/"+branch); err != nil {
					writeProblem(w, 409, "Pull request branch unavailable", "Restore the source and target branches before reopening this pull request")
					return
				}
			}
		}
	}
	if err != nil {
		writeDeliveryError(w, err)
		return
	}

	if len(stored.Changeset.Audit) == auditCount {
		writeJSON(w, http.StatusOK, toChangesetResponse(stored))
		return
	}
	updated, err := d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version)
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toChangesetResponse(updated))
}

func (d DeliveryDependencies) changePRTitle(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	var input struct {
		Title   string `json:"title"`
		Version int64  `json:"version"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.Version < 1 {
		writeProblem(w, http.StatusBadRequest, "Invalid version", "version must be a positive integer")
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	if stored.Changeset.PullRequest == nil {
		writeProblem(w, http.StatusBadRequest, "Not a pull request", "Only pull requests support this title update")
		return
	}
	if principal.UserID != stored.Changeset.CreatedBy && principal.Role != "owner" && principal.Role != "admin" {
		writeProblem(w, http.StatusForbidden, "Insufficient permissions", "Only the author, owner or admin can change the pull request title")
		return
	}
	if stored.Version != input.Version {
		writeRepositoryError(w, delivery.ErrVersionConflict)
		return
	}

	previousTitle := stored.Changeset.Title
	if err := stored.Changeset.SetPullRequestTitle(input.Title, principal.UserID, time.Now().UTC()); err != nil {
		writeDeliveryError(w, err)
		return
	}
	if stored.Changeset.Title == previousTitle {
		writeJSON(w, http.StatusOK, toChangesetResponse(stored))
		return
	}
	updated, err := d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, input.Version)
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toChangesetResponse(updated))
}

func (d DeliveryDependencies) addPRComment(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return
	}
	unlock, locked := d.lockChangeset(w, r, principal.OrganizationID)
	if !locked {
		return
	}
	defer unlock()
	var input struct {
		Body       string `json:"body"`
		RevisionID string `json:"revision_id,omitempty"`
		Path       string `json:"path,omitempty"`
		Side       string `json:"side,omitempty"`
		Line       int    `json:"line,omitempty"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	if strings.TrimSpace(input.Body) == "" || utf8.RuneCountInString(input.Body) > 10000 {
		writeProblem(w, http.StatusBadRequest, "Invalid comment body", "Comment body must be between 1 and 10000 characters")
		return
	}
	stored, ok := d.load(w, r, principal.OrganizationID)
	if !ok {
		return
	}
	if stored.Changeset.PullRequest == nil {
		writeProblem(w, http.StatusBadRequest, "Not a pull request", "Only pull requests support comments")
		return
	}

	if input.RevisionID != "" || input.Path != "" || input.Side != "" || input.Line != 0 {
		if input.RevisionID == "" || input.Path == "" || len(input.Path) > 1024 || input.Line <= 0 || (input.Side != "left" && input.Side != "right") {
			writeProblem(w, http.StatusBadRequest, "Invalid inline anchor", "A revision, path, side and positive line number are required")
			return
		}
		revision, exists := stored.Changeset.CurrentRevision()
		if !exists || revision.ID != delivery.ID(input.RevisionID) {
			writeProblem(w, http.StatusConflict, "Stale inline anchor", "The inline comment revision is not current")
			return
		}
		if d.Preview == nil || revision.BaseSHA == "" {
			writeProblem(w, http.StatusServiceUnavailable, "Comparison unavailable", "The pinned Git diff is required to validate an inline comment")
			return
		}
		comparison, err := d.compareCommits(r.Context(), principal.OrganizationID, stored.Changeset.Repository, revision.BaseSHA, revision.CommitSHA, "merge-base", false)
		if err != nil || !diffContainsLine(comparison.Patch, input.Path, input.Side, input.Line) {
			writeProblem(w, http.StatusUnprocessableEntity, "Invalid inline anchor", "The file and line must exist on the selected side of the revision diff")
			return
		}
	}

	commentID, err := newID()
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to create comment", "An identifier could not be generated")
		return
	}

	err = stored.Changeset.AddPRComment(
		delivery.ID(commentID),
		principal.UserID,
		strings.TrimSpace(input.Body),
		delivery.ID(input.RevisionID),
		input.Path,
		input.Side,
		input.Line,
		time.Now().UTC(),
	)
	if errors.Is(err, delivery.ErrStaleInlineAnchor) {
		writeProblem(w, http.StatusConflict, "Stale inline anchor", "The inline comment revision is not current")
		return
	}
	if err != nil {
		writeDeliveryError(w, err)
		return
	}

	updated, err := d.Repository.Update(r.Context(), principal.OrganizationID, stored.Changeset, stored.Version)
	if err != nil {
		writeRepositoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toChangesetResponse(updated))
}

func (d DeliveryDependencies) load(w http.ResponseWriter, r *http.Request, organizationID string) (delivery.StoredChangeset, bool) {
	if d.Repository == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Delivery storage unavailable", "The delivery repository is not configured")
		return delivery.StoredChangeset{}, false
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		writeProblem(w, http.StatusBadRequest, "Invalid changeset ID", "A changeset ID is required")
		return delivery.StoredChangeset{}, false
	}
	stored, err := d.Repository.Get(r.Context(), organizationID, delivery.ID(id))
	if errors.Is(err, delivery.ErrNotFound) {
		writeProblem(w, http.StatusNotFound, "Changeset not found", "No changeset exists in the selected organization")
		return delivery.StoredChangeset{}, false
	}
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to load changeset", "The changeset query failed")
		return delivery.StoredChangeset{}, false
	}
	return stored, true
}

func (d DeliveryDependencies) principal(w http.ResponseWriter, r *http.Request, write bool) (Principal, bool) {
	organizationID := strings.TrimSpace(r.PathValue("organizationID"))
	if organizationID == "" {
		writeProblem(w, http.StatusBadRequest, "Organization required", "An organization ID is required")
		return Principal{}, false
	}
	if d.Identity == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Authentication unavailable", "A trusted identity and organization membership provider is not configured")
		return Principal{}, false
	}
	principal, err := d.Identity.ResolvePrincipal(r, organizationID)
	if errors.Is(err, identity.ErrUnauthenticated) {
		writeProblem(w, http.StatusUnauthorized, "Authentication required", "A valid authenticated identity and active organization membership are required")
		return Principal{}, false
	}
	if err != nil {
		writeProblem(w, http.StatusServiceUnavailable, "Identity service unavailable", "The authenticated identity could not be verified")
		return Principal{}, false
	}
	// The path segment is an organization handle (id or slug). ResolvePrincipal maps it to a canonical
	// organization and every query below uses principal.OrganizationID, but the handler still checks
	// that the resolver returned the organization the URL names, so a resolver bug can never serve
	// another tenant's data.
	if strings.TrimSpace(principal.UserID) == "" || !principalNamedBy(principal, organizationID) {
		writeProblem(w, http.StatusForbidden, "Organization access denied", "The authenticated principal is not authorized for the selected organization")
		return Principal{}, false
	}
	// Centralized lifecycle gate (SPEC section 2): while the organization is
	// suspended or pending_deletion every org-scoped write returns 423, in one
	// place after principal resolution. Whitelisted writes (resume, cancel
	// deletion) bypass this gate by passing write=false here and performing
	// their own status checks.
	if write {
		if err := authz.AllowWrite(principal.OrganizationStatus); err != nil {
			writeProblem(w, http.StatusLocked, "Organization locked", authz.ErrLockedDetail)
			return Principal{}, false
		}
	}
	switch principal.Role {
	case "owner", "admin", "member":
		return principal, true
	case "viewer":
		if !write {
			return principal, true
		}
	default:
		writeProblem(w, http.StatusForbidden, "Insufficient permissions", "The organization role does not permit this operation")
		return Principal{}, false
	}
	if write {
		writeProblem(w, http.StatusForbidden, "Insufficient permissions", "The viewer role cannot modify delivery resources")
		return Principal{}, false
	}
	return principal, true
}

func decodeJSON(w http.ResponseWriter, r *http.Request, target any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		writeProblem(w, http.StatusBadRequest, "Invalid request body", err.Error())
		return false
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		writeProblem(w, http.StatusBadRequest, "Invalid request body", "Only one JSON value is allowed")
		return false
	}
	return true
}

func toChangesetResponse(stored delivery.StoredChangeset) storedChangesetResponse {
	return storedChangesetResponse{Checks: stored.Checks, PullNumber: stored.PullNumber, Changeset: stored.Changeset, Status: string(stored.Changeset.Lifecycle()), Version: stored.Version, CreatedAt: stored.CreatedAt, UpdatedAt: stored.UpdatedAt}
}

func newID() (string, error) {
	var value [16]byte
	if _, err := rand.Read(value[:]); err != nil {
		return "", fmt.Errorf("generate identifier: %w", err)
	}
	return hex.EncodeToString(value[:]), nil
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func writeProblem(w http.ResponseWriter, status int, title, detail string) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(problemResponse{Type: "about:blank", Title: title, Status: status, Detail: detail})
}

type updateMemberRequest struct {
	Role   *string `json:"role,omitempty"`
	Status *string `json:"status,omitempty"`
}

func (d DeliveryDependencies) membershipAdmin(w http.ResponseWriter, r *http.Request) (Principal, bool) {
	principal, ok := d.principal(w, r, true)
	if !ok {
		return Principal{}, false
	}
	if principal.Role != "owner" && principal.Role != "admin" {
		writeProblem(w, http.StatusForbidden, "Insufficient permissions", "Only organization owners and administrators can manage members")
		return Principal{}, false
	}
	if d.Membership == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Membership management unavailable", "The organization membership repository is not configured")
		return Principal{}, false
	}
	return principal, true
}

func (d DeliveryDependencies) listMembers(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.membershipAdmin(w, r)
	if !ok {
		return
	}
	limit, offset := 50, 0
	var err error
	if raw := r.URL.Query().Get("limit"); raw != "" {
		limit, err = strconv.Atoi(raw)
	}
	if err == nil {
		if raw := r.URL.Query().Get("offset"); raw != "" {
			offset, err = strconv.Atoi(raw)
		}
	}
	if err != nil || limit < 1 || limit > 100 || offset < 0 {
		writeProblem(w, http.StatusBadRequest, "Invalid pagination", "limit must be 1-100 and offset must be zero or greater")
		return
	}
	members, err := d.Membership.ListMembers(r.Context(), principal.OrganizationID, limit, offset)
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to list members", "The organization membership query failed")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Items  []identity.OrganizationMember `json:"items"`
		Limit  int                           `json:"limit"`
		Offset int                           `json:"offset"`
	}{Items: members, Limit: limit, Offset: offset})
}

func (d DeliveryDependencies) updateMember(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.membershipAdmin(w, r)
	if !ok {
		return
	}
	var input updateMemberRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.Role == nil && input.Status == nil {
		writeProblem(w, http.StatusBadRequest, "Invalid membership update", "At least one of role or status is required")
		return
	}
	member, err := d.Membership.UpdateMembership(r.Context(), principal.OrganizationID, principal.UserID, r.PathValue("userID"), input.Role, input.Status)
	if err != nil {
		writeMembershipError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, member)
}

func (d DeliveryDependencies) removeMember(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.membershipAdmin(w, r)
	if !ok {
		return
	}
	if err := d.Membership.RemoveMembership(r.Context(), principal.OrganizationID, principal.UserID, r.PathValue("userID")); err != nil {
		writeMembershipError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func writeMembershipError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, identity.ErrMembershipNotFound):
		writeProblem(w, http.StatusNotFound, "Member not found", "No active membership exists for this user in the selected organization")
	case errors.Is(err, identity.ErrMembershipForbidden):
		writeProblem(w, http.StatusForbidden, "Membership operation forbidden", "Your organization role cannot perform this membership operation")
	case errors.Is(err, identity.ErrLastActiveOwner):
		writeProblem(w, http.StatusConflict, "Last owner protected", "An organization must retain at least one active owner")
	case errors.Is(err, identity.ErrInvalidMembershipChange):
		writeProblem(w, http.StatusBadRequest, "Invalid membership change", "The requested role or membership status is invalid or unchanged")
	default:
		writeProblem(w, http.StatusInternalServerError, "Membership update failed", "The organization membership change could not be completed")
	}
}

type createInvitationRequest struct {
	Email string `json:"email"`
	Role  string `json:"role"`
}

func (d DeliveryDependencies) invitationPage(w http.ResponseWriter, r *http.Request) (Principal, int, int, bool) {
	principal, ok := d.membershipAdmin(w, r)
	if !ok {
		return Principal{}, 0, 0, false
	}
	limit, offset := 50, 0
	var err error
	if raw := r.URL.Query().Get("limit"); raw != "" {
		limit, err = strconv.Atoi(raw)
	}
	if err == nil {
		if raw := r.URL.Query().Get("offset"); raw != "" {
			offset, err = strconv.Atoi(raw)
		}
	}
	if err != nil || limit < 1 || limit > 100 || offset < 0 {
		writeProblem(w, http.StatusBadRequest, "Invalid pagination", "limit must be 1-100 and offset must be zero or greater")
		return Principal{}, 0, 0, false
	}
	return principal, limit, offset, true
}

func (d DeliveryDependencies) listInvitations(w http.ResponseWriter, r *http.Request) {
	principal, limit, offset, ok := d.invitationPage(w, r)
	if !ok {
		return
	}
	items, err := d.Membership.ListInvitations(r.Context(), principal.OrganizationID, limit, offset)
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to list invitations", "The organization invitation query failed")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Items  []identity.OrganizationInvitation `json:"items"`
		Limit  int                               `json:"limit"`
		Offset int                               `json:"offset"`
	}{items, limit, offset})
}

func (d DeliveryDependencies) createInvitation(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.membershipAdmin(w, r)
	if !ok {
		return
	}
	var input createInvitationRequest
	if !decodeJSON(w, r, &input) {
		return
	}
	token, err := identity.GenerateToken()
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to create invitation", "A secure invitation token could not be generated")
		return
	}
	expiresAt := time.Now().UTC().Add(7 * 24 * time.Hour)
	invitation, err := d.Membership.CreateInvitation(r.Context(), principal.OrganizationID, principal.UserID, input.Email, input.Role, identity.HashToken(token), expiresAt)
	if err != nil {
		writeInvitationError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, struct {
		Invitation    identity.OrganizationInvitation `json:"invitation"`
		InvitationURL string                          `json:"invitation_url"`
		Token         string                          `json:"token"`
	}{invitation, strings.TrimRight(d.AllowedOrigin, "/") + "/auth/invitations/accept?token=" + url.QueryEscape(token), token})
}

func (d DeliveryDependencies) revokeInvitation(w http.ResponseWriter, r *http.Request) {
	principal, ok := d.membershipAdmin(w, r)
	if !ok {
		return
	}
	if err := d.Membership.RevokeInvitation(r.Context(), principal.OrganizationID, principal.UserID, r.PathValue("invitationID")); err != nil {
		writeInvitationError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (d DeliveryDependencies) listMembershipAudit(w http.ResponseWriter, r *http.Request) {
	principal, limit, offset, ok := d.invitationPage(w, r)
	if !ok {
		return
	}
	events, err := d.Membership.ListMembershipAudit(r.Context(), principal.OrganizationID, limit, offset)
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to load membership audit", "The organization audit query failed")
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Items  []identity.MembershipAuditEvent `json:"items"`
		Limit  int                             `json:"limit"`
		Offset int                             `json:"offset"`
	}{events, limit, offset})
}

func writeInvitationError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, identity.ErrInvitationNotFound):
		writeProblem(w, http.StatusNotFound, "Invitation not found", "The invitation is expired, revoked, accepted, or does not belong to this organization")
	case errors.Is(err, identity.ErrInvitationAlreadyMember):
		writeProblem(w, http.StatusConflict, "Already a member", "This verified email already belongs to an active or suspended organization member")
	case errors.Is(err, identity.ErrInvitationPending):
		writeProblem(w, http.StatusConflict, "Invitation already pending", "A pending invitation already exists for this email in this organization")
	case errors.Is(err, identity.ErrMembershipForbidden):
		writeProblem(w, http.StatusForbidden, "Invitation operation forbidden", "Your organization role cannot perform this invitation operation")
	case errors.Is(err, identity.ErrInvalidInvitation):
		writeProblem(w, http.StatusBadRequest, "Invalid invitation", "Provide a valid email and an allowed organization role")
	default:
		writeProblem(w, http.StatusInternalServerError, "Invitation operation failed", "The organization invitation could not be processed")
	}
}

func (d DeliveryDependencies) logout(w http.ResponseWriter, r *http.Request) {
	if d.RevokeSession == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Logout unavailable", "Session storage is not configured")
		return
	}
	if cookie, err := r.Cookie(identity.SessionCookieName); err == nil && cookie.Value != "" {
		if err := d.RevokeSession(r.Context(), cookie.Value); err != nil && !errors.Is(err, identity.ErrUnauthenticated) {
			writeProblem(w, http.StatusServiceUnavailable, "Logout temporarily unavailable", "The active session could not be revoked")
			return
		}
	}
	sessionCookie, csrfCookie := identity.ClearSessionCookies()
	http.SetCookie(w, sessionCookie)
	http.SetCookie(w, csrfCookie)
	w.WriteHeader(http.StatusNoContent)
}

func (d DeliveryDependencies) currentAccount(w http.ResponseWriter, r *http.Request) {
	if d.Account == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Account context unavailable", "The authenticated account repository is not configured")
		return
	}
	cookie, err := r.Cookie(identity.SessionCookieName)
	if err != nil || cookie.Value == "" {
		writeProblem(w, http.StatusUnauthorized, "Authentication required", "A valid application session is required")
		return
	}
	account, err := d.Account.CurrentAccount(r.Context(), cookie.Value)
	if errors.Is(err, identity.ErrUnauthenticated) {
		writeProblem(w, http.StatusUnauthorized, "Authentication required", "A valid application session with active organization membership is required")
		return
	}
	if err != nil {
		writeProblem(w, http.StatusServiceUnavailable, "Account context unavailable", "The authenticated account and organization context could not be loaded")
		return
	}
	writeJSON(w, http.StatusOK, account)
}

// getProfile returns the current user's profile information
func (d DeliveryDependencies) getProfile(w http.ResponseWriter, r *http.Request) {
	userID, ok := d.authenticateUser(w, r)
	if !ok {
		return
	}

	profile, err := d.Settings.GetUserProfile(r.Context(), userID)
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Profile unavailable", err.Error())
		return
	}

	writeJSON(w, http.StatusOK, profile)
}

// updateProfile updates the current user's profile information
func (d DeliveryDependencies) updateProfile(w http.ResponseWriter, r *http.Request) {
	userID, ok := d.authenticateUser(w, r)
	if !ok {
		return
	}

	var patch struct {
		DisplayName *string `json:"display_name"`
		Bio         *string `json:"bio"`
		Location    *string `json:"location"`
	}
	if !decodeJSON(w, r, &patch) {
		return
	}
	if patch.DisplayName != nil && (strings.TrimSpace(*patch.DisplayName) == "" || len(*patch.DisplayName) > 100) {
		writeProblem(w, http.StatusBadRequest, "Invalid display name", "display_name must be nonblank and at most 100 bytes")
		return
	}

	profile, err := d.Settings.UpdateUserProfile(r.Context(), userID, patch.DisplayName, patch.Bio, patch.Location)
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Profile update failed", err.Error())
		return
	}

	writeJSON(w, http.StatusOK, profile)
}

func writeDeliveryError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, delivery.ErrRevisionNotCurrent), errors.Is(err, delivery.ErrEvaluationRequired), errors.Is(err, delivery.ErrEvidenceRequired), errors.Is(err, delivery.ErrReviewRequired), errors.Is(err, delivery.ErrAlreadyMerged), errors.Is(err, delivery.ErrClosedChangeset), errors.Is(err, delivery.ErrInvalidTransition):
		writeProblem(w, http.StatusConflict, "Delivery precondition failed", err.Error())
	case errors.Is(err, delivery.ErrReviewAlreadyApproved):
		writeProblem(w, http.StatusConflict, "Review already approved", "This reviewer already approved the current revision.")
	case errors.Is(err, delivery.ErrReviewForbidden):
		writeProblem(w, http.StatusForbidden, "Review decision forbidden", err.Error())
	case errors.Is(err, delivery.ErrInvalidInput):
		writeProblem(w, http.StatusBadRequest, "Invalid delivery operation", err.Error())
	default:
		writeProblem(w, http.StatusUnprocessableEntity, "Delivery operation rejected", err.Error())
	}
}
func writeRepositoryError(w http.ResponseWriter, err error) {
	if errors.Is(err, delivery.ErrVersionConflict) {
		writeProblem(w, http.StatusConflict, "Changeset changed concurrently", "Reload the changeset and retry the operation")
		return
	}
	if errors.Is(err, delivery.ErrNotFound) {
		writeProblem(w, http.StatusNotFound, "Changeset not found", "The changeset does not exist in this organization")
		return
	}
	writeProblem(w, http.StatusInternalServerError, "Unable to persist delivery state", "The changeset state could not be saved")
}

func (d DeliveryDependencies) lockChangeset(w http.ResponseWriter, r *http.Request, organizationID string) (func(), bool) {
	if d.Locker == nil {
		return func() {}, true
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if id == "" {
		writeProblem(w, http.StatusBadRequest, "Changeset ID required", "A changeset identifier is required")
		return nil, false
	}
	unlock, err := d.Locker.LockChangeset(r.Context(), organizationID, id)
	if err != nil {
		writeProblem(w, http.StatusServiceUnavailable, "Changeset lock unavailable", "The changeset could not be safely locked for mutation")
		return nil, false
	}
	return unlock, true
}

// Resolve only literal Git branch names, without revision expressions or ref namespaces.
func validPullBranch(branch string) bool {
	if branch == "" || len(branch) > 255 || strings.HasPrefix(branch, "-") || strings.HasPrefix(branch, "refs/") || strings.HasSuffix(branch, ".") || strings.Contains(branch, "..") || strings.Contains(branch, "@{") || strings.ContainsAny(branch, " ~^:?*[\\") {
		return false
	}
	for _, r := range branch {
		if r < 32 || r == 127 {
			return false
		}
	}
	for _, part := range strings.Split(branch, "/") {
		if part == "" || strings.HasPrefix(part, ".") || strings.HasSuffix(part, ".lock") {
			return false
		}
	}
	return true
}
