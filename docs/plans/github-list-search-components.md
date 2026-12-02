# GitHub 风格列表搜索与标准筛选组件设计方案

## 1. 目标与原则

对照 GitHub Pull Requests / Issues 列表搜索交互（顶部 Qualifier 搜索栏 + `BorderBox` 面板头部的状态计数标签 + 右侧可搜索下拉筛选菜单 + 紧凑元数据行），在 `apps/web/src/shared/ui` 中沉淀标准、可复用的列表搜索与筛选组件，并统一集成到 `PullRequestListPage`、`ChangesetsPage` 与 `RepositoryIssues`，禁止在业务页面重复实现筛选弹窗与 Qualifier 解析逻辑。

---

## 2. `apps/web/src/shared/ui` 标准组件规划

所有新组件与工具函数均从 `apps/web/src/shared/ui/index.ts` 导出，复用现有 `Popover`、`SearchInput`、`BorderBox`、`CounterLabel`、`Button` 与设计 Token。

### 2.1 纯函数 Qualifier 引擎（`searchQualifiers.ts`）

- `parseSearchQuery(raw: string, allowedKeys?: readonly string[]): { text: string; qualifiers: Record<string, string[]> }`
  - 解析 `key:value`（支持 `key:"value with space"`），返回自由文本与规范化键值映射。
- `setSearchQualifier(raw: string, key: string, value: string | null): string`
  - 替换或移除指定 `key` 的 qualifier，保留其余文本与其他 qualifier 的顺序与可读性。
- `toggleSearchQualifier(raw: string, key: string, value: string): string`
  - 已存在相同 `key:value` 时移除，否则设置。

### 2.2 `FilterMenu`（可搜索筛选下拉菜单）

- **定位**：对应参考图中的 `Author ▾`、`Label ▾`、`Projects ▾`、`Milestones ▾`、`Reviews ▾`、`Assignee ▾`、`Newest ▾`。
- **Props**：
  - `label: string`（默认按钮文案，如 `"Author"`）
  - `title?: string`（弹出面板标题，如 `"Filter by author"`）
  - `options: readonly FilterMenuOption[]`（`value`, `label`, `description?`, `color?`, `count?`）
  - `value: string | readonly string[]`
  - `multiple?: boolean`
  - `searchable?: boolean`（默认 `options.length > 6` 或显式开启时展示内部 `SearchInput`）
  - `searchPlaceholder?: string`
  - `emptyText?: string`
  - `clearLabel?: string`
  - `align?: "start" | "end"`
  - `disabled?: boolean`
  - `onChange: (next: string | string[]) => void`
- **交互与无障碍**：
  - 触发器为紧凑幽灵按钮（32px 高，14px 文本，带 `ChevronDown`；有选中项时显示选中标签或高亮态）。
  - 打开 `Popover` 后，若 `searchable` 为真则自动聚焦内部 `SearchInput`，否则聚焦第一个选项或当前选中项。
  - 支持 `ArrowUp` / `ArrowDown` / `Home` / `End` 移动高亮，`Enter` / `Space` 选中并（单选时）关闭，`Escape` 关闭并将焦点恢复至触发按钮。
  - 选中项左侧展示 `Check` 图标；可选展示色点（Label）或计数（`CounterLabel`）。

### 2.3 `ListFilterHeader`（GitHub 列表面板工具栏）

- **定位**：置于 `BorderBox` 顶部的 `BorderBoxHeader` 内，统一承载状态计数标签与右侧筛选菜单。
- **Props**：
  - `states: readonly ListFilterStateTab[]`（`key`, `label`, `count?`, `icon?`, `active`, `onClick`）
  - `filters?: ReactNode`（放置一组 `FilterMenu`）
  - `sort?: ReactNode`（放置排序 `FilterMenu`）
  - `leading?: ReactNode`（可选全选复选框）
  - `trailing?: ReactNode`（可选视图切换控件）
- **布局**：
  - 桌面端左右分布，状态按钮内置 `CounterLabel`（如 `Open 4`、`Closed 189`），激活态加粗与底色强调。
  - `<= 720px` 及 `320px` 窄屏自动换行，筛选菜单支持横向安全包裹，无横向页面滚动。

### 2.4 `QualifierSearchBar`（GitHub 风格搜索与快捷筛选栏）

- **定位**：组合可选左侧 `Filters ▾` 快捷预设菜单 + `SearchInput`（启用 `qualifiers` 高亮与防抖/回车提交 + IME 保护）+ 右侧主操作插槽（如 `New pull request`）。
- **Props**：
  - `value: string`
  - `onChange: (value: string) => void`
  - `onSearch: (value: string) => void`
  - `placeholder?: string`
  - `ariaLabel?: string`
  - `allowedQualifiers?: readonly string[]`
  - `presets?: readonly { label: string; query: string; active?: boolean }[]`（用于左侧 `Filters ▾` 快捷菜单）
  - `filtersLabel?: string`
  - `trailingAction?: ReactNode`

---

## 3. 业务页面集成与后端最小增量

### 3.1 后端最小增量（`backend/api`）
- 在 `delivery.ListFilter` 与 `postgres/changesets.go` 中支持 `Author`（匹配 `created_by`）与 `Sort`（`updated-desc`、`created-desc`、`created-asc`），保持 SQL 下推过滤与分页，严禁使用 JSON 存储主业务数据。
- 在 `changesetAPI.list` / `ListChangesets` 响应中按需补充或保留 `open_count` / `closed_count`（当请求包含 `repository` 时通过 SQL 聚合返回，供 `Open N` / `Closed M` 计数胶囊展示）。

