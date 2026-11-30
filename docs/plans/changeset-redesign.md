# Changeset 机制复盘、去 JSON 化重构与 UI 优化方案

## 1. 背景与目标

本方案针对 AgentForge 当前 Changeset 交付机制进行系统性重构，解决以下核心问题：

1. **禁止主业务数据使用 JSON 存储**：彻底移除 `delivery_changesets.state` JSONB 单列存储，将 Changeset、Revision、Evaluation、Evidence、Review、Merge、PR 元数据、评论及审计全部拆分为强类型关系型表与列；仅不可变附带扩展元数据允许按需使用 JSON。
2. **消除 `O(N)` 查询瓶颈与写放大**：将 `status`、`reviewer`、`state`、`kind`、`q` 等过滤条件下推至 PostgreSQL 索引查询。
3. **补全领域状态机与协作能力**：
   - 为非 PR Changeset 补全 `closed`（关闭/废弃）终态及重新打开能力。
   - 支持同一 Revision 下的多 Reviewer 并行评审（每个 Reviewer 在同一 Revision 下至多一条有效评审，支持可配置的 `required_approvals` 与 `changes_requested` 阻断）。
   - 打通 Git `push` 事件到开放 Changeset/PR 的自动 Revision 追加。
4. **收敛前端信息架构与 UI 体验**：
   - 明确组织级 `Changesets`（全局交付工作台）与仓库级 `Pull Requests`（代码评审主界面）的职责边界，从 `ChangesetsPage` 点击 PR 条目直接进入 PR 详情页。
   - 升级 `ChangesetDetailPage`，使用分支选择器与成员选择器替换纯文本手输，补全门禁检查清单（Gate Checklist）、关闭操作与内嵌 Diff 预览。
   - 增强 `PullRequestDetailPage` 的跨 Revision 增量对比与历史 Stale 记录折叠展示。
   - 隔离本地模拟原型 `DeliveryFlow`，避免与真实 Changeset 混淆。

---

## 2. 数据库去 JSON 化设计（PostgreSQL）

### 2.1 表结构设计

1. **`delivery_changesets`（主表）**
   - 主业务列：`organization_id`, `id`, `repository`, `title`, `created_by`, `lifecycle_status`, `closed`, `closed_at`, `closed_by`
   - PR 关联列：`is_pull_request`, `pr_base_branch`, `pr_source_branch`, `pr_description`, `pr_draft`
   - 当前指针与合并列：`current_revision_id`, `merge_id`, `merge_revision_id`, `merge_actor`, `merge_target_ref`, `merge_commit_sha`, `merged_at`
   - 并发与时间列：`version`, `created_at`, `updated_at`
   - **移除**：`state JSONB`、`pull_merge_intent JSONB`（合并意图拆为独立强类型表 `delivery_pull_merge_intents`）。
2. **`delivery_changeset_revisions`**
   - `(organization_id, changeset_id, id)` PK, `seq INT`, `ref`, `commit_sha`, `parent_sha`, `base_sha`, `created_at`
   - 索引：`(organization_id, commit_sha)` 加速按提交反查。
3. **`delivery_changeset_evaluations`**
   - `(organization_id, changeset_id, id)` PK, `revision_id`, `seq INT`, `base_sha`, `status`, `summary`, `created_at`
4. **`delivery_changeset_evidence`**
   - `(organization_id, changeset_id, id)` PK, `revision_id`, `evaluation_id`, `kind`, `uri`, `sha256`, `size_bytes`, `status`, `created_at`
5. **`delivery_changeset_reviews`**
   - `(organization_id, changeset_id, id)` PK, `revision_id`, `seq INT`, `reviewer`, `status`, `comment`, `created_at`
   - 索引：`(organization_id, reviewer, status)` 加速 `reviewer=me` 过滤。
6. **`delivery_changeset_comments`**
   - `(organization_id, changeset_id, id)` PK, `seq INT`, `author`, `body`, `revision_id`, `path`, `side`, `line`, `resolved_by`, `resolved_at`, `created_at`
7. **`delivery_changeset_audit`**
   - `(organization_id, changeset_id, sequence)` PK, `actor`, `operation`, `target_id`, `outcome`, `at`
8. **`delivery_pull_merge_intents`**
   - `(organization_id, changeset_id)` PK, `id`, `revision_id`, `actor`, `created_at`, `target_ref`, `target_sha`, `candidate_sha`, `strategy`, `source_ref`, `source_sha`, `merge_message_title`, `merge_message_body`

### 2.2 数据迁移与触发器更新

