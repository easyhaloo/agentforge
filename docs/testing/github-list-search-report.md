# GitHub 风格列表搜索验收报告

第一阶段于 2026 年 11 月 30 日验收。第二阶段于 2026 年 12 月 1 日复验，覆盖仓库 Pull Requests、组织 Changesets 和仓库 Issues 的分页、筛选浮层和显示密度。

## 共享组件

| 导出 | 验收内容 |
| --- | --- |
| `parseSearchQuery`、`setSearchQualifier`、`toggleSearchQualifier` | 分离自由文本和限定词。支持带空格的引号值、转义引号和反斜杠。替换或清除限定词时保留其他词项的顺序。 |
| `FilterMenu` | 复用 `Popover` 和 `SearchInput`，支持单选、多选、清除、搜索为空和禁用状态。用勾标识选中项，可显示色点或计数。方向键、`Home` 和 `End` 移动焦点，`Enter` 或空格选择选项，`Escape` 关闭并把焦点还给触发按钮。 |
| `ListFilterHeader` | 复用 `BorderBoxHeader` 和 `CounterLabel`。左侧可放 Open / Closed 状态及计数，右侧可放筛选和排序，另有前后插槽。工具栏在窄屏换行。 |
| `QualifierSearchBar` | 组合可选的 Filters 预设、限定词高亮输入框与主操作插槽。支持防抖、回车和搜索按钮提交，输入法组合期间暂缓提交。 |
| `Pagination`、`PaginationProps` | 居中排列 32 px 控件，标识当前页，显示页码省略号及禁用状态。窄屏换行。`DataTable` 复用组件，保留服务端总数和原有 `(page, pageSize)` 回调。 |
| `DisplayDensityToggle` | 默认和紧凑两种图标按钮，提供可读名称、提示和 `aria-pressed`。三个列表均通过 `ListFilterHeader.trailing` 接入。 |

上述导出均通过 `shared/ui/index.ts` 提供，UI Showcase 包含可交互示例。列表搜索相关控件使用主题变量，新增文案覆盖 `en-US` 和 `zh-CN`。

## 页面与 API

| 页面 | 验收内容 |
| --- | --- |
| Pull Requests | Open / Closed、Author、Reviews 和 Sort 与搜索框双向同步。行内展示状态图标、标题、编号、作者、源分支 → 目标分支、当前 Revision 的检查摘要和评论数。 |
| Changesets | Type、Status、Repository、Reviewer、Sort 与搜索框双向同步，Filters 提供待我评审预设。兼容旧筛选链接，筛选变更后从第一页请求，刷新后保留筛选。 |
| Issues | Author、Label、Milestone、Assignee、Sort 改用共享菜单。保留侧栏视图，状态切换与标签筛选会更新限定词及请求参数。键盘关闭菜单或完成单选后，焦点回到触发按钮。 |

Changeset 列表接口支持 `author` 和 `sort`。`author` 精确匹配关系表的 `created_by`，`me` 解析成当前用户标识。排序支持 `updated-desc`、`created-desc`、`created-asc`，相同时间用 ID 保证顺序稳定。指定 `repository` 时，SQL 使用 `COUNT(*) FILTER` 在同一筛选范围内返回 `open_count` 和 `closed_count`，切换状态时列表总数随之变化。已合并项计入 Closed。OpenAPI 和前端 API 类型已同步。评审筛选与 PR 检查摘要按当前 Revision 读取。

## 第二阶段验收

三页分页均写入 URL `offset`，回到第一页时移除该参数，翻页保留现有搜索限定词。紧凑模式在桌面端将标题和元信息排成单行。在 720 px 和 320 px 下，两种密度均无页面横向溢出，Changesets 表格也无需横向滚动。Changesets 的 Reviewer 和 Sort 使用浏览器顶层浮层避开列表裁切，靠近视口边缘时自动调整位置。浏览器测试对浮层四角执行命中测试，并检查按 `Escape` 后焦点返回触发控件。

| 检查 | 结果 |
| --- | --- |
| `cd apps/web && npm test` | 66 个测试文件、512 个用例通过。 |
| `cd apps/web && npm run build` | 通过，包含严格 TypeScript 检查和生产构建。 |
| Playwright Chromium 定向回归 | 55 个用例通过。覆盖三页翻页、禁用状态、浏览器历史与刷新、密度切换、720 px 与 320 px 布局、浮层防裁切及 UI Showcase。另有 `shared-ui.pw.ts` 的 2 个 Showcase 回归用例通过，覆盖提交浮层的指针和键盘交互。 |

沙箱限制 Vite 绑定本地端口。Chromium 通过 Playwright 请求拦截加载生产构建并使用 API fixtures。本阶段未改动后端。

## 第一阶段验证记录

