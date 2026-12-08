# 跨仓库 Changeset（Cross-Repository PR）前后端重构方案

> **状态**：架构与产品设计定稿，待分阶段实施  
> **创建日期**：2026-12-07  
> **核心定位**：`Changeset` 是 AgentForge 面向**跨仓库协同交付**的 PR 机制；单仓变更继续由仓库内 `PullRequest` 承载，而 `Changeset` 负责将多个关联仓库的分支、验证证据（Evidence）、评审（Review）与合并（Merge）聚合为一个不可分割的交付单元。

---

## 1. 现状与核心问题

1. **后端模型限制**：当前 [changeset.go](../../backend/api/internal/delivery/changeset.go) 中的 `Changeset.Repository` 为单数 `string`，`delivery_changesets` 表与 `delivery_changeset_revisions` 表均按单仓库设计，无法绑定多个仓库的分支与提交快照。
2. **产品流程错位**：前端 `ChangesetCreatePage` 只能选择单个仓库与单个源分支，导致体验与单仓 `PullRequestComparePage` 高度重叠，无法满足多仓联动变更（如前端 + 后端 + 基础设施配置）的统一创建、对比、联调评估与协同合并需求。

---

## 2. 后端领域模型与数据库演进（向后兼容）

### 2.1 数据库迁移（`067_cross_repo_changeset_targets.sql`）

1. **新增参与仓库目标表 `delivery_changeset_targets`**：
   ```sql
   CREATE TABLE IF NOT EXISTS delivery_changeset_targets (
       organization_id TEXT NOT NULL,
       changeset_id TEXT NOT NULL,
       position INT NOT NULL CHECK (position >= 0),
       repository TEXT NOT NULL,
       base_branch TEXT NOT NULL DEFAULT '',
       source_branch TEXT NOT NULL DEFAULT '',
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       PRIMARY KEY (organization_id, changeset_id, repository),
       UNIQUE (organization_id, changeset_id, position),
       FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
   );
   ```
2. **扩展 `delivery_changesets`**：
   - 新增 `description TEXT NOT NULL DEFAULT ''` 与 `draft BOOLEAN NOT NULL DEFAULT false`（使普通/跨仓 Changeset 也能持久化描述与草稿状态，不再仅限于 PR 路径）。
   - 保留 `repository` 列作为兼容字段（单仓历史数据或主仓库标识；多仓时可存首个仓库或空字符串，列表筛选 `repository=<slug>` 改为同时匹配 `delivery_changeset_targets.repository`）。
3. **扩展多仓 Revision 快照表 `delivery_changeset_revision_targets`**：
   ```sql
   CREATE TABLE IF NOT EXISTS delivery_changeset_revision_targets (
       organization_id TEXT NOT NULL,
       changeset_id TEXT NOT NULL,
       revision_id TEXT NOT NULL,
       repository TEXT NOT NULL,
       ref TEXT NOT NULL,
       commit_sha TEXT NOT NULL DEFAULT '',
       parent_sha TEXT NOT NULL DEFAULT '',
       base_sha TEXT NOT NULL DEFAULT '',
       PRIMARY KEY (organization_id, changeset_id, revision_id, repository),
       FOREIGN KEY (organization_id, changeset_id, revision_id)
           REFERENCES delivery_changeset_revisions (organization_id, changeset_id, id) ON DELETE CASCADE
   );
   ```

### 2.2 领域不变量（严格遵循 `AGENTS.md`）

1. **联合 Revision 快照**：跨仓库 Changeset 的每一次 `Revision` 绑定当前所有目标仓库的 `{ repository, ref, commit_sha, base_sha }` 快照。
2. **自动失效规则**：任意一个参与仓库新增或刷新提交、或增删参与仓库时，必须生成新的 `Revision`，并立即使旧 `Revision` 上的 `Evidence` 与 `Review` 失效。
3. **跨仓门禁与合并**：
   - `Approval` 要求当前联合 `Revision` 已拥有通过的 `Evidence`；
   - `Merge` 要求当前联合 `Revision` 拥有通过的 `Evidence` + 已批准的 `Review`，且所有参与仓库在合并预检中均无冲突（`PreviewMerge` 全部通过后执行各仓快进/合并，并在审计日志记录每个仓库的 `merge_commit_sha`）。

---

## 3. HTTP REST API 契约（`/api/v1/organizations/{org}`）

保持现有单仓接口与 PR 接口 100% 向后兼容：