- 编写幂等 SQL 迁移脚本：先创建新表与新列，将存量 `delivery_changesets.state` 与 `pull_merge_intent` 数据完整迁移至新表/新列，核验后删除 `state` 与 `pull_merge_intent` 列。
- 更新 `014_pipeline_triggers.sql`、`058_project_workflows.sql`、`060_project_workflow_runs.sql` 中的触发器，改为直接监听 `delivery_changeset_revisions` 插入与 `delivery_changesets` 强类型列变更。
- 同步更新 `store.go`、`integration.go`、`merge_queue.go`、`pull_merge.go`、`branch_cleanup.go`、`issues.go`、`issues_list.go`、`issue_commit_links.go` 等所有查询。

---

## 3. 领域模型与后端能力升级

1. **新增 `LifecycleClosed`（`closed`）**：
   - 新增 `CloseChangeset(actor, now)` 与 `ReopenChangeset(actor, now)`（同时兼容 PR 与非 PR Changeset；已合并的 Changeset 禁止关闭）。
   - `Lifecycle()` 在 `c.Merge != nil` 之后优先判断 `c.Closed || (c.PullRequest != nil && c.PullRequest.Closed)` 返回 `LifecycleClosed`。
   - 新增 HTTP 路由 `POST /api/v1/organizations/{organizationID}/changesets/{id}/state`（支持 `{"action":"close"|"reopen"}`）。
2. **多 Reviewer 并行评审**：
   - `AssignReview` 允许同一 Revision 存在多个不同 `reviewer` 的 `pending`/`approved` 评审；仅当同一 `reviewer` 在同一 Revision 上已有 `pending` 评审时将其旧评审置为 `stale`。
   - `ValidateMerge` 校验：当前 Revision 无有效 `rejected`（除非后续同一 Reviewer 重新批准或新 Revision 重置），且 `approved` 评审数量满足策略要求（默认 1，支持仓库/组织规则配置）。
3. **Git Push 自动追加 Revision**：
   - 在第一方 Git Smart HTTP push 成功事件处理中，查询同组织同仓库下 `source_branch == pushed_branch` 且未关闭未合并的 Changeset/PR，若 `CommitSHA` 变化则幂等追加新 Revision（触发流水线订阅与后续评估）。

---

## 4. 前端共享组件与 UI 调整方案

### 4.1 信息架构与列表页（`ChangesetsPage`）
- 列表表格增加「类型（PR / Changeset）」与「分支（`source → base`）」信息展示；点击带 `pull_request` 的条目跳转至 PR 详情页。
- 增加「类型」筛选（全部 / Pull Request / Changeset）及 `closed` 状态支持。
- 创建区支持选择仓库、分支（可选，复用 Ref 选择逻辑）与标题。

### 4.2 详情页升级（`ChangesetDetailPage`）
- **交互控件替换**：
  - `AddRevision` 表单：用仓库 `Branch/Tag` 选择器替换纯文本 `Input`。
  - `AssignReview` 表单：用组织成员选择器（`Select` / `UserPicker`）替换纯文本 `reviewerID`。
- **门禁检查清单（Gate Checklist）**：展示 `Revision`、`Evaluation`、`Evidence`、`Review` 的当前状态与阻塞原因。
- **关闭 / 重新打开**：为未合并的 Changeset 提供「关闭 / 重新打开」操作按钮及确认状态。
- **内嵌 Diff 预览**：增加 `files` 标签页或概览区复用 diff 展示能力，查看当前 Revision 相对默认分支的改动。

### 4.3 PR 详情页增强（`PullRequestDetailPage`）
- 侧边栏支持展示多 Reviewer 列表与各自评审状态（Pending / Approved / Changes Requested）。
- 在历史评审与评估记录中折叠 `stale` 条目，突出当前 Revision 的有效门禁。
- 在文件/提交上下文中提供「当前 Revision 与上一 Revision」或基线对比入口。

### 4.4 双语与无障碍规范
- 所有新增与修改文案同步写入 `apps/web/src/shared/i18n/locales/en-US/` 与 `zh-CN/`。
- 遵守 `AGENTS.md` 与 `docs/development/frontend.md`：TypeScript 严格模式无 `any`，焦点恢复与键盘可达，支持 320px 窄屏与浅/深色主题。

---

## 5. 验证与交付标准

- **后端**：配置测试数据库并运行 `cd backend/api && go test ./... && go build ./cmd/server`。
- **前端**：运行 `cd apps/web && npm test && npm run build && npm run test:e2e`，并采集关键页面的真实浏览器截图。
