package delivery

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLocalGitPreviewListsPinnedTreeAndReadsExactBlob(t *testing.T) {
	root := t.TempDir()
	repository := filepath.Join(root, "org-a", "team", "repo")
	if err := os.MkdirAll(filepath.Join(repository, "docs"), 0700); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "init", "-b", "main")
	want := []byte{0, 1, 2, ' ', '\n', '\t'}
	if err := os.WriteFile(filepath.Join(repository, "docs", "binary.dat"), want, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(repository, "README.md"), []byte("# Hello\n"), 0600); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "add", ".")
	gitTest(t, repository, "commit", "-m", "initial")
	commit := stringTrim(gitTest(t, repository, "rev-parse", "HEAD"))

	provider, err := NewLocalGitProvider(root, 10*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	entries, err := provider.ListTree(context.Background(), "org-a", "team/repo", commit, "docs")
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Name != "binary.dat" || entries[0].Kind != "file" {
		t.Fatalf("unexpected tree entries: %#v", entries)
	}
	got, object, err := provider.ReadBlob(context.Background(), "org-a", "team/repo", commit, "docs/binary.dat", 1024)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want) {
		t.Fatalf("blob bytes = %v, want %v", got, want)
	}
	if len(object) != 40 {
		t.Fatalf("object id = %q", object)
	}
	if _, _, err := provider.ReadBlob(context.Background(), "org-a", "team/repo", commit, "docs/binary.dat", 2); err != ErrPreviewTooLarge {
		t.Fatalf("expected size limit error, got %v", err)
	}
}

func TestLocalGitPreviewRejectsTraversalAndInvalidCommit(t *testing.T) {
	provider, err := NewLocalGitProvider(t.TempDir(), time.Second)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := provider.ListTree(context.Background(), "org-a", "team/repo", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "../outside"); err != ErrPreviewPathInvalid {
		t.Fatalf("expected traversal rejection, got %v", err)
	}
	if _, _, err := provider.ReadBlob(context.Background(), "org-a", "team/repo", "not-a-commit", "README.md", 1024); err != ErrPreviewPathInvalid {
		t.Fatalf("expected invalid commit rejection, got %v", err)
	}
}

func TestLocalGitPreviewListsCommitHistoryPinnedToRevision(t *testing.T) {
	root := t.TempDir()
	repository := filepath.Join(root, "org-a", "team", "history")
	if err := os.MkdirAll(repository, 0700); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "init", "-b", "main")
	if err := os.WriteFile(filepath.Join(repository, "README.md"), []byte("first\n"), 0600); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "add", ".")
	gitTest(t, repository, "commit", "-m", "first commit")
	first := stringTrim(gitTest(t, repository, "rev-parse", "HEAD"))
	if err := os.WriteFile(filepath.Join(repository, "README.md"), []byte("second\n"), 0600); err != nil {
		t.Fatal(err)
	}
	body := "Explain the change.\n\nPreserve the second paragraph."
	gitTest(t, repository, "commit", "-am", "second commit", "-m", body)
	second := stringTrim(gitTest(t, repository, "rev-parse", "HEAD"))

	provider, err := NewLocalGitProvider(root, 10*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	history, err := provider.ListHistory(context.Background(), "org-a", "team/history", second, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(history) != 2 || history[0].SHA != second || history[0].Subject != "second commit" || history[0].Body != "" || history[1].SHA != first {
		t.Fatalf("unexpected history: %#v", history)
	}
	latest, err := provider.ListHistory(context.Background(), "org-a", "team/history", second, 1)
	if err != nil || len(latest) != 1 || latest[0].SHA != second || latest[0].Body != body {
		t.Fatalf("single-commit history should include the message body: %#v, %v", latest, err)
	}
	pinned, err := provider.ListHistory(context.Background(), "org-a", "team/history", first, 1)
	if err != nil {
		t.Fatal(err)
	}
	if len(pinned) != 1 || pinned[0].SHA != first || pinned[0].Body != "" {
		t.Fatalf("history was not pinned to requested commit: %#v", pinned)
	}
	messageFile := filepath.Join(t.TempDir(), "message")
	if err := os.WriteFile(messageFile, []byte("large body\n\n"+strings.Repeat("x", 1<<20)), 0600); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "commit", "--allow-empty", "-F", messageFile)
	large := stringTrim(gitTest(t, repository, "rev-parse", "HEAD"))
	latest, err = provider.ListHistory(context.Background(), "org-a", "team/history", large, 1)
	if err != nil || len(latest) != 1 || latest[0].SHA != large || latest[0].Subject != "large body" || latest[0].Body != "" {
		t.Fatalf("oversized body should leave the commit summary available: got %d commits, %v", len(latest), err)
	}
	if _, err := provider.ListHistory(context.Background(), "org-a", "team/history", second, 101); err != ErrPreviewPathInvalid {
		t.Fatalf("expected invalid limit rejection, got %v", err)
	}
}

