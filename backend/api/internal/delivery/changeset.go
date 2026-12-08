package delivery

import (
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

type ID string
type Status string

const (
	EvaluationPending Status = "pending"
	EvaluationPassed  Status = "passed"
	EvaluationFailed  Status = "failed"
	EvidenceActive    Status = "active"
	EvidenceStale     Status = "stale"
	ReviewPending     Status = "pending"
	ReviewApproved    Status = "approved"
	ReviewRejected    Status = "rejected"
	ReviewStale       Status = "stale"
	MergeCompleted    Status = "completed"
)

var (
	ErrInvalidInput          = errors.New("invalid input")
	ErrRevisionNotCurrent    = errors.New("revision is not current")
	ErrEvaluationRequired    = errors.New("a passed evaluation is required")
	ErrEvidenceRequired      = errors.New("active evidence is required")
	ErrReviewRequired        = errors.New("an approved review is required")
	ErrAlreadyMerged         = errors.New("changeset is already merged")
	ErrReviewForbidden       = errors.New("only the assigned reviewer can decide this review")
	ErrReviewAlreadyApproved = errors.New("a review is already approved for the current revision")
	ErrDraftPullRequest      = errors.New("draft pull request cannot be approved or merged")
	ErrClosedPullRequest     = errors.New("closed pull request cannot be approved or merged")
	ErrClosedChangeset       = errors.New("changeset is closed")
	ErrInvalidTransition     = errors.New("invalid state transition")
	ErrStaleInlineAnchor     = errors.New("inline comment anchor is not on the current revision")
	ErrDuplicateRevisionSHA  = errors.New("a revision with this commit SHA already exists")
)

type Revision struct {
	Targets   []RevisionTarget `json:"targets,omitempty"`
	ID        ID               `json:"id"`
	Ref       string           `json:"ref"`
	CommitSHA string           `json:"commit_sha"`
	ParentSHA string           `json:"parent_sha,omitempty"`
	BaseSHA   string           `json:"base_sha,omitempty"`
	CreatedAt time.Time        `json:"created_at"`
}

type Evaluation struct {
	ID         ID        `json:"id"`
	RevisionID ID        `json:"revision_id"`
	BaseSHA    string    `json:"base_sha,omitempty"`
	Status     Status    `json:"status"`
	Summary    string    `json:"summary"`
	CreatedAt  time.Time `json:"created_at"`
}

type Evidence struct {
	ID           ID        `json:"id"`
	RevisionID   ID        `json:"revision_id"`
	EvaluationID ID        `json:"evaluation_id"`
	Kind         string    `json:"kind"`
	URI          string    `json:"uri"`
	SHA256       string    `json:"sha256,omitempty"`
	Size         int64     `json:"size,omitempty"`
	Status       Status    `json:"status"`
	CreatedAt    time.Time `json:"created_at"`
}

type Review struct {
	ID         ID        `json:"id"`
	RevisionID ID        `json:"revision_id"`
	Reviewer   string    `json:"reviewer"`
	Status     Status    `json:"status"`
	Comment    string    `json:"comment"`
	CreatedAt  time.Time `json:"created_at"`
}

type Merge struct {
	Targets    []MergeTarget `json:"targets,omitempty"`
	ID         ID            `json:"id"`
	RevisionID ID            `json:"revision_id"`
	Actor      string        `json:"actor"`
	TargetRef  string        `json:"target_ref"`
	CommitSHA  string        `json:"commit_sha"`
	CreatedAt  time.Time     `json:"created_at"`
}

type PRComment struct {
	ID         ID         `json:"id"`
	Author     string     `json:"author"`
	Body       string     `json:"body"`
	CreatedAt  time.Time  `json:"created_at"`
	RevisionID ID         `json:"revision_id,omitempty"`
	Path       string     `json:"path,omitempty"`
	Side       string     `json:"side,omitempty"`
	Line       int        `json:"line,omitempty"`
	ResolvedBy string     `json:"resolved_by,omitempty"`
	ResolvedAt *time.Time `json:"resolved_at,omitempty"`
}

type PullRequest struct {
	BaseBranch   string      `json:"base_branch"`
	SourceBranch string      `json:"source_branch"`
	Description  string      `json:"description,omitempty"`
	Draft        bool        `json:"draft"`
	Closed       bool        `json:"closed"`
	Comments     []PRComment `json:"comments"`
}

type AuditEvent struct {
	Sequence  uint64    `json:"sequence"`
	Actor     string    `json:"actor"`
	Operation string    `json:"operation"`
	TargetID  ID        `json:"target_id"`
	Outcome   string    `json:"outcome"`
	At        time.Time `json:"at"`
}

type Changeset struct {
	Targets           []ChangesetTarget `json:"targets"`
	Description       string            `json:"description"`
	Draft             bool              `json:"draft"`
	ID                ID                `json:"id"`
	CreatedBy         string            `json:"created_by"`
	Repository        string            `json:"repository"`
	Title             string            `json:"title"`
	SourceBranch      string            `json:"source_branch,omitempty"`
	Closed            bool              `json:"closed,omitempty"`
	ClosedAt          *time.Time        `json:"closed_at,omitempty"`
	ClosedBy          string            `json:"closed_by,omitempty"`
	RequiredApprovals int               `json:"required_approvals,omitempty"`
	Revisions         []Revision        `json:"revisions"`
	Evaluations       []Evaluation      `json:"evaluations"`
	Evidence          []Evidence        `json:"evidence"`
	Reviews           []Review          `json:"reviews"`
	Merge             *Merge            `json:"merge,omitempty"`
	PullRequest       *PullRequest      `json:"pull_request,omitempty"`
	Audit             []AuditEvent      `json:"audit"`
}

func NewChangeset(id ID, repository, title, actor string, now time.Time) (*Changeset, error) {
	if id == "" || repository == "" || title == "" || actor == "" {
		return nil, ErrInvalidInput
	}
	c := &Changeset{ID: id, CreatedBy: actor, Repository: repository, Title: title}
	c.record(actor, "changeset.created", id, "succeeded", now)
	return c, nil
}

func (c *Changeset) CurrentRevision() (Revision, bool) {
	if len(c.Revisions) == 0 {
		return Revision{}, false
	}
	return c.Revisions[len(c.Revisions)-1], true
}

func (c *Changeset) AddRevision(id ID, ref, actor string, now time.Time) error {
	return c.AddGitRevision(id, ref, ref, "", actor, now)
}

func (c *Changeset) AddGitRevision(id ID, ref, commitSHA, parentSHA, actor string, now time.Time) error {
	if c == nil || len(c.Targets) != 0 {
		return ErrInvalidInput
	}
	return c.addGitRevision(id, ref, commitSHA, parentSHA, actor, now, false)
}

// ApplyPushedRevision accepts a force-push back to an earlier SHA as a new revision.
// An event-derived ID and the current SHA make journal replay idempotent.
// A legacy PR whose target disappeared may have no base to pin.
func (c *Changeset) ApplyPushedRevision(id ID, branch string, source GitRevision, baseSHA, actor string, now time.Time) error {
	if c == nil || len(c.Targets) != 0 {
		return ErrInvalidInput
	}
	if current, ok := c.CurrentRevision(); ok && current.CommitSHA == source.CommitSHA {
		return nil
	}
	for _, revision := range c.Revisions {
		if revision.ID == id {
			return nil
		}
	}
	if err := c.addGitRevision(id, branch, source.CommitSHA, source.ParentSHA, actor, now, true); err != nil {
		return err
	}
	c.Revisions[len(c.Revisions)-1].BaseSHA = baseSHA
	return nil
}

func (c *Changeset) addGitRevision(id ID, ref, commitSHA, parentSHA, actor string, now time.Time, allowSHAReuse bool) error {
	if c == nil || id == "" || ref == "" || actor == "" || c.Merge != nil {
		return ErrInvalidInput
	}
	if err := c.closedError(); err != nil {
		return err
	}
	for _, revision := range c.Revisions {
		if revision.ID == id {
			return fmt.Errorf("%w: duplicate revision id", ErrInvalidInput)
		}
	}
	// For pull requests, enforce source branch and reject duplicate commit SHA
	if c.PullRequest != nil {
		if ref != c.PullRequest.SourceBranch {
			return fmt.Errorf("%w: ref must be the recorded source branch %s", ErrInvalidInput, c.PullRequest.SourceBranch)
		}
		for _, revision := range c.Revisions {
			if !allowSHAReuse && revision.CommitSHA != "" && revision.CommitSHA == commitSHA {
				return ErrDuplicateRevisionSHA
			}
		}
	}
	c.Revisions = append(c.Revisions, Revision{ID: id, Ref: ref, CommitSHA: commitSHA, ParentSHA: parentSHA, CreatedAt: now})
	for i := range c.Evidence {
		if c.Evidence[i].Status == EvidenceActive {
			c.Evidence[i].Status = EvidenceStale
		}
	}
	for i := range c.Reviews {
		if c.Reviews[i].Status == ReviewPending || c.Reviews[i].Status == ReviewApproved {
			c.Reviews[i].Status = ReviewStale
		}
	}
	c.record(actor, "revision.created", id, "succeeded", now)
	return nil
}

// AddPullRequestRevision pins the comparison so inline anchors cannot move when the base branch advances.
func (c *Changeset) AddPullRequestRevision(id ID, source GitRevision, baseSHA, actor string, now time.Time) error {
	if c == nil || c.PullRequest == nil || baseSHA == "" {
		return ErrInvalidInput
	}
	if err := c.AddGitRevision(id, c.PullRequest.SourceBranch, source.CommitSHA, source.ParentSHA, actor, now); err != nil {
		return err
	}
	c.Revisions[len(c.Revisions)-1].BaseSHA = baseSHA
	return nil
}

// SetPullRequestBase creates a new comparison while retaining the current source commit.
func (c *Changeset) SetPullRequestBase(id ID, branch, baseSHA, actor string, now time.Time) error {
	// PostgreSQL timestamptz stores microseconds. Truncate here so the in-memory
	// new revision matches the value read back from the store after persistence.
	now = now.UTC().Truncate(time.Microsecond)
	if c == nil || c.PullRequest == nil || branch == "" || branch == c.PullRequest.SourceBranch || actor == "" {
		return ErrInvalidInput
	}
	if c.Merge != nil {
		return ErrAlreadyMerged
	}
	if err := c.closedError(); err != nil {
		return err
	}
	if c.PullRequest.BaseBranch == branch {
		return nil
	}
	if baseSHA == "" {
		return ErrInvalidInput
	}
	current, ok := c.CurrentRevision()
	if !ok || current.CommitSHA == "" {
		return ErrRevisionNotCurrent
	}
	// Changing the comparison invalidates revision-bound results even if the source SHA is unchanged.
	if err := c.addGitRevision(id, c.PullRequest.SourceBranch, current.CommitSHA, current.ParentSHA, actor, now, true); err != nil {
		return err
	}
	c.Revisions[len(c.Revisions)-1].BaseSHA = baseSHA
	c.PullRequest.BaseBranch = branch
	c.record(actor, "pull_request.base_changed", c.ID, "succeeded", now)
	return nil
}

func (c *Changeset) RecordEvaluation(id, revisionID ID, status Status, summary, actor string, now time.Time) error {
	if c == nil || id == "" || actor == "" || (status != EvaluationPassed && status != EvaluationFailed) {
		return ErrInvalidInput
	}
	if err := c.requireCurrent(revisionID); err != nil {
		return err
	}
	for _, evaluation := range c.Evaluations {
		if evaluation.ID == id {
			return ErrInvalidInput
		}
	}
	c.Evaluations = append(c.Evaluations, Evaluation{ID: id, RevisionID: revisionID, Status: status, Summary: summary, CreatedAt: now})
	c.record(actor, "evaluation.recorded", id, "succeeded", now)
	return nil
}

func (c *Changeset) RecordEvaluationAgainstBase(id, revisionID ID, baseSHA string, status Status, summary, actor string, now time.Time) error {
	if baseSHA == "" {
		return ErrInvalidInput
	}
	if err := c.RecordEvaluation(id, revisionID, status, summary, actor, now); err != nil {
		return err
	}
	c.Evaluations[len(c.Evaluations)-1].BaseSHA = baseSHA
	return nil
}

func (c *Changeset) AttachEvidence(id, revisionID, evaluationID ID, kind, uri, actor string, now time.Time) error {
	return c.AttachEvidenceArtifact(id, revisionID, evaluationID, kind, uri, "", 0, actor, now)
}

func (c *Changeset) AttachEvidenceArtifact(id, revisionID, evaluationID ID, kind, uri, digest string, size int64, actor string, now time.Time) error {
	if c == nil || id == "" || kind == "" || uri == "" || actor == "" {
		return ErrInvalidInput
	}
	if err := c.requireCurrent(revisionID); err != nil {
		return err
	}
	evaluation, ok := c.evaluation(evaluationID)
	if !ok || evaluation.RevisionID != revisionID || evaluation.Status != EvaluationPassed {
		return ErrEvaluationRequired
	}
	c.Evidence = append(c.Evidence, Evidence{ID: id, RevisionID: revisionID, EvaluationID: evaluationID, Kind: kind, URI: uri, SHA256: digest, Size: size, Status: EvidenceActive, CreatedAt: now})
	c.record(actor, "evidence.attached", id, "succeeded", now)
	return nil
}

func (c *Changeset) SubmitReview(id, revisionID ID, reviewer, comment string, now time.Time) error {
	return c.AssignReview(id, revisionID, reviewer, reviewer, comment, now)
}

// AssignReview supersedes only the assigned reviewer’s pending review for this revision.
func (c *Changeset) AssignReview(id, revisionID ID, reviewer, actor, comment string, now time.Time) error {
	if c == nil || id == "" || reviewer == "" || actor == "" || reviewer == c.CreatedBy {
		return ErrInvalidInput
	}
	if c.isDraft() {
		return ErrDraftPullRequest
	}
	if err := c.closedError(); err != nil {
		return err
	}
	if err := c.requireCurrent(revisionID); err != nil {
		return err
	}
	if !c.hasActiveEvidence(revisionID) {
		return ErrEvidenceRequired
	}
	for _, review := range c.Reviews {
		if review.ID == id {
			return ErrInvalidInput
		}
	}
	for _, review := range c.Reviews {
		if review.RevisionID == revisionID && review.Reviewer == reviewer && review.Status == ReviewApproved {
			return ErrReviewAlreadyApproved
		}
	}
	for i := range c.Reviews {
		if review := &c.Reviews[i]; review.RevisionID == revisionID && review.Reviewer == reviewer && review.Status == ReviewPending {
			review.Status = ReviewStale
			c.record(actor, "review.superseded", review.ID, string(ReviewStale), now)
		}
	}
	c.Reviews = append(c.Reviews, Review{ID: id, RevisionID: revisionID, Reviewer: reviewer, Status: ReviewPending, Comment: comment, CreatedAt: now})
	c.record(actor, "review.assigned", id, "succeeded", now)
	return nil
}

func (c *Changeset) DecideReview(id ID, approved bool, reviewer, comment string, now time.Time) error {
	if c == nil || reviewer == "" {
		return ErrInvalidInput
	}
	if err := c.closedError(); err != nil {
		return err
	}
	for i := range c.Reviews {
		review := &c.Reviews[i]
		if review.ID != id {
			continue
		}
		if review.RevisionID != c.currentRevisionID() || review.Status != ReviewPending {
			return ErrRevisionNotCurrent
		}
		if review.Reviewer != reviewer {
			return ErrReviewForbidden
		}
		if approved {
			if c.isDraft() {
				return ErrDraftPullRequest
			}
			if !c.hasPassedEvaluation(review.RevisionID) {
				return ErrEvaluationRequired
			}
			if !c.hasActiveEvidence(review.RevisionID) {
				return ErrEvidenceRequired
			}
			review.Status = ReviewApproved
		} else {
			review.Status = ReviewRejected
		}
		review.Comment = comment
		c.record(reviewer, "review.decided", id, string(review.Status), now)
		return nil
	}
	return ErrInvalidInput
}

func (c *Changeset) CompleteMerge(id ID, actor, targetRef, commitSHA string, now time.Time) error {
	if c == nil || len(c.Targets) != 0 || id == "" || actor == "" || targetRef == "" || commitSHA == "" {
		return ErrInvalidInput
	}
	if err := c.ValidateMerge(); err != nil {
		return err
	}
	c.completeMerge(id, actor, targetRef, commitSHA, nil, now)
	return nil
}

func (c *Changeset) completeMerge(id ID, actor, targetRef, commitSHA string, targets []MergeTarget, now time.Time) {
	c.Merge = &Merge{ID: id, RevisionID: c.currentRevisionID(), Actor: actor, TargetRef: targetRef, CommitSHA: commitSHA, Targets: targets, CreatedAt: now}
	for _, target := range targets {
		c.record(actor, "merge.target_completed", ID(target.Repository), target.MergeCommitSHA, now)
	}
	c.record(actor, "merge.completed", id, "succeeded", now)
}

func (c *Changeset) requireCurrent(revisionID ID) error {
	if revisionID == "" || revisionID != c.currentRevisionID() {
		return ErrRevisionNotCurrent
	}
	return nil
}

func (c *Changeset) currentRevisionID() ID {
	revision, ok := c.CurrentRevision()
	if !ok {
		return ""
	}
	return revision.ID
}

func (c *Changeset) evaluation(id ID) (Evaluation, bool) {
	for _, evaluation := range c.Evaluations {
		if evaluation.ID == id {
			return evaluation, true
		}
	}
	return Evaluation{}, false
}

func (c *Changeset) hasActiveEvidence(revisionID ID) bool {
	for _, evidence := range c.Evidence {
		if evidence.RevisionID == revisionID && evidence.Status == EvidenceActive {
			return true
		}
	}
	return false
}

// reviewGate counts the latest decision per reviewer. Requesting another review
// does not clear a rejection until that reviewer actually approves.
func (c *Changeset) reviewGate(revisionID ID) (approved, rejected, pending bool) {
	decisions := make(map[string]Status)
	for _, review := range c.Reviews {
		if review.RevisionID != revisionID {
			continue
		}
		switch review.Status {
		case ReviewPending:
			pending = true
		case ReviewApproved, ReviewRejected:
			decisions[review.Reviewer] = review.Status
		}
	}
	approvals := 0
	for _, status := range decisions {
		if status == ReviewRejected {
			rejected = true
		} else {
			approvals++
		}
	}
	return approvals >= max(1, c.RequiredApprovals), rejected, pending
}

func (c *Changeset) record(actor, operation string, target ID, outcome string, now time.Time) {
	// PostgreSQL timestamptz stores microseconds. Truncate here so the in-memory
	// audit event matches the value read back from the store after persistence.
	now = now.UTC().Truncate(time.Microsecond)
	c.Audit = append(c.Audit, AuditEvent{Sequence: uint64(len(c.Audit) + 1), Actor: actor, Operation: operation, TargetID: target, Outcome: outcome, At: now})
}

func (c *Changeset) latestEvaluation(revisionID ID) (Evaluation, bool) {
	for i := len(c.Evaluations) - 1; i >= 0; i-- {
		if c.Evaluations[i].RevisionID == revisionID {
			return c.Evaluations[i], true
		}
	}
	return Evaluation{}, false
}

func (c *Changeset) LatestEvaluation(revisionID ID) (Evaluation, bool) {
	return c.latestEvaluation(revisionID)
}

func (c *Changeset) hasPassedEvaluation(revisionID ID) bool {
	evaluation, ok := c.latestEvaluation(revisionID)
	return ok && evaluation.Status == EvaluationPassed
}

func (c *Changeset) ValidateMerge() error {
	if c == nil {
		return ErrInvalidInput
	}
	if c.Merge != nil {
		return ErrAlreadyMerged
	}
	if c.isDraft() {
		return ErrDraftPullRequest
	}
	if err := c.closedError(); err != nil {
		return err
	}
	revision, ok := c.CurrentRevision()
	if !ok || revision.ID == "" || len(revision.Targets) != len(c.Targets) {
		return ErrRevisionNotCurrent
	}
	for i, target := range c.Targets {
		pin := revision.Targets[i]
		if pin.Repository != target.Repository || strings.TrimPrefix(pin.Ref, "refs/heads/") != target.SourceBranch {
			return ErrRevisionNotCurrent
		}
	}
	revisionID := revision.ID
	if !c.hasPassedEvaluation(revisionID) {
		return ErrEvaluationRequired
	}
	if !c.hasActiveEvidence(revisionID) {
		return ErrEvidenceRequired
	}
	if approved, rejected, _ := c.reviewGate(revisionID); !approved || rejected {
		return ErrReviewRequired
	}
	return nil
}

// SetPullRequestTitle updates metadata without affecting revision-bound delivery state.
func (c *Changeset) SetPullRequestTitle(title, actor string, now time.Time) error {
	if c == nil || c.PullRequest == nil || actor == "" {
		return ErrInvalidInput
	}
	title = strings.TrimSpace(title)
	if title == "" || utf8.RuneCountInString(title) > 200 || strings.ContainsRune(title, 0) {
		return fmt.Errorf("%w: title must contain 1 to 200 characters after trimming and cannot contain NUL", ErrInvalidInput)
	}
	if c.Title != title {
		c.Title = title
		c.record(actor, "pull_request.title_changed", c.ID, "succeeded", now)
	}
	return nil
}

func (c *Changeset) isDraft() bool {
	if c.PullRequest != nil {
		return c.PullRequest.Draft
	}
	return c.Draft
}

func (c *Changeset) SetDraftState(actor string, now time.Time) error {
	return c.setDraft(true, actor, now)
}

func (c *Changeset) SetReadyState(actor string, now time.Time) error {
	return c.setDraft(false, actor, now)
}

func (c *Changeset) setDraft(draft bool, actor string, now time.Time) error {
	if c == nil || actor == "" {
		return ErrInvalidInput
	}
	if c.Merge != nil {
		return ErrAlreadyMerged
	}
	if c.isDraft() == draft {
		return nil
	}
	kind, action := "changeset", "ready"
	if draft {
		action = "draft"
	}
	if c.PullRequest != nil {
		kind = "pull_request"
		c.PullRequest.Draft = draft
	}
	c.Draft = draft
	c.record(actor, kind+"."+action, c.ID, "succeeded", now)
	return nil
}

// IsClosed also recognizes the legacy pull request flag.
func (c *Changeset) IsClosed() bool {
	return c.Closed || (c.PullRequest != nil && c.PullRequest.Closed)
}

func (c *Changeset) closedError() error {
	if !c.IsClosed() {
		return nil
	}
	if c.PullRequest != nil {
		return ErrClosedPullRequest
	}
	return ErrClosedChangeset
}

func (c *Changeset) CloseChangeset(actor string, now time.Time) error {
	return c.setClosed(true, actor, now)
}

func (c *Changeset) ReopenChangeset(actor string, now time.Time) error {
	return c.setClosed(false, actor, now)
}

func (c *Changeset) setClosed(closed bool, actor string, now time.Time) error {
	if c == nil || actor == "" {
		return ErrInvalidInput
	}
	if c.Merge != nil {
		return ErrInvalidTransition
	}
	if c.IsClosed() == closed {
		return nil
	}
	c.Closed, c.ClosedAt, c.ClosedBy = closed, nil, ""
	action := ".reopened"
	if closed {
		c.ClosedAt, c.ClosedBy = &now, actor
		action = ".closed"
	}
	resource := "changeset"
	if c.PullRequest != nil {
		c.PullRequest.Closed = closed
		resource = "pull_request"
	}
	c.record(actor, resource+action, c.ID, "succeeded", now)
	return nil
}

func (c *Changeset) ClosePullRequest(actor string, now time.Time) error {
	if c == nil || c.PullRequest == nil {
		return ErrInvalidInput
	}
	return c.CloseChangeset(actor, now)
}

func (c *Changeset) ReopenPullRequest(actor string, now time.Time) error {
	if c == nil || c.PullRequest == nil {
		return ErrInvalidInput
	}
	return c.ReopenChangeset(actor, now)
}

// AddPRComment adds a comment to the pull request. For inline comments, all of revisionID, path,
// side and line must be provided and the revision must be current. Stale inline anchors are rejected.
func (c *Changeset) AddPRComment(id ID, author, body string, revisionID ID, path, side string, line int, now time.Time) error {
	if c == nil || c.PullRequest == nil || id == "" || author == "" || body == "" {
		return ErrInvalidInput
	}
	isInline := revisionID != "" || path != "" || side != "" || line != 0
	if isInline {
		if revisionID == "" || path == "" || side == "" || line <= 0 {
			return fmt.Errorf("%w: inline comments require revision_id, path, side and line", ErrInvalidInput)
		}
		if side != "left" && side != "right" {
			return fmt.Errorf("%w: side must be left or right", ErrInvalidInput)
		}
		if err := c.requireCurrent(revisionID); err != nil {
			return ErrStaleInlineAnchor
		}
	}
	for _, comment := range c.PullRequest.Comments {
		if comment.ID == id {
			return fmt.Errorf("%w: duplicate comment id", ErrInvalidInput)
		}
	}
	comment := PRComment{ID: id, Author: author, Body: body, CreatedAt: now}
	if isInline {
		comment.RevisionID = revisionID
		comment.Path = path
		comment.Side = side
		comment.Line = line
	}
	c.PullRequest.Comments = append(c.PullRequest.Comments, comment)
	c.record(author, "pull_request.comment_added", id, "succeeded", now)
	return nil
}