| 接口 | 变更说明 |
| --- | --- |
| `POST /changesets` | 支持可选 `targets: [{ repository, base_branch, source_branch, expected_head_sha? }]`、`description`、`draft`。当传入 `targets`（1..N 个不重复仓库）时创建跨仓库 Changeset（不走单仓 PR 分支）；原有 `repository` + `source_branch` 或 PR 参数保持兼容。 |
| `GET /changesets` | 返回的每个 `StoredChangeset.changeset` 附带 `targets[]`、`description`、`draft`；按 `repository=<slug>` 过滤时，命中任意 `target.repository` 即返回。 |
| `GET /changesets/{id}/comparison` | 支持返回 `targets[]`，每项包含 `{ repository, base_branch, source_branch, base_sha, head_sha, patch, commits[], commits_truncated }`，用于多仓聚合 Diff 展示。 |
| `POST /changesets/{id}/revisions` | 支持传入 `targets: [{ repository, ref }]`（或单仓 `ref`）刷新一个或多个参与仓库的最新 SHA 并生成新的联合 Revision。 |
| `POST /changesets/{id}/merge` | 对所有 `targets` 执行合并预检（无冲突 + 门禁通过），依次合入各目标仓库的 `base_branch` 并返回各仓合并结果与审计记录。 |

---

## 4. 前端 UI 与交互重构（GitHub PR Compare + 多仓组合台）

### 4.1 Changeset 创建页（`ChangesetCreatePage.tsx`，`/orgs/:org/changesets/new`）— GitHub `Comparing changes` 样式

参考 GitHub 原生 **Comparing changes** 页面的单栏宽屏布局（对齐全站 `1280px` 主容器，移除窄列与竖向数字步骤圆圈 `1/2`）：

1. **顶部标题区（`Subhead`）**：
   - 标题：`Comparing changes` / `对比变更`（或 `New changeset`），副标题：`Choose repositories and branches to compare changes, or start a new changeset.` / `选择仓库与分支以对比变更，或发起一个跨仓库变更集。`
2. **紧凑分支对比栏（Compare Bar，圆角 `--bgColor-muted` 容器）**：
   - 左侧 `git-compare` 图标，支持 `1..N` 个仓库对比行：
   - 每行紧凑横向排列：`[Repository 选择器 ▾]` + `[base: <branch> ▾]` `←` `[compare: <branch> ▾]` + 内联状态指示（`✓ Able to create` 绿标 / `✕ No differences` 或加载中/错误提示）+ 右侧移除按钮；底部提供 `+ Add repository` 按钮添加更多仓库。
   - 390px 窄屏自动换行堆叠，无横向溢出。
3. **浅蓝引导横幅（Callout Banner）与创建表单**：
   - 对比准备就绪后，展示浅蓝语义横幅（`--af-color-info-subtle` 背景 + 边框）：左侧简明说明（如汇总当前参与仓库数与待创建提示），右侧为绿色主按钮 `New changeset`（点击展开/聚焦创建表单，或在对比有变更时直接展开表单）。
   - 创建表单采用 `BorderBox` / 卡片包裹：`Title *`（支持从最新提交自动预填）、`Description`（`MarkdownEditor`）。底部仅显示右对齐的绿色 `SplitButton`，支持 `New changeset` 与 `Create as draft`，提交成功后进入新 Changeset 详情页。
4. **下方 `Commits` / `Files changed` 双 Tab 实时预览区**：
   - 顶部为标准 Tab 栏（`UnderlineNav` 风格）：`Commits <CounterLabel>` | `Files changed <CounterLabel>`，右侧显示参与仓库数汇总（如 `2 repositories`）。
   - **`Commits` Tab**：按仓库分组或时间线样式展示对比提交列表（标题、作者、时间、右侧复制 SHA 按钮 + 等宽短 SHA 徽标）。
   - **`Files changed` Tab**：直接按仓库分组渲染 `RepositoryDiffViewer`，让用户在创建前直观浏览全部变更文件的 Diff。

### 4.2 列表页（`ChangesetsPage.tsx` & `ChangesetTable.tsx`）

- `REPOSITORY` 列：当 Changeset 包含多个参与仓库时，展示主仓库名 + 计数徽标（如 `backend/api +2 repos`，悬浮 `title` 列出全部仓库 slug）及各仓目标分支概览；单仓时保持原有简洁展示。
- `REVISION` 列与门禁：展示当前联合 Revision 序号与 SHA 摘要，便于区分多仓快照迭代。

### 4.3 详情页（`ChangesetDetailPage.tsx`）

