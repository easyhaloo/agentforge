package delivery

import "encoding/json"

// MarshalJSON always encodes targets, revisions, evaluations, evidence, reviews and audit
// as arrays, as the OpenAPI contract requires; nil slices would otherwise become
// null. The value receiver applies to both Changeset and *Changeset.
func (c Changeset) MarshalJSON() ([]byte, error) {
	type plain Changeset // a defined type has no methods, so this does not recurse
	if c.Targets == nil {
		c.Targets = []ChangesetTarget{}
	}
	if c.PullRequest != nil {
		c.Description, c.Draft = c.PullRequest.Description, c.PullRequest.Draft
	}
	if c.Revisions == nil {
		c.Revisions = []Revision{}
	}
	if c.Evaluations == nil {
		c.Evaluations = []Evaluation{}
	}
	if c.Evidence == nil {
		c.Evidence = []Evidence{}
	}
	if c.Reviews == nil {
		c.Reviews = []Review{}
	}
	if c.Audit == nil {
		c.Audit = []AuditEvent{}
	}
	if c.PullRequest != nil && c.PullRequest.Comments == nil {
		pr := *c.PullRequest
		pr.Comments = []PRComment{}
		c.PullRequest = &pr
	}
	return json.Marshal(plain(c))
}
