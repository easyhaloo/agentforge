# GitHub Commit 历史与 Commit 详情页 UI 对齐设计方案

## 1. 背景与目标

对照 GitHub 线上 Commit 列表页与 Commit 详情页参考截图（含分支/标签切换、作者 ProfileHovercard、Commit 元信息卡片、PR/Parent Hovercard、左右分栏 Diff 文件树、Diff 工具栏、文件 Diff 卡片头部操作与 `...` 菜单、Hunk 展开与代码高亮），将 AgentForge 的 Commit 列表（`?view=commits`）与 Commit 详情页（`?change=<sha>`）对齐到完整的 GitHub Primer 视觉与交互标准。

遵循“复用组件优先”原则，先在 `apps/web/src/shared/ui` 沉淀/扩展可复用基础组件，再集成至 `CommitHistory`、`CommitDetails`（`RepositoryBrowserPage`）与 `RepositoryDiffViewer`（同时保持与 Pull Request Files 页的兼容性）。

---

## 2. 可复用组件规划（`apps/web/src/shared/ui`）

### 2.1 `DiffFileTree`（新增至 `shared/ui/components/DiffFileTree.tsx` 并导出）
- **职责**：渲染带目录折叠、文件状态图标（added / modified / deleted / renamed）、单文件增删行数统计的树形导航，供 Commit 详情页与 PR Files 页共用。
- **Props**：
  - `files: DiffFileTreeItem[]`（`path`, `status`, `additions`, `deletions`, `id?`）
  - `selectedPath?: string`
  - `onSelect: (path: string) => void`
  - `ariaLabel?: string`
  - `statusLabels?: Record<DiffFileStatus, string>`
- **无障碍与交互**：`<nav aria-label=...>` 包裹目录 `<details open>` 与文件链接 `<a aria-current="location">`，支持键盘导航与点击滚动定位。

### 2.2 `Hovercard` / `Popover`（复用现有 `Popover` `triggerMode="hover"`）
- **复用**：直接复用 `Popover`（`triggerMode="hover"`）+ `ProfileCard`，严禁重复实现悬浮卡片定位/Escape/焦点管理逻辑。
- **扩展 `ProfileCard`（按需）**：支持可选 `action?: { label: string; onClick?: () => void; pressed?: boolean }`（如截图中的 `Follow` 按钮样式，仅在传入时渲染，保持向后兼容）。
- **新增 `CommitSummaryCard` / `ChangesetHovercard`（或 `CommitMetaHovercard`）**：用于在 Commit 详情页悬停 Parent SHA 或关联 PR/Changeset `(#176)` 时，通过 `Popover triggerMode="hover"` 展示摘要卡片（标题、状态标签 `Merged`/`Open`、DiffStat、分支芯片、作者与时间）。无完整后端详情数据时，基于已有字段（如 SHA/标题/issue 号）优雅降级展示，不阻断交互。

### 2.3 `CommitAuthorByline`（新增或抽离至 `shared/ui/components/CommitAuthorByline.tsx`）
- **职责**：统一渲染 Commit 作者与 Co-authors 的叠加头像组（overlapping `AccountAvatar`）+ `Intl.ListFormat` 格式化作者名列表 + `Popover triggerMode="hover"` 触发 `ProfileCard` + 提交时间（`committed <relativeTime>`）。
- **复用**：`CommitHistory`（`CommitCard`）与 `CommitDetails` 均使用统一的头像+Hovercard 逻辑，避免两处重复拼接 `ProfileMetaItem[]`。

### 2.4 `Octicon` 扩展（`shared/ui/components/Octicon.tsx`）
- 按需补充 GitHub Commit/Diff 所需 Octicons（遵循 MIT 许可并保持 `16x16` / `12x12` 规范）：
  - `unfold`（展开行）
  - `eye`（View file）
  - `ellipsis`（`...` 更多操作）
  - `sidebar-collapse` / `sidebar-expand`
  - `gear`（Diff 设置）
  - `filter`（筛选器）

---

## 3. 页面结构与交互规范

### 3.1 Commit 列表页（`?view=commits`，`CommitHistory.tsx`）
1. **页面标题**：`h2` 对齐 GitHub 显示为 `Commits`（`zh-CN`: `提交`）；隐藏列表页顶部多余的 `Watch` / `Code` 操作栏，保持与 GitHub Commits 页一致的清爽顶栏。
2. **工具栏**：
   - 左侧：`RepositoryRefPicker`（`main` 分支/标签切换 Popover，含 `Find a branch...` 搜索、`Branches`/`Tags` 标签页、`default` 徽章、`View all branches` 页脚）。
   - 右侧：`UserPicker`（`All users` / `全部用户`）、`CalendarPicker`（`All time` / `全部时间`），以及可选 Permalink 复制按钮。
3. **Commit 卡片列表**：继续复用 `CommitCard`，确保 PR/Changeset 引用、展开详情 `...`、Checks 状态、Verified 徽章、短 SHA、复制 SHA、`<>` 浏览代码按钮样式与 GitHub 截图对齐。

