package main

import (
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/execution"
)

// The API CI job already pulls postgres:17. Reuse its userspace to exercise the actual runtime limits.
func TestContainerCheck(t *testing.T) {
	if os.Getenv("TEST_PIPELINE_DOCKER") != "1" {
		t.Skip("set TEST_PIPELINE_DOCKER=1 with a local Docker daemon")
	}
	dir := t.TempDir()
	script := `#!/bin/sh
set -eu
test "$(id -u)" = 65532
test ! -w /
test ! -S /var/run/docker.sock
test -w /tmp
test "$(wc -l </proc/net/route)" -eq 1
test "$(cat /sys/fs/cgroup/pids.max)" = 32
if test -f /slow; then sleep 60; else
  test -n "$AGENTFORGE_REVISION_SHA"
  test "$(cat /workspace/build-input)" = pinned
  test ! -d /workspace/.git
  test ! -w /workspace/build-input
  test "$(cat)" = '{"token":"fixture"}'
  echo fixture
fi
`
	if err := os.WriteFile(filepath.Join(dir, "check"), []byte(script), 0755); err != nil {
		t.Fatal(err)
	}
	for _, slow := range []bool{false, true} {
		dockerfile := "FROM postgres:17\nCOPY --chmod=0755 check /usr/local/bin/agentforge-check\n"
		if slow {
			dockerfile += "COPY check /slow\n"
		}
		if err := os.WriteFile(filepath.Join(dir, "Dockerfile"), []byte(dockerfile), 0600); err != nil {
			t.Fatal(err)
		}
		image := "agentforge-worker-test-" + strconv.FormatInt(time.Now().UnixNano(), 10)
		if output, err := exec.Command("docker", "build", "--pull=false", "-t", image, dir).CombinedOutput(); err != nil {
			t.Fatalf("build fixture: %v %s", err, output)
		}
		t.Cleanup(func() { _ = exec.Command("docker", "image", "rm", image).Run() })
		task := execution.Task{RunID: image, StepID: "check", Attempt: 1}
		var capture logPrefix
		if !slow {
			task.OrganizationID, task.PipelineID = "org", "workflow"
			gitRoot := t.TempDir()
			t.Setenv("GIT_REPOSITORY_ROOT", gitRoot)
			repo := filepath.Join(gitRoot, "org", "team", "repo")
			if err := os.MkdirAll(repo, 0700); err != nil {
				t.Fatal(err)
			}
			git := func(args ...string) {
				t.Helper()
				out, err := exec.Command("git", append([]string{"-C", repo, "-c", "user.name=fixture", "-c", "user.email=test@example.invalid"}, args...)...).CombinedOutput()
				if err != nil {
					t.Fatalf("git fixture: %v %s", err, out)
				}
			}
			git("init", "-b", "main")
			git("commit", "--allow-empty", "-m", "base")
			git("checkout", "-b", "topic")
			if err := os.WriteFile(filepath.Join(repo, "build-input"), []byte("pinned"), 0644); err != nil {
				t.Fatal(err)
			}
			git("add", ".")
			git("commit", "-m", "input")
			provider, err := delivery.NewLocalGitProvider(gitRoot, time.Minute)
			if err != nil {
				t.Fatal(err)
			}
			candidate, err := provider.PrepareCandidate(t.Context(), "org", "team/repo", delivery.MergeRequest{Target: "main", Sources: []string{"topic"}})
			if err != nil {
				t.Fatal(err)
			}
			git("checkout", "main")
			task.Integration = &execution.Integration{Repository: "team/repo", MergePreview: candidate}

			task.SecretRefs = map[string]string{"token": "secret://key"}
			root := t.TempDir()
			t.Setenv("PIPELINE_SECRETS_DIR", root)
			scope := filepath.Join(root, "org", "workflow", task.StepID)
			if err := os.MkdirAll(scope, 0700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(scope, "key"), []byte("fixture"), 0600); err != nil {
				t.Fatal(err)
			}
		}
		ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
		defer cancel()
		done := make(chan error, 1)
		go func() { done <- containerCheck(ctx, task, image, &capture) }()
		if slow {
			running := false
			for i := 0; i < 50; i++ {
				out, _ := exec.Command("docker", "inspect", "--format", "{{.State.Running}}", "af-"+image+"-check-1").Output()
				if strings.TrimSpace(string(out)) == "true" {
					running = true
					break
				}
				time.Sleep(100 * time.Millisecond)
			}
			cancel()
			if !running {
				t.Fatal("long-running check did not start")
			}
		}
		err := <-done
		if slow {
			if err == nil || !errors.Is(ctx.Err(), context.Canceled) {
				t.Fatal("container did not stop on cancellation")
			}
			if exec.Command("docker", "inspect", "af-"+image+"-check-1").Run() == nil {
				t.Fatal("cancelled container still exists")
			}
		} else {
			if err != nil || capture.text() != "" {
				t.Fatalf("isolation or log suppression failed: %v", err)
			}
			candidate := task.Integration
			task.Integration = nil
			for _, kind := range []string{"changeset_revision", "push", "rerun"} {
				t.Run(kind, func(t *testing.T) {
					var capture logPrefix
					task.Trigger = &execution.TriggerSource{Kind: kind, Repository: candidate.Repository, SHA: candidate.Sources[0].SHA}
					if kind == "changeset_revision" {
						task.Trigger.BaseSHA = candidate.Target.SHA
					}
					if err := containerCheck(ctx, task, image, &capture); err != nil || capture.text() != "" {
						t.Fatalf("revision checkout isolation or log suppression failed: %v", err)
					}
				})
			}
		}
	}
}

