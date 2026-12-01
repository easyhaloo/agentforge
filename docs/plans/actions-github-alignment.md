# Actions 与 Commit / PR 联动优化设计方案（GitHub 对齐）

## 1. 背景与目标

当前 AgentForge 的 CI/CD（Actions / Pipelines）已具备工作流定义、版本发布、定时/Tag/Changeset Revision 触发器、Worker 容器执行与 Required Workflows 合入门禁，但与 GitHub Actions / Checks 机制相比仍存在以下断层：

1. **缺少 `push` 分支推送触发器**：直接向 `main` 或特性分支推送代码无法触发工作流。
2. **Commit ↔ Action 联动断裂**：`CommitHistory` 与 `CommitCard` 已预留 `checks` 字段，但后端 `history` / `commit` / `compare` 未聚合 `pipeline_runs` 状态，前端也缺少可点击的 Checks Popover。
3. **PR ↔ Action 联动深度不足**：`PullRequestChecksTab` 仅展示 `required_workflows` 名称与简化状态，缺少 `run_id`、失败态区分、非 Required 的运行记录、Re-run 操作以及直达 `PipelineRunPage` 的链接；`PullRequestCommitsTab` 与 `PullRequestListPage` 也缺少聚合 Check 状态。
4. **Actions 列表缺少反向链接**：`RepositoryActions` 仅展示纯文本 SHA 与分支名，缺少关联的 Commit Subject、PR `#number` 链接以及可点击的 SHA/Branch 跳转。

本方案分两个阶段（Phase 1 + Phase 2）完整打通 **Actions ↔ Commit ↔ PR** 的双向联动与 `push` 触发闭环。

---

## 2. 后端设计（API 契约与数据模型）

### 2.1 Commit / Revision 级 Check 聚合查询（Phase 1）

在 `backend/api/internal/platform/postgres` 新增按 `sha` 批量聚合 `pipeline_runs` 的查询（针对每个 `(sha, pipeline_id)` 取最新一次 `created_at` 的 Run）：

```go
type CommitCheckRun struct {
    RunID       string     `json:"run_id"`
    PipelineID  string     `json:"pipeline_id"`
    Name        string     `json:"name"`
    Status      string     `json:"status"` // queued | running | succeeded | failed | cancelled | timed_out
    Event       string     `json:"event"`
    CreatedAt   time.Time  `json:"created_at"`
    CompletedAt *time.Time `json:"completed_at,omitempty"`
}

type CommitChecksSummary struct {
    Passed  int              `json:"passed"`
    Failed  int              `json:"failed"`
    Pending int              `json:"pending"`
    Total   int              `json:"total"`
    Status  string           `json:"status"` // passed | failed | pending
    Runs    []CommitCheckRun `json:"runs,omitempty"`
}
```

- **聚合规则**：
  - `passed`：`status == "succeeded"` 的数量
  - `failed`：`status IN ("failed", "cancelled", "timed_out")` 的数量
  - `pending`：`status IN ("queued", "running")` 的数量
  - 总体 `status`：存在任意 `failed > 0` 则 `"failed"`；否则存在 `pending > 0` 则 `"pending"`；否则 `"passed"`。
- **注入接口**：
  - `GET /api/v1/organizations/{org}/repositories/{owner}/{repo}/history` & `file-history` & `commit/{sha}` & `compare`：在每条 `RepositoryCommit` 上填充 `checks`（当该 SHA 存在至少 1 条关联 `pipeline_runs` 时返回，否则省略）。

### 2.2 PR Checks 与 Required Workflows 增强（Phase 1）

扩展 `githttp.RequiredWorkflowStatus` 与 `GET /api/v1/organizations/{org}/changesets/{id}/pull-request/required-workflows`：

```go
type RequiredWorkflowStatus struct {
    PipelineID  string     `json:"pipeline_id"`
    Name        string     `json:"name"`
    Status      string     `json:"status"` // passed | failed | running | queued | waiting | behind | source_moved
    RunID       string     `json:"run_id,omitempty"`
    RunStatus   string     `json:"run_status,omitempty"`
    CreatedAt   *time.Time `json:"created_at,omitempty"`
    CompletedAt *time.Time `json:"completed_at,omitempty"`
}
```

- 同时在响应中新增 `runs: CommitCheckRun[]`（基于当前 `revision.CommitSHA` 与 `changeset_id` / `revision_id` 聚合该 Revision 关联的全部 Workflow Runs，并标注 `required?: boolean`），使 `PullRequestChecksTab` 既能展示 Required Workflows 门禁，也能展示非 Required 的工作流运行并支持 **Details** 跳转与 **Re-run**。
- 保留 `CheckRequiredWorkflows` 的严格门禁语义：仅 `status == "passed"`（对应 `succeeded` 且 `checked_source_sha == rev.CommitSHA`）才允许合并。

### 2.3 Actions 列表反链字段增强（Phase 1）

扩展 `delivery.RepositoryAction` 与 `ListRepositoryActions` SQL 查询：
- 新增 `changeset_id?: string`、`pull_number?: number`（当 `trigger_source->>'kind' = 'changeset_revision'` 时关联 `delivery_changesets` 获取 PR 编号）。
- 新增 `commit_subject?: string`（优先取自关联 Changeset/Git 提交摘要，若不可用则安全省略）。