### 3.2 Commit 详情页（`?change=<sha>`，`CommitDetails`）
1. **顶部标题栏**：
   - 左侧：`Commit <shortSha>`（`<shortSha>` 使用等宽胶囊/代码样式）。
   - 右侧：`Browse files` 次要按钮（带 `<>` `code` 图标）+ Permalink 复制图标按钮。
2. **作者行**：
   - 叠加头像组 + `<Author1> and <Author2> committed <relativeTime>`（支持 `author` 与 `co_authors`，每个作者支持点击/悬停打开 `ProfileCard` Hovercard）。
3. **Commit 信息与元数据聚合卡片（`BorderBox` 三段式）**：
   - **上段（Message）**：等宽字体显示 `commit.subject` 与完整 `commit.body`（保留换行、`Co-Authored-By:` 列表等）。
   - **中段（Metadata）**：
     - 左侧：`git-branch` 图标 + `BranchChip`（如 `main`）+ 关联 Issue/PR 编号列表（如 `(#176)`，悬停弹出 `Popover` Hovercard）。
     - 右侧：`1 parent <parentSha>`（可点击跳转，悬停显示 Parent Hovercard）+ `commit <shortSha>` + 复制 SHA 按钮。
   - **下段（Summary）**：
     - 左侧：加粗显示 `N files changed`（`zh-CN`: `N 个文件已更改`）。
     - 右侧：`DiffStat`（`+N -M` + 5 格颜色方块）。
4. **左右分栏 Diff 浏览器（`RepositoryDiffViewer` + `DiffFileTree`）**：
   - **左侧文件树栏**（桌面端默认展开，宽度约 `260px–280px`，支持折叠；`< 760px` 窄屏默认折叠并通过按钮切换）：
     - 顶部：`SearchInput`（`Filter files...`）+ 状态筛选按钮（`All` / `Added` / `Modified` / `Deleted` / `Renamed`）。
     - 下方：`DiffFileTree` 展示目录与变更文件，点击平滑滚动到对应文件卡片并聚焦。
   - **右侧 Diff 主区**：
     - **Diff 工具栏**：左侧栏折叠/展开切换按钮、`SearchInput`（`Search within code`，实时过滤/高亮匹配代码行并显示匹配数）、设置 `ActionMenu`/`Popover`（切换 `Unified` / `Split` 视图、`Wrap lines` 等）。
     - **文件 Diff 卡片（每文件一个圆角边框容器）**：
       - **卡片头部**：
         - 折叠/展开 chevron 按钮
         - 文件路径（等宽字体，支持重命名 `old → new`）+ 复制路径按钮
         - 可选文件模式变更标记（如 `100644 → 100755`）
         - 展开全部行按钮（带 `title` / tooltip：`Expand all lines: <path>`）
         - 右侧：`DiffStat`（`+N -M` + 5 格方块）+ `...` `ActionMenu`（含 `View file` 跳转该文件在当前 commit 的源码视图、`Ask about this diff` 复制/跳转 WebIDE 提问）。
       - **Hunk 与代码行**：
         - Hunk 头部行使用 `--af-diff-hunk-bg` / `--af-diff-hunk-text` 浅蓝底色与左侧展开图标列。
         - 双栏行号（旧行号、新行号）+ `+`/`-`/` ` 符号列 + Shiki 语法高亮代码，使用 `--af-diff-add-*` / `--af-diff-del-*` 语义 token，完整支持浅色与深色主题。

---

## 4. 主题、无障碍与响应式要求

1. **主题 Token**：全部颜色、边框、圆角、字号使用 `theme.css` 中的 `--af-*` / `--af-diff-*` token，确保浅色（`light`）与深色（`dark`）主题对比度达标。
2. **键盘与焦点**：
   - 所有 Popover / ActionMenu 支持 `Escape` 关闭且焦点精确返回触发器，不冒泡关闭外层容器。
   - 折叠按钮、文件树链接、Diff 行操作均有清晰的 `aria-label` 与 `aria-expanded` / `aria-current` 状态。
3. **320px 窄屏适配**：
   - Commit 详情头部、元数据栏自动换行不溢出（`scrollWidth <= 320`）。
   - Diff 分栏在 `<= 760px` 下转为单栏，文件树收起为可切换抽屉/面板，Diff 代码区域内部横向滚动（`overflow-x: auto`）不撑破页面宽度。
4. **双语 i18n**：所有新增/修改文案同步写入 `apps/web/src/locales/en-US/repositories.json` 与 `apps/web/src/locales/zh-CN/repositories.json`（及 `common.json` 如有需要），禁止硬编码 UI 字符串。

---

## 5. 验证与交付标准

1. `cd apps/web && npm test` 全量单元测试通过（无跳过）。
2. `cd apps/web && npm run build` TypeScript 检查与生产构建通过。
3. `cd apps/web && npm run test:e2e` Playwright E2E 测试通过（含新增/更新的 Commit 列表与 Commit 详情页测试用例）。
4. 采集关键页面与交互状态（Commit 列表、Commit 详情、文件树、Diff `...` 菜单、Author/PR Hovercard、深色模式、320px 窄屏）的真实浏览器截图并输出中文验收报告。
