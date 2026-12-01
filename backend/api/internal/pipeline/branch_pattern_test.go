package pipeline

import (
	"strings"
	"testing"
)

func TestBranchPattern(t *testing.T) {
	for _, bad := range []string{"", "../main", "refs//heads", "feat/", "/main", "bad.lock", `feat\x`, "feat/\nline", "feat/[", "bad space", "feat/@{", strings.Repeat("a", 129)} {
		if ValidateBranchPattern(bad) || MatchBranchPattern(bad, "main") {
			t.Errorf("accepted invalid branch pattern %q", bad)
		}
	}
	for _, tc := range []struct {
		pattern, branch string
		want            bool
	}{
		{"main", "main", true}, {"main", "topic", false}, {"*", "feat/nested/topic", true}, {"*", "", false},
		{"feat/*", "feat/topic", true}, {"feat/*", "feat/nested/topic", false}, {"feat/*", "feature/topic", false},
		{"release/v[12]", "release/v2", true}, {"release/v[12]", "release/v3", false},
	} {
		if got := MatchBranchPattern(tc.pattern, tc.branch); got != tc.want {
			t.Errorf("MatchBranchPattern(%q, %q) = %v, want %v", tc.pattern, tc.branch, got, tc.want)
		}
	}
}