- **Overview**：新增「参与仓库矩阵（Target Repositories）」卡片，列出每个仓库的 `base ← source`、当前 Revision SHA 与合并状态；门禁检查清单内嵌快捷操作。
- **Files**：按仓库分组折叠渲染 `RepositoryDiffViewer`，支持一键展开/收起单个仓库的变更。
- **Merge**：展示所有参与仓库的合并预检结果，一键执行协同合并或展示具体冲突仓库。

---

## 5. 分阶段实施计划（Vertical Slices）

| 阶段 | 范围 | 核心交付物与验收 |
| --- | --- | --- |
| **Phase 1：后端领域模型与 API** | `backend/api` | 新增 `067_cross_repo_changeset_targets.sql`；扩展 `delivery.Changeset` 支持 `Targets`、`Description`、`Draft` 及多仓 `RevisionTargetSnapshot`；实现 `POST/GET /changesets`、`GET /comparison`、`POST /revisions`、`POST /merge` 的多仓逻辑与真实 PostgreSQL 集成测试（`go test ./...`）。 |
| **Phase 2：前端列表与多仓创建台** | `apps/web` | 扩展 `identity.ts` 类型与 `changesetAPI`；重构 `ChangesetCreatePage` 支持 `+ Add repository` 多仓对比与分仓 Diff 预览；更新 `ChangesetsPage` 多仓列表展示与单测/E2E。 |
| **Phase 3：详情页多仓视图与协同合并** | `apps/web` | 升级 `ChangesetDetailPage` 的 Overview 仓库矩阵、Files 按仓分组 Diff、Revisions 多仓快照对比与 Merge 协同预检；补齐全链路 Playwright E2E 与双主题截图验收。 |

---

## 6. 共享组件规范升级与业务组件化拼接（GitHub Primer 对齐）

1. **使用共享组件拼接业务系统（消除业务 CSS 重复造轮子）**：
   - `ChangesetCreatePage` 中的分支对比容器直接复用 `BorderBox`，引导提示横幅复用共享 `Alert`（或 `BorderBox`），预览导航直接使用共享 `UnderlineNav` / `Tabs` 的 Primer 样式，移除 `ChangesetCreatePage.css` 中手写的 `.changeset-callout`、`.changeset-preview__nav [role="tab"]` 与 `.is-ready`/`.is-warning` 等局部模拟样式。
   - 仅保留最小化的页面布局网格（`grid` / `gap`），所有边框、圆角、阴影、字号、交互态均来自 `shared/ui`。
2. **状态规范（对齐 GitHub Primer `StateLabel` / `Label` / 语义 Token）**：
   - 业务页面禁止手写状态颜色类名；统一通过 `shared/ui` 的 `StateLabel`、`Label` 或标准化状态组件渲染，使用 `--fgColor-success`、`--fgColor-danger`、`--fgColor-attention`、`--fgColor-muted` 等语义 Token 与标准圆角药丸/徽标样式。
3. **删除按钮规范（对齐 `components.md §5` 与 GitHub Primer）**：
   - 修复 `components.css` 中 `.af-button--ghost` 默认使用蓝色 `--af-color-primary` 的问题（改为 `--fgColor-muted` / `--fgColor-default` + Hover 浅灰底 `--control-bg-hover`）。
   - 修复 `.af-button--danger`（及新增或规范 `IconButton` 危险态）：静默态为 `--button-default-bg`（或透明底）配红色文字/图标 `--button-danger-fg`（`--fgColor-danger`），**Hover 时转为实心红底白字**（`--button-danger-bg-hover` + `--fgColor-onEmphasis`）。
   - 业务中的删除按钮（如 `ChangesetCreateTarget` 的移除仓库按钮）使用标准 `Button variant="danger"`（或 `IconButton` 危险变体），不再显示蓝色垃圾桶。
4. **Toast（`NotificationProvider`）对齐 GitHub Primer Toast 规范**：
   - 将 `.af-notification` 样式从 `styles/index.css`（遗留 `10px` 字号与 `#0008` 硬编码阴影）迁移并重构到 `shared/ui/components/components.css`。
   - 遵循 GitHub Primer Toast 视觉结构：`6px` 圆角、`14px` 正文 / `600` 标题、`--overlay-bgColor` + `1px solid --borderColor-default` + `--shadow-floating-medium`；左侧全高实心语义色图标区（`--bgColor-accent-emphasis` / `--bgColor-success-emphasis` / `--bgColor-attention-emphasis` / `--bgColor-danger-emphasis` 配白字图标）；右侧标准 `shared/ui` 关闭按钮与 `:focus-visible` 焦点环；层级使用 `--af-z-toast`（`70`）。
