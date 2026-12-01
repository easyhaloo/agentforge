# Actions 与 Commit / PR 联动优化视觉验证报告

- **工作树**：`.worktrees/actions-github-alignment`
- **分支**：`feat/actions-github-alignment`
- **基线提交**：`a7d2fb52`（`main`）
- **设计文档**：[actions-github-alignment.md](actions-github-alignment.md)

---

## 1. 实施摘要（Phase 1 + Phase 2）

### 1.1 后端实现（Go + PostgreSQL）
1. **Commit / Revision 级 Check 聚合查询（Phase 1）**：
   - 新增 [commit_checks.go](../../backend/api/internal/platform/postgres/commit_checks.go) 与 [checks.go](../../backend/api/internal/delivery/checks.go)，按 `(sha, pipeline_id)` 聚合最新 `pipeline_runs` 状态，产出 `CommitChecksSummary`（`passed`、`failed`、`pending`、`total`、`status`、`runs[]`）。
   - 已注入仓库 `history`、`file-history`、`commit` 详情与 `compare` 响应。
2. **PR Checks 与 Required Workflows 增强（Phase 1）**：
   - 扩展 [required_workflows.go](../../backend/api/internal/githttp/required_workflows.go)、[required_workflows.go](../../backend/api/internal/platform/postgres/required_workflows.go) 与 [pull_request_workflows.go](../../backend/api/internal/platform/httpserver/pull_request_workflows.go)，补充 `run_id`、`run_status`、`created_at`、`completed_at` 及当前 Revision 关联的全部 `runs` 列表，同时保持合入门禁仅在 `passed` 时放行。
3. **Actions 列表反向关联（Phase 1）**：
   - 新增迁移 [065_commit_checks_and_pull_numbers.sql](../../backend/api/internal/platform/postgres/migrations/065_commit_checks_and_pull_numbers.sql) 并更新 [repository_catalog.go](../../backend/api/internal/platform/postgres/repository_catalog.go)，`ListRepositoryActions` 返回 `changeset_id`、`pull_number` 与 `commit_subject`。
4. **`push` 分支推送触发器与 PR 列表聚合状态（Phase 2）**：
   - 新增迁移 [064_pipeline_push_triggers.sql](../../backend/api/internal/platform/postgres/migrations/064_pipeline_push_triggers.sql)、[push_triggers.go](../../backend/api/internal/platform/postgres/push_triggers.go) 与 [branch_pattern_test.go](../../backend/api/internal/pipeline/branch_pattern_test.go)，支持 `kind = 'push'` 与 `branch_pattern`（如 `feat/*`），Git 推送后自动入队并由 `AdvanceTriggers` 调度运行。
   - PR 列表接口（`changesets`）附带当前 Active Revision 的聚合 `checks` 状态。

### 1.2 前端实现（React + TypeScript，复用组件优先）
1. **可复用基础组件（`apps/web/src/shared/ui/components/`）**：
   - 新增 [CommitChecksPopover.tsx](../../apps/web/src/shared/ui/components/CommitChecksPopover.tsx)（含 `ChecksBadge`、`CommitChecksPopover`），支持 `passed` / `failed` / `pending` 状态徽标、点击展开关联 Runs 列表、直达 `PipelineRunPage` 详情链接、`Escape` 关闭与焦点恢复；配套单元测试 [CommitChecksPopover.test.tsx](../../apps/web/src/shared/ui/components/CommitChecksPopover.test.tsx) 与 `ui-showcase` 示例。
   - 扩展 [CommitCard.tsx](../../apps/web/src/shared/ui/components/CommitCard.tsx)，当提供 `checksSummary.runs` 时渲染可交互的 `CommitChecksPopover`，仅提供计数时保持向后兼容。
2. **业务页面集成**：
   - [RepositoryActions.tsx](../../apps/web/src/pages/repositories/RepositoryActions.tsx)：主标题展示 `commit_subject || run.pipeline`，次行展示 `WorkflowName #shortId · 事件 · PR #number（可点击）· actor · sha（跳 Commit 详情）`，分支标签支持点击跳转分支代码视图。
   - [WorkflowTriggers.tsx](../../apps/web/src/pages/repositories/WorkflowTriggers.tsx)：新增 `push` 事件及 `Branch pattern` 配置。
   - [CommitHistory.tsx](../../apps/web/src/pages/repositories/CommitHistory.tsx) 与 [RepositoryBrowserPage.tsx](../../apps/web/src/pages/repositories/RepositoryBrowserPage.tsx)：提交历史、最新提交栏与 Commit 详情页均接入 `CommitChecksPopover`。
   - [PullRequestChecksTab.tsx](../../apps/web/src/pages/pulls/PullRequestChecksTab.tsx) 与 [PullRequestDetailPage.tsx](../../apps/web/src/pages/pulls/PullRequestDetailPage.tsx)：展示 `All checks for revision` 列表、状态图标、**Details** 跳转（带返回 PR Checks 面包屑）与 **Re-run** 操作，并与 Merge Box 联动。
   - [PullRequestCommitsTab.tsx](../../apps/web/src/pages/pulls/PullRequestCommitsTab.tsx) 与 [PullRequestListPage.tsx](../../apps/web/src/pages/pulls/PullRequestListPage.tsx)：展示提交与 PR 维度的聚合 Check 状态徽标。
   - 同步补齐 `en-US` 与 `zh-CN` 双语翻译资源。

