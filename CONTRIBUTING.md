# Contributing to AgentForge

Thanks for your interest in contributing! This guide covers the essentials; the linked documents go deeper.

## Read First

1. **[AGENTS.md](AGENTS.md)** — Universal AI development standards, product context, and domain rules
2. **[Agent Collaboration](docs/development/agent-collaboration.md)** — How delegated implementation, handoff, and review work
3. **[Frontend Development](docs/development/frontend.md)** — Standards for `apps/web` (React/TypeScript)
4. **[Backend Development](docs/development/backend.md)** — Standards for `backend/api` (Go)
5. **[Testing Guide](docs/testing/setup.md)** — Test environment setup (backend tests require `DATABASE_URL`)

## Workflow

1. **Branch from `main`** using a descriptive name: `feature/<description>`, `fix/<description>`, or `refactor/<description>`.
2. **Make focused changes.** Keep every changed line traceable to the task. Do not refactor, reformat, or "improve" unrelated code.
3. **Verify before committing.**
   - For documentation-only changes, follow any changed relative links to verify they resolve and run `git diff --check`. The pre-commit hook [`.husky/check-doc-placement`](.husky/check-doc-placement) enforces the [documentation placement rules](CLAUDE.md#documentation-placement-rules).
   - Frontend: `npm test` and `npm run build` (run inside `apps/web/`)
   - Backend: `go test ./...` and `go build ./cmd/server` (run inside `backend/api/`, needs `DATABASE_URL`)
4. **Commit** with the format `type(scope): description` — for example, `fix(frontend): correct Revision identity binding in Evidence display`.
5. **Pull before pushing:** `git fetch origin && git rebase origin/main`, then push your branch.
6. **Open a pull request** targeting `main`. PRs are squash-merged, so the PR title must follow the commit message format. Include a summary and testing notes in the description.

## Never Do

- `git reset --hard` — destroys uncommitted work
- `git clean -f` without explicit confirmation — deletes untracked files
- `git push --force` to `main` — protected branch

## Questions

Check [AGENTS.md](AGENTS.md) for repository conventions, or open an issue to discuss a change before investing in a large implementation.