### 2.4 `push` 分支推送触发器与 PR 列表聚合状态（Phase 2）

1. **`push` 触发器**：
   - 在 `pipeline_trigger_bindings` 新增可选字段 `branch_pattern`（单段或通配分支模式，如 `main`、`feat/*`，默认 `*` 表示所有分支）。
   - 在 `pipeline.WorkflowTriggers` / `EnableWorkflowTrigger` 支持 `kind = "push"`。
   - 在 Git HTTP push / Web commit 更新分支 `refs/heads/*` 成功提交后，向 `pipeline_trigger_events` 入队 `kind = "push"`、`ref`、`branch`、`sha`、`beforeSha`、`repository` 事件，由 `AdvanceTriggers` 统一调度创建 `pipeline_runs`。
2. **PR 列表聚合 Check 状态**：
   - 在 `ListChangesets` / PR 列表响应中为每条打开或已关闭的 PR 附带当前 Active Revision 的聚合 `checks?: { passed, failed, pending, total, status }`，供 `PullRequestListPage` 展示状态徽标。

---

## 3. 可复用 UI 组件与页面调整方案

### 3.1 `apps/web/src/shared/ui` 可复用组件优先

1. **新增 / 扩展 `ChecksBadge` 与 `CommitChecksPopover`（置于 `apps/web/src/shared/ui/components/`）**：
   - 支持状态：`passed`（绿色 `Check` / `CheckCircle2`）、`failed`（红色 `X` / `XCircle`）、`pending`（琥珀色 `Clock` / 旋转指示）。
   - **交互**：作为按钮触发 `Popover`，点击展开关联的 Workflow Runs 列表（每行含状态图标、Workflow 名称、耗时/相对时间、`Details` 链接跳至 `PipelineRunPage`）。
   - **无障碍与键盘**：`aria-expanded`、`aria-haspopup="dialog"`、`Escape` 关闭并恢复焦点到触发按钮。
   - **主题 Token**：复用 `--af-color-success`、`--af-color-danger`、`--af-color-warning`、`--af-color-surface-elevated`、`--af-color-border`，兼容浅色与深色模式。
2. **扩展 `CommitCard.tsx`**：
   - `checksSummary` 支持可选 `status: "passed" | "failed" | "pending"` 及 `runs?: CommitCheckRun[]`。
   - 当提供 `runs` 时，渲染可点击的 `CommitChecksPopover`；仅提供计数时保持静态徽标向后兼容。

### 3.2 业务页面集成

1. **`RepositoryActions.tsx`（Actions 列表页）**：
   - Run 标题优先展示 `commit_subject || run.pipeline`；元信息行展示 `WorkflowName · #runShortId · 事件 · PR #123（链接）· actor`。
   - `sha` 渲染为可点击链接（跳转到仓库 Commit 详情 `?change=<sha>`），`branch` 渲染为可点击链接（跳转到对应分支浏览）。
   - `WorkflowTriggers.tsx` 支持选择 `push` 触发类型并输入分支模式（如 `main`、`feat/*`）。
2. **`CommitHistory.tsx` / `RepositoryBrowserPage.tsx` / Commit 详情**：
   - `CommitHistory` 将 `commit.checks` 传入 `CommitCard`，附带 `Details` 跳转链接。
   - `RepositoryBrowserPage` 最新提交栏与 Commit 详情页顶部展示 `CommitChecksPopover`。
3. **`PullRequestChecksTab.tsx` & `PullRequestDetailPage.tsx`**：
   - 统一展示 **Required Workflows** 与 **All Checks for Revision**，每行显示状态图标、Workflow 名称、`Required` 徽章（如适用）、耗时、**Details**（跳 `PipelineRunPage`，带 `?from=...` 返回上下文）和 **Re-run** 按钮（权限为非 `viewer` 时可用）。
   - Merge Box 保留汇总行，支持展开查看各 Check 状态与直达链接。
4. **`PullRequestCommitsTab.tsx` & `PullRequestListPage.tsx`**：
   - `PullRequestCommitsTab` 每条 commit 展示 `ChecksBadge` + `CommitChecksPopover` 与 SHA 跳转。
   - `PullRequestListPage` 每条 PR 行展示当前 Revision 的 `ChecksBadge`（无 checks 时不占位）。

### 3.3 i18n 与响应式要求

- 所有新增文案同步写入 `apps/web/src/locales/en-US/` 与 `apps/web/src/locales/zh-CN/`（`repositories.json`、`pulls.json`、`pipelines.json`）。
- 320px 窄屏下，Actions 列表、Checks Tab、CommitCard Meta 行与 Popover 均需正常换行且无横向溢出。

---

## 4. 验证与交付标准

- **后端**：配置 `DATABASE_URL` 运行 `go test ./...` 与 `go build ./cmd/server`。
- **前端**：运行 `npm test`、`npm run build`。
- **Playwright E2E 与真实浏览器截图**：
  - 覆盖：Actions 列表反链跳转（PR / Commit / Branch）、`push` 触发器配置、Commit 历史 Checks Popover 展开与跳转、PR Checks Tab（Passed/Failed/Pending + Details + Re-run）、PR Commits Tab 与 PR 列表状态徽标。
  - 在浅色/深色及桌面/320px 视口采集真实截图，并产出含截图的中文视觉验证报告。
