# Changesets 列表页 UI 与创建流程整改方案

> **状态**：已实现并完成[验收](../testing/changeset-remediation-report.md)  
> **创建日期**：2026-12-07  
> **关联规范**：[组件规范](../development/design-system/components.md)、[布局与切换逻辑规范](../development/design-system/layout.md)、[开发协作规范](../development/agent-collaboration.md)

## 1. 问题概述

对照当前线上截图与设计规范，`/orgs/:org/changesets` 页面存在两类核心问题：

1. **列表页排版、文案与语义问题**：
   - `VERSION` 表头被断词折行（`VERSI / ON`），`REVISION` 列 12 位 SHA 被拆行（`48bbefa8c / 453`）且未使用等宽字体。
   - `REPOSITORY` 列在 `source_branch` 为空时直接暴露冗长的内部 Git Ref（`refs/agentforge/changesets/<uuid>/<sha>`），严重挤压右侧列宽。
   - 每行下方完整展示 32 位 hex ID，视觉噪音较高。
   - 文案暴露底层实现细节（`persisted changesets`、`PostgreSQL state`、`Server validated`），且底部 `Data from organization API` 错误地使用了 `alert` 警告三角图标。
2. **`create` 流程不符合设计规范**：
   - 违反 [components.md §2.2](../development/design-system/components.md#L18-L22) `FilterBar` 规范：列表页顶部永久平铺了内联创建表单卡片，未使用 `QualifierSearchBar` 的 `trailingAction` 放置唯一绿色主按钮 `New changeset`。
   - 按钮文案为 `+ New` 而非规范要求的 `New changeset`，表单 4 列硬塞同行且带有 `Server validated` 原型调试标签。
   - `Initial branch (optional)` 在分支列表加载中时静默禁用，缺乏加载/空状态反馈；提交按钮未对空标题做显式校验。
   - 创建成功后停留在列表页，未按产品主流程自动跳转至新建 Changeset 详情页（`/orgs/:org/changesets/:id`）。

---

## 2. UI 与交互设计规范

### 2.1 Changesets 列表页（`ChangesetsPage.tsx` & `ChangesetTable.tsx`）

- **页面头部**：
  - 保留简洁的 `changesets-summary` 头部（或 `Subhead`），移除 `PostgreSQL state`、`persisted` 等底层实现术语。
  - `en-US`：`{{count}} changeset` / `{{count}} changesets`；副标题：`Organization-scoped delivery changesets`
  - `zh-CN`：`{{count}} 个变更集`；副标题：`组织范围内的交付变更集`
- **`FilterBar` 与主操作按钮**：
  - 使用 `QualifierSearchBar` 的 `trailingAction` 放置唯一主按钮（组织可写、角色不是 viewer 且有已注册仓库时渲染）：
    - 使用 `<Link className="af-button af-button--primary af-button--middle" to={changesetNewPath(handle)}>`（与 `PullRequestListPage`、`RepositoryIssues` 保持一致）。
    - 图标：`<Octicon name="plus" size={16} />`，文案：`New changeset` / `新建变更集`。
  - 移除列表页顶部原有的 `.changeset-create` 内联表单卡片。
- **表格排版与列约束（`ChangesetTable.tsx` & `styles/index.css`）**：
  - `.changesets-list .changesets-table th`：强制 `white-space: nowrap;`，禁止表头断词折行。
  - `STATUS`、`REVISION`、`UPDATED`、`VERSION` 列：设置 `white-space: nowrap;` 与合理列宽；`REVISION` 列使用 `.mono` 等宽字体。
  - `CHANGESET` 列：展示标题链接，下方 `id` 截断为前 8 位（`row.id.slice(0, 8)`，保留 `title={row.id}` 便于悬浮查看完整 ID）与类型标签。
  - `REPOSITORY` 列：当 `source_branch` 不存在且最后一个 revision 的 `ref` 为内部路径 `refs/agentforge/changesets/...` 时，不再直接展示完整内部 ref 路径（仅展示分支名，若无独立分支名则展示 `— → <base>` 或简短标识）。
- **列表底部提示**：
  - 移除 `<Octicon name="alert" />` 警告图标，改为 `<Octicon name="info" size={12} />` 或纯文本说明。

### 2.2 独立创建页（`ChangesetCreatePage.tsx` & 路由 `/orgs/:org/changesets/new`）— 参考 `RepositoryCreatePage` 设计重构

- **路由与导航**：
  - 在 `shared/routing/paths.ts` 新增 `changesetNewPath(handle)` -> `/orgs/${handle}/changesets/new`。
  - 在 `app/routes.tsx` 与 `app/RouteElements.tsx` 注册 `orgs/:org/changesets/new`，与 `RepositoryCreateRoute`、`IssueCreateRoute` 保持一致；同步更新路由测试（`routes.test.ts`）与 `app/navigation-labels.ts`。
- **整体骨架（对齐 `RepositoryCreatePage` 分步引导布局）**：
  - 居中内容容器（`max-width: 752px`，桌面端左留 `48px` step gutter；窄屏 `<= 760px` 收窄 gutter 并堆叠字段）。
  - 顶部 `h1`（`20px / 600`：`New changeset` / `新建变更集`）与副标题 `.intro`（`Start a delivery changeset for a registered repository` / `为已注册仓库发起一个交付变更集`），无 `Server validated` 等调试标签。
  - 主表单采用 `<fieldset disabled={submitting}>` 包裹，左侧带 `2px` 垂直连接轨（`::before`）与圆形数字步骤徽标（`1`、`2`）。
- **分步字段设计**：
  - **Step 1 — 基本信息（General）**：
    1. **Repository（目标仓库，必选）**：使用带搜索与图标/默认分支描述的富选择器（可将 `RepositoryCreatePicker` 抽离/复用到 `shared/ui` 或直接复用其通用设计），展示 `repo` 图标、仓库 `slug` 与默认分支说明（如 `Default branch: main`）。
    2. **Title（变更标题，必选）**：受控 `Input`（`maxLength={200}`，必填星号指示器），支持输入/提交时空白字符校验并内联展示 `<Octicon name="exclamation" />` 错误提示。
  - **Step 2 — 初始配置（Configuration）**：
    - 采用与 `RepositoryCreatePage` 一致的分组选项卡片（边框圆角容器 + 左侧标题/说明、右侧控件）：
    - **Initial branch（初始分支，可选）**：
      - 左侧展示标题与说明（可选基于已有分支创建首个 Revision，或留空稍后在详情页绑定）。
      - 右侧放置分支选择器（支持搜索、带 `git-branch` 图标），完整覆盖：仓库分支加载中提示、分支加载失败状态提示（`role="status"`）、无分支可选提示、以及 `No initial branch` 默认项。
- **底部操作区（`actions`）**：
  - 右对齐布局：仅显示绿色 `SplitButton`（`New changeset` / `Create as draft`）。主按钮按所选模式提交，表单无效或提交中禁用。
- **状态、权限与提交流转**：
  - `organization.role === "viewer"` / 组织暂停或待删除 / 无仓库时，展示清晰的权限或空仓库引导提示及返回链接。
  - 创建失败时在操作区上方展示 `role="alert"` 错误提示并保留用户已填输入。
  - 调用 `changesetAPI.create(organization.id, repository, title.trim(), branch || undefined, { description: description.trim() || undefined, draft })`（**不传 `base_branch`**，保持 Changeset 领域身份）成功后，触发 `onNotify(...)` 并直接 `navigate(changesetPath(handle, created.changeset.id))` 跳转到新 Changeset 详情页。

### 2.3 GitHub PR 式创建体验升级（Compare + Preview + Context）

- **URL 上下文预填**：支持 `?repository=<slug>&branch=<name>` 查询参数预选仓库与初始分支，方便从仓库页或分支页直达。
- **实时分支对比与 Diff 预览**：
  - 当选定 `Initial branch` 且与仓库默认分支不同时，调用 `repositoryPreviewAPI.compareBranches(organization.id, repository, defaultBranch, branch)` 实时对比差异。
  - 展示对比状态横幅（加载中 / 可创建含提交与文件统计 / 无差异提示 / 对比失败降级提示），并在有 `patch` 时复用 `RepositoryDiffViewer` 展示文件变更 Diff 预览。
  - 当对比返回提交记录且用户尚未手动编辑 `Title` 时，自动预填最新一条 Commit 的标题。
  - 未选择分支时展示清晰提示：将创建草稿 Changeset，创建后可在详情页添加 Revision 或在 WebIDE 中编辑。
- **完善交付上下文与提交模式**：
  - Step 1 新增可选多行 `Description`（复用 `shared/ui` 的 `TextArea`），用于填写变更背景与验收说明。
  - 底部操作区支持 `New changeset` 与 `Create as draft`（草稿模式）提交选择（参考 `PullRequestComparePage` 的菜单按钮模式或清晰切换控件）。

---

## 3. 涉及文件范围

- 路由与导航：`apps/web/src/shared/routing/paths.ts`、`apps/web/src/shared/routing/index.ts`、`apps/web/src/app/routes.tsx`、`apps/web/src/app/RouteElements.tsx`、`apps/web/src/app/routes.test.ts`
- 页面与组件：`apps/web/src/pages/changesets/ChangesetsPage.tsx`、`apps/web/src/pages/changesets/ChangesetCreatePage.tsx`（新建）、`apps/web/src/pages/changesets/ui/ChangesetTable.tsx`
- 样式与国际化：`apps/web/src/styles/index.css`、`apps/web/src/locales/en-US/changesets.json`、`apps/web/src/locales/zh-CN/changesets.json`
- 测试与截图：`apps/web/src/pages/changesets/ChangesetsPage.test.tsx`、`apps/web/src/pages/changesets/ui/ChangesetTable.test.tsx`、`apps/web/e2e/changesets.pw.ts`

---

## 4. 验收标准

1. `cd apps/web && npm test` 全部通过。
2. `cd apps/web && npm run build` 编译通过（无 TypeScript 错误）。
3. `cd apps/web && npx playwright test e2e/changesets.pw.ts` 全部通过（覆盖列表排版、FilterBar 主按钮跳转、独立创建页表单交互与创建后跳转详情页）。
4. 采集 Light / Dark 主题与窄屏（`390px`）下的列表页及创建页真实截图，确认无 `VERSION` / `REVISION` 折行、无长内部 ref 挤压、无横向溢出。