| 检查 | 结果 |
| --- | --- |
| `cd apps/web && npm test` | 65 个测试文件、503 个用例通过。新增共享用例覆盖限定词解析、菜单键盘与焦点、多选和空结果、状态计数、预设及 IME。 |
| `cd apps/web && npm run build` | 通过，包含严格 TypeScript 检查和生产构建。 |
| Playwright Chromium 定向回归 | 50 个通过，2 个依赖本地服务栈的用例跳过。6 个新增用例全部通过，覆盖三页限定词与 API 参数同步、键盘焦点、刷新恢复，以及三页 320 × 844 暗色视口。窄屏用例检查页面无横向溢出、菜单边界在视口内、关闭后焦点恢复。另有 320 px 中文暗色用例通过。 |
| Go 列表定向测试 | 14 个顶层用例通过，3 个 PostgreSQL 用例因缺少 `DATABASE_URL` 跳过。通过项包括作者匹配、非法排序、当前 Revision 评审、仓库计数和创建时间排序。 |
| `go build -o /tmp/agentforge-list-server ./cmd/server` | 通过。 |
| `go test ./...` | 未通过。测试环境拒绝 `httptest` 绑定环回端口，Git 测试另有引用解析失败。Docker Compose 无法访问本地 Colima socket，数据库端到端验证仍待具备服务栈的环境。 |

在当前沙箱中，Vite 无法监听本地测试端口。浏览器回归通过 Playwright 请求拦截加载生产构建文件并返回 API 测试数据。交互、布局和截图均由真实 Chromium 执行。实际 PostgreSQL 查询和数据迁移仍需在有测试库的环境中执行相应用例。

在可监听本地端口的环境中，可执行下列命令运行浏览器用例并生成同名截图。

```sh
cd apps/web
GITHUB_LIST_SEARCH_SCREENSHOTS=1 npm run test:e2e -- \
  github-list-search.pw.ts changesets.pw.ts issues.pw.ts repository-pulls.pw.ts
```

## Chromium 截图

截图数据来自 API fixtures。桌面图为 1280 px 宽，窄屏图为 320 px 宽。PNG 保存完整页面，窄屏截图的图片高度可大于 844 px 的测试视口。

### Pull Requests · 桌面浅色

展示状态计数和包含分支、检查状态、评论数的 PR 行。

![Pull Requests 桌面浅色](screenshots/github-list-search/01-pull-requests-light.png)

### Changesets · 桌面仓库筛选

展示仓库限定词、可搜索菜单、已选项勾选和筛选后的列表。

![Changesets 仓库筛选](screenshots/github-list-search/02-changesets-repository-filter.png)

### Issues · 桌面标签筛选

展示带引号的标签限定词与菜单选中项同步后的状态。

![Issues 标签筛选](screenshots/github-list-search/03-issues-label-filter.png)

### 三页 320 px 暗色布局

从左到右分别为 Pull Requests 的 Reviews 菜单、Changesets 的 Repository 菜单和 Issues 的 Label 菜单。三页工具栏均可换行，菜单内搜索框都可获得焦点。

| Pull Requests | Changesets | Issues |
| --- | --- | --- |
| ![Pull Requests 320 px 暗色](screenshots/github-list-search/04-pull-requests-320-dark.png) | ![Changesets 320 px 暗色](screenshots/github-list-search/05-changesets-320-dark.png) | ![Issues 320 px 暗色](screenshots/github-list-search/06-issues-320-dark.png) |


### Changesets · Reviewer 浮层

菜单跨出只有一行的列表容器，搜索框与底部清除操作均完整可见。

![Changesets Reviewer 浮层](screenshots/github-list-search/07-changesets-reviewer-unclipped.png)

### 桌面紧凑模式与分页

Changesets 展示页码省略号。Pull Requests 和 Issues 在末页禁用 Next。

| 页面 | Chromium 截图 |
| --- | --- |
| Pull Requests | ![Pull Requests 紧凑模式和分页](screenshots/github-list-search/08-compact-pull-requests-pagination.png) |
| Changesets | ![Changesets 紧凑模式和分页](screenshots/github-list-search/08-compact-changesets-pagination.png) |
| Issues | ![Issues 紧凑模式和分页](screenshots/github-list-search/08-compact-issues-pagination.png) |

### 320 px 暗色紧凑模式

| Pull Requests | Changesets | Issues |
| --- | --- | --- |
| ![Pull Requests 紧凑模式 320 px](screenshots/github-list-search/09-compact-pull-requests-320-dark.png) | ![Changesets 紧凑模式 320 px](screenshots/github-list-search/09-compact-changesets-320-dark.png) | ![Issues 紧凑模式 320 px](screenshots/github-list-search/09-compact-issues-320-dark.png) |

Changesets 的 Sort 浮层在空间不足时向上展开，菜单和换行后的分页控件均可见。

![Changesets Sort 浮层 320 px](screenshots/github-list-search/10-changesets-sort-320-dark.png)