### 3.2 前端业务集成
1. **`PullRequestListPage.tsx`**：
   - 使用 `QualifierSearchBar`（支持 `is:open`、`is:closed`、`author:`、`review:`、`sort:` 与工具栏双向同步）+ `New pull request`。
   - 列表容器使用 `BorderBox` + `ListFilterHeader`（左侧 `Open {count}` / `Closed {count}`，右侧 `Author`、`Reviews`、`Sort` 三个 `FilterMenu`）。
   - 列表行对齐参考图：状态图标、标题与草稿徽章、元信息行（`#shortID · author · source → base · evaluation/checks 摘要`）、右侧评论数徽章。
2. **`ChangesetsPage.tsx`**：
   - 复用 `QualifierSearchBar`（支持 `kind:`、`status:`、`repo:`、`reviewer:`、`author:` 双向同步）与 `ListFilterHeader` + `FilterMenu`（`Type`、`Status`、`Repository`、`Reviewer`、`Sort`）。
3. **`RepositoryIssues.tsx`**：
   - 将原生的 `Select` 筛选组替换为 `ListFilterHeader` + `FilterMenu`（`Author`、`Label`、`Milestone`、`Assignee`、`Sort`），与 `SearchInput` qualifier 双向同步。
4. **`ui-showcase/index.tsx`**：
   - 新增 `FilterMenu`、`ListFilterHeader` 与 `QualifierSearchBar` 的交互展示。

---

## 4. 验证与交付标准

- **单元测试**：覆盖 `searchQualifiers.ts`、`FilterMenu`（搜索、键盘导航、焦点恢复）、`ListFilterHeader`、`QualifierSearchBar` 及业务页筛选同步测试。
- **构建与端到端**：
  - `cd backend/api && go test ./... && go build ./cmd/server`（连接隔离测试库）。
  - `cd apps/web && npm test && npm run build` 与 Playwright E2E（含 `pull-requests`、`changesets`、`issues` 与 `320px` 窄屏）。
- **截图与中文报告**：采集关键页面真实 Chromium 截图至 `docs/testing/screenshots/github-list-search/`，并输出验收报告 `docs/testing/github-list-search-report.md`。


---

## 5. 第二阶段补充：GitHub 分页组件与自适应/密度对齐

### 5.1 标准 `Pagination` 组件（`apps/web/src/shared/ui`）

- **导出**：`Pagination`、`PaginationProps`（从 `apps/web/src/shared/ui/index.ts` 导出）。
- **Props**：
  - `page: number`（1-based）
  - `pageSize: number`
  - `total: number`
  - `onPageChange: (page: number) => void`
  - `previousLabel?: string`、`nextLabel?: string`、`ariaLabel?: string`
  - `hideOnSinglePage?: boolean`（默认 `true`；`DataTable` 内嵌时可按需传 `false`）
- **视觉与交互规范**：
  - 居中对齐的 `<nav aria-label=...>`，标准 `32px` 高度、`14px` 字号、`6px` 圆角（`var(--radius-md)`）。
  - `< Previous` 与 `Next >` 带 `ChevronLeft` / `ChevronRight` 图标；可用时使用强调链接色（`var(--fgColor-accent)`），不可用时使用静默色（`var(--fgColor-muted)`）并设置 `disabled`。
  - 当前页使用实心强调方块（`var(--bgColor-accent-emphasis)` / `var(--fgColor-onEmphasis)`，`aria-current="page"`）；多页时自动生成带 `…` 省略号的紧凑页码窗口；320px 窄屏下自动换行或收窄窗口，无横向溢出。
- **业务集成**：
  - 替换 `DataTable` 内部的旧 `.af-pagination`（`9px` 旧样式）为标准 `Pagination`；
  - `PullRequestListPage`、`ChangesetsPage` 与 `RepositoryIssues` 统一接入 `Pagination`，翻页同步更新 URL `offset`。

### 5.2 自适应与 `Default / Compact` 密度切换

- **`Popover` / `FilterMenu` 防裁切自适应**：
  - 修复 `.af-box` / `.changesets-list` / `.af-table-wrap` 对 `FilterMenu` 弹出层的裁切问题，并确保右侧边缘的 `FilterMenu`（如 `Reviewer`、`Sort`）在靠近容器或视口右边界时自动右对齐/贴边不溢出（桌面与 320px 窄屏均完整可见）。
- **`DisplayDensityToggle`（列表密度切换）**：
  - 在 `shared/ui` 提供标准双态图标切换控件（`Default display density` / `Compact display density`，带无障碍名称与提示），接入 `ListFilterHeader` 的 `trailing` 插槽。
  - `PullRequestListPage`、`ChangesetsPage` 与 `RepositoryIssues` 支持 `default` / `compact` 两种展示密度：
    - `default`：双行卡片行，窄屏自动换行；
    - `compact`：单行紧凑列表行（对齐参考图），桌面端单行对齐各元信息列，窄屏（`<= 720px` / `320px`）自适应隐藏次要占位列或安全换行，保证零横向页面滚动。
