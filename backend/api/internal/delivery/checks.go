package delivery

import "time"

type CommitCheckRun struct {
	RunID       string     `json:"run_id"`
	PipelineID  string     `json:"pipeline_id"`
	Name        string     `json:"name"`
	Status      string     `json:"status"`
	Event       string     `json:"event"`
	CreatedAt   time.Time  `json:"created_at"`
	CompletedAt *time.Time `json:"completed_at,omitempty"`
	Required    bool       `json:"required,omitempty"`
}

type CommitChecksSummary struct {
	Passed  int              `json:"passed"`
	Failed  int              `json:"failed"`
	Pending int              `json:"pending"`
	Total   int              `json:"total"`
	Status  string           `json:"status"`
	Runs    []CommitCheckRun `json:"runs,omitempty"`
}

func (s *CommitChecksSummary) Add(run CommitCheckRun) {
	s.Total++
	switch run.Status {
	case "succeeded":
		s.Passed++
	case "failed", "cancelled", "timed_out":
		s.Failed++
	default:
		s.Pending++
	}
	switch {
	case s.Failed > 0:
		s.Status = "failed"
	case s.Pending > 0:
		s.Status = "pending"
	default:
		s.Status = "passed"
	}
}