---

## 2. 审查与验证结果

### 2.1 代码审查结论

- 核对 Go 响应、OpenAPI 和 TypeScript，统一 PR Checks 的 `runs` 为必返数组。页面首次拿到空数组时会在打开的 Checks 页继续轮询，新增回归测试覆盖触发器延迟入队。
- 交付仍以当前 Revision 的证据和评审判定。Required Workflows 只认可当前 Revision、匹配 SHA 且确实检出该 SHA 的原始自动运行。真实 PostgreSQL 集成测试覆盖旧 Revision 和手动运行无法放行，以及重新运行保留 Revision 归属、独立于合并门禁。
- TypeScript strict 构建与 `en-US`、`zh-CN` 的翻译键校验通过。E2E 区分 Git 提交标题与 PR 标题，覆盖 PR、SHA、分支反链以及 Details 和 Re-run。两个测试文件启动的 Worker 均继承同一镜像配置。
- 浏览器验证了 `Enter` 和 `Space` 打开 Checks Popover、`Escape` 关闭并把焦点还给触发按钮。浅色及深色主题在 `1440px` 和 `320px` 下均无页面横向溢出。

### 2.2 精确测试计数

2026 年 11 月 30 日在 `colima-agentforge-179` 复验。真实 Go API 和 Git HTTP 使用 `18092`，Vite 使用 `44173`，隔离的 PostgreSQL 17 使用 `15482`。请求中的镜像摘要只有 63 位，Docker 拒绝解析。两条 E2E spec 的 Worker 实际使用 Colima 可解析的缓存镜像 `alpine@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f`，容器脚本用例验证了成功、失败和重新运行的状态及日志。

| 验证项 | 命令 | 结果 |
| --- | --- | --- |
| 后端测试 | `go test -count=1 ./...`（`DATABASE_URL` 指向独立测试库 `agentforge_checks`） | 通过，含 PostgreSQL 集成测试 |
| 后端编译 | `go build ./cmd/server`、`go build ./cmd/pipeline-worker` | 通过 |
| 前端单元测试 | `npm test` | **64 文件 / 498 用例通过** |
| 前端 i18n 校验 | `npm run check:i18n` | **2 文件 / 19 用例通过** |
| 前端类型检查与构建 | `npm run build` | `tsc --noEmit && vite build` 通过 |
| 两条 E2E spec 联合复验 | `npx playwright test e2e/repository-actions.pw.ts e2e/actions-github-alignment.pw.ts` | **6/6 通过，0 失败，0 跳过（26.8s）** |
| `repository-actions.pw.ts` | 同上 | **5/5**，2 个 mock 用例、3 个真实 API 用例（含容器脚本） |
| `actions-github-alignment.pw.ts` | 同上 | **1/1**，真实 API、Git HTTP 与 Worker，采集 20 张截图 |

---

## 3. 真实浏览器截图采集验证

所有截图均由 Playwright 在真实 Go API + PostgreSQL + Git HTTP + `pipeline-worker` 环境下采集。20 张 PNG 保存于 `docs/plans/screenshots/actions-github-alignment/`，尺寸为 `1440×1000` 或 `320×900`，下方 12 条内嵌路径均已核验。

### 3.1 Actions 列表（Commit Subject、PR 编号反链、可点击 SHA 与 Branch）
- 浅色桌面（1440px）：
  ![Actions 浅色桌面](screenshots/actions-github-alignment/actions-light-1440.png)
- 深色桌面（1440px）：
  ![Actions 深色桌面](screenshots/actions-github-alignment/actions-dark-1440.png)
- 浅色窄屏（320px）：
  ![Actions 浅色窄屏](screenshots/actions-github-alignment/actions-light-320.png)

### 3.2 Commit 历史 Checks Popover（绿勾/红叉/黄点聚合 + Details 跳转）
- 浅色桌面（1440px）：
  ![Commit Checks Popover 浅色桌面](screenshots/actions-github-alignment/commit-popover-light-1440.png)
- 深色桌面（1440px）：
  ![Commit Checks Popover 深色桌面](screenshots/actions-github-alignment/commit-popover-dark-1440.png)
- 深色窄屏（320px）：
  ![Commit Checks Popover 深色窄屏](screenshots/actions-github-alignment/commit-popover-dark-320.png)

### 3.3 PR Checks Tab（全量检查列表 + Details / Re-run）
- 浅色桌面（1440px）：
  ![PR Checks Tab 浅色桌面](screenshots/actions-github-alignment/pr-checks-light-1440.png)
- 深色桌面（1440px）：
  ![PR Checks Tab 深色桌面](screenshots/actions-github-alignment/pr-checks-dark-1440.png)
- 浅色窄屏（320px）：
  ![PR Checks Tab 浅色窄屏](screenshots/actions-github-alignment/pr-checks-light-320.png)

### 3.4 PR Commits Tab 与 PR 列表页聚合状态徽标
- PR Commits Tab 浅色桌面（1440px）：
  ![PR Commits Tab 浅色桌面](screenshots/actions-github-alignment/pr-commits-light-1440.png)
- PR 列表页浅色桌面（1440px）：
  ![PR 列表页浅色桌面](screenshots/actions-github-alignment/pr-list-light-1440.png)
- PR 列表页深色窄屏（320px）：
  ![PR 列表页深色窄屏](screenshots/actions-github-alignment/pr-list-dark-320.png)
