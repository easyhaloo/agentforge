package delivery

import (
	"slices"
	"strings"
)

// ListFilter narrows a changeset list. Every non-empty field must match (AND); the zero value
// matches everything.
type ListFilter struct {
	// Repository is an exact repository match.
	Repository string
	// Status matches the server-derived Changeset.Lifecycle().
	Status Lifecycle
	// Reviewer is a user id. It matches changesets whose CURRENT revision has a review assigned
	// to that user, whatever its decision, except a review superseded by a newer assignment (stale);
	// reviews of older revisions never match.
	Reviewer string
	// Author matches the changeset creator ID exactly.
	Author string
	Sort   ListSort
	// Query is a case-insensitive substring of the changeset id, title, repository or creator.
	Query string
	// State filters open or closed changesets. Merged items count as closed.
	State string
	// Kind is all, pr or changeset. Empty is equivalent to all.
	Kind string
}

type ListSort string

const (
	ListUpdatedDesc ListSort = "updated-desc"
	ListCreatedDesc ListSort = "created-desc"
	ListCreatedAsc  ListSort = "created-asc"
)

func (s ListSort) Valid() bool {
	return s == "" || s == ListUpdatedDesc || s == ListCreatedDesc || s == ListCreatedAsc
}

// ListCounts holds totals before pagination. Open and Closed ignore the state filter
// but apply every other filter. They are populated for repository-scoped lists.
type ListCounts struct{ Total, Open, Closed int }

// FilterAndPage applies the requested sort (default UpdatedAt descending) with ID ascending
// as a tie-breaker, and returns the requested page and counts before paging.
//
// It defines what a list returns: a Repository must return exactly this over all of the
// organization's changesets. A store may do part of the work in its own storage only when a test
// pins the equivalence. Callers validate the page range; out-of-range input never panics: an offset past the end
// or a non-positive limit gives an empty page, and a negative offset counts as 0. The result is
// never nil and items is not modified.
func FilterAndPage(items []StoredChangeset, filter ListFilter, limit, offset int) ([]StoredChangeset, ListCounts) {
	query := strings.ToLower(strings.TrimSpace(filter.Query))
	matched := make([]StoredChangeset, 0, len(items))
	var counts ListCounts
	for _, item := range items {
		c := item.Changeset
		if !filter.matches(c, query) {
			continue
		}
		closed := c.IsClosed() || c.Merge != nil
		if filter.Repository != "" {
			if closed {
				counts.Closed++
			} else {
				counts.Open++
			}
		}
		if (filter.State == "open" && closed) || (filter.State == "closed" && !closed) {
			continue
		}
		matched = append(matched, item)
	}
	slices.SortFunc(matched, func(a, b StoredChangeset) int {
		var order int
		switch filter.Sort {
		case ListCreatedDesc:
			order = b.CreatedAt.Compare(a.CreatedAt)
		case ListCreatedAsc:
			order = a.CreatedAt.Compare(b.CreatedAt)
		default:
			order = b.UpdatedAt.Compare(a.UpdatedAt)
		}
		if order != 0 {
			return order
		}
		return strings.Compare(string(a.Changeset.ID), string(b.Changeset.ID))
	})

	total := len(matched)
	offset = min(max(offset, 0), total)
	end := total
	if limit < total-offset {
		end = offset + max(limit, 0)
	}
	counts.Total = total
	return matched[offset:end], counts
}

// matches reports whether c satisfies every non-empty field; query is already trimmed and lowered.
func (f ListFilter) matches(c *Changeset, query string) bool {
	if f.Repository != "" && c.Repository != f.Repository && !slices.ContainsFunc(c.Targets, func(t ChangesetTarget) bool { return t.Repository == f.Repository }) {
		return false
	}
	if f.Status != "" && c.Lifecycle() != f.Status {
		return false
	}
	if f.Reviewer != "" && !c.reviewAssignedTo(c.currentRevisionID(), f.Reviewer) {
		return false
	}
	if (f.Kind == "pr" && c.PullRequest == nil) || (f.Kind == "changeset" && c.PullRequest != nil) {
		return false
	}
	if f.Author != "" && c.CreatedBy != f.Author {
		return false
	}
	if query == "" {
		return true
	}
	for _, field := range []string{string(c.ID), c.Title, c.Repository, c.CreatedBy} {
		if strings.Contains(strings.ToLower(field), query) {
			return true
		}
	}
	return slices.ContainsFunc(c.Targets, func(t ChangesetTarget) bool { return strings.Contains(strings.ToLower(t.Repository), query) })
}

func (c *Changeset) reviewAssignedTo(revisionID ID, reviewer string) bool {
	for _, review := range c.Reviews {
		if review.RevisionID == revisionID && review.Reviewer == reviewer && review.Status != ReviewStale {
			return true
		}
	}
	return false
}