func TestLogPrefixDrainsAndBoundsOutput(t *testing.T) {
	var output logPrefix
	data := []byte("\x00\xff" + strings.Repeat("x", 20000))
	n, err := output.Write(data)
	if err != nil || n != len(data) || len(output.text()) != 8191 || strings.ContainsRune(output.text(), 0) {
		t.Fatalf("captured %d bytes from %d, %v", len(output.text()), n, err)
	}
}

func TestSecretInputIsStepScoped(t *testing.T) {
	base := t.TempDir()
	dir := filepath.Join(base, "org", "workflow", "check")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "key"), []byte("fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	task := execution.Task{OrganizationID: "org", PipelineID: "workflow", StepID: "check", SecretRefs: map[string]string{"token": "secret://key"}}
	input, err := secretInput(base, task)
	if err != nil {
		t.Fatal(err)
	}
	b, err := io.ReadAll(input)
	if err != nil || string(b) != `{"token":"fixture"}` {
		t.Fatal("bad injected value")
	}
	for _, task := range []execution.Task{{OrganizationID: "other", PipelineID: "workflow", StepID: "check", SecretRefs: task.SecretRefs}, {OrganizationID: "org", PipelineID: "workflow", StepID: "other", SecretRefs: task.SecretRefs}, {OrganizationID: "org", PipelineID: "workflow", StepID: "check", SecretRefs: map[string]string{"token": "secret://../key"}}} {
		if _, err := secretInput(base, task); err != secretUnavailable {
			t.Fatal("resolved outside step scope")
		}
	}
}

func TestPinnedRevisionTasksPreservePullEvidenceBoundary(t *testing.T) {
	for _, tc := range []struct {
		kind, base, repo, sha string
		checkout, pull        bool
	}{
		{"changeset_revision", "base", "team/repo", "commit", true, true},
		{"changeset_revision", "", "team/repo", "commit", false, false},
		{"push", "base", "team/repo", "commit", true, false},
		{"rerun", "base", "team/repo", "commit", true, false},
		{"rerun", "", "team/repo", "", false, false},
		{"rerun", "", "", "commit", false, false},
		{"schedule", "", "", "", false, false},
	} {
		task := execution.Task{Trigger: &execution.TriggerSource{Kind: tc.kind, BaseSHA: tc.base, Repository: tc.repo, SHA: tc.sha}}
		if pinnedRevisionTask(task) != tc.checkout || pullRevisionTask(task) != tc.pull {
			t.Errorf("%+v: checkout=%v, pull evidence=%v", tc, pinnedRevisionTask(task), pullRevisionTask(task))
		}
	}
}

func TestContainerCheckPinsPushAndRerun(t *testing.T) {
	root := t.TempDir()
	t.Setenv("GIT_REPOSITORY_ROOT", root)
	repo := filepath.Join(root, "org", "team", "repo")
	if err := os.MkdirAll(repo, 0700); err != nil {
		t.Fatal(err)
	}
	git := func(args ...string) string {
		t.Helper()
		cmd := exec.Command("git", append([]string{"-C", repo, "-c", "user.name=fixture", "-c", "user.email=test@example.invalid"}, args...)...)
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("git %v: %v %s", args, err, out)
		}
		return strings.TrimSpace(string(out))
	}
	git("init", "-b", "main")
	for _, content := range []string{"pinned", "new tip"} {
		if err := os.WriteFile(filepath.Join(repo, "build-input"), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
		git("add", "build-input")
		git("commit", "-m", content)
	}
	sha := git("rev-parse", "HEAD^")
	bin := t.TempDir()
	docker := `#!/bin/sh
set -eu
for arg in "$@"; do
  case "$arg" in
    type=bind,source=*,target=/workspace,readonly)
      checkout=${arg#type=bind,source=}
      checkout=${checkout%,target=/workspace,readonly} ;;
    AGENTFORGE_REVISION_SHA=*) revision=${arg#AGENTFORGE_REVISION_SHA=} ;;
  esac
done
test ! -e "$checkout/.git"
printf '%s\n' "$revision"
cat "$checkout/build-input"
`
	if err := os.WriteFile(filepath.Join(bin, "docker"), []byte(docker), 0700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
	for _, kind := range []string{"push", "rerun"} {
		t.Run(kind, func(t *testing.T) {
			task := execution.Task{OrganizationID: "org", RunID: "run", StepID: "check", Attempt: 1,
				Trigger: &execution.TriggerSource{Kind: kind, Repository: "team/repo", SHA: sha}}
			var capture logPrefix
			if err := containerCheck(t.Context(), task, "fixture", &capture); err != nil {
				t.Fatal(err)
			}
			if got := capture.text(); got != sha+"\npinned" {
				t.Fatalf("workspace source = %q, want %q", got, sha+"\npinned")
			}
		})
	}
}