func TestLocalGitPreviewComparesImmutableCommits(t *testing.T) {
	root := t.TempDir()
	repository := filepath.Join(root, "org-a", "team", "compare")
	if err := os.MkdirAll(repository, 0700); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "init", "-b", "main")
	if err := os.WriteFile(filepath.Join(repository, "README.md"), []byte("before\n"), 0600); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "add", ".")
	gitTest(t, repository, "commit", "-m", "base")
	base := stringTrim(gitTest(t, repository, "rev-parse", "HEAD"))
	if err := os.WriteFile(filepath.Join(repository, "README.md"), []byte("after\n"), 0600); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "commit", "-am", "head")
	head := stringTrim(gitTest(t, repository, "rev-parse", "HEAD"))

	provider, err := NewLocalGitProvider(root, 10*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	patch, err := provider.Compare(context.Background(), "org-a", "team/compare", base, head)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains([]byte(patch), []byte("-before")) || !bytes.Contains([]byte(patch), []byte("+after")) {
		t.Fatalf("compare patch missing expected changes: %s", patch)
	}
	initialPatch, err := provider.Compare(context.Background(), "org-a", "team/compare", "", base)
	if err != nil || !strings.Contains(initialPatch, "+++ b/README.md") || !strings.Contains(initialPatch, "+before") {
		t.Fatalf("compare to empty tree: %v, patch %q", err, initialPatch)
	}
	if _, err := provider.Compare(context.Background(), "org-a", "team/compare", "invalid", head); err != ErrPreviewPathInvalid {
		t.Fatalf("expected invalid commit rejection, got %v", err)
	}
}

func TestLocalGitPreviewListsFileHistoryAndBlameAtPinnedCommit(t *testing.T) {
	root := t.TempDir()
	repository := filepath.Join(root, "org-a", "team", "history")
	if err := os.MkdirAll(repository, 0700); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "init", "-b", "main")
	file := filepath.Join(repository, "README.md")
	if err := os.WriteFile(file, []byte("first\nsecond\n"), 0600); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "add", ".")
	gitTest(t, repository, "commit", "-m", "initial file")
	if err := os.WriteFile(file, []byte("first changed\nsecond\n"), 0600); err != nil {
		t.Fatal(err)
	}
	gitTest(t, repository, "commit", "-am", "update first line")
	commit := stringTrim(gitTest(t, repository, "rev-parse", "HEAD"))
	provider, err := NewLocalGitProvider(root, 10*time.Second)
	if err != nil {
		t.Fatal(err)
	}

	history, err := provider.ListFileHistory(context.Background(), "org-a", "team/history", commit, "README.md", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(history) != 2 || history[0].Subject != "update first line" || history[1].Subject != "initial file" {
		t.Fatalf("unexpected file history: %#v", history)
	}
	blame, err := provider.Blame(context.Background(), "org-a", "team/history", commit, "README.md", 1, 2)
	if err != nil {
		t.Fatal(err)
	}
	if len(blame) != 2 || blame[0].Content != "first changed" || blame[1].Content != "second" || blame[0].Summary != "update first line" {
		t.Fatalf("unexpected blame output: %#v", blame)
	}
	if _, err := provider.Blame(context.Background(), "org-a", "team/history", commit, "README.md", 1, 501); err != ErrPreviewPathInvalid {
		t.Fatalf("expected blame range limit, got %v", err)
	}
}
