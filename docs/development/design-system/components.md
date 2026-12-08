# 组件规范（Components）

> 统一导入入口：`@/shared/ui`（源码位于 `apps/web/src/shared/ui/components/`）  
> 静态门禁：`apps/web/src/architecture/shared-ui-usage.test.ts`（禁止业务页面绕过共享组件编写原生 `<button>` / `<input>` / `<select>` / `<textarea>` / `<table>`）

## 1. 状态组件（State Components）

- **`StateLabel`**（已实现于 `primer.tsx`）：实心药丸状态徽标，支持 `status: "open" | "merged" | "closed" | "draft"` 与 `size: "small" | "medium"`（高 `22px` / `28px`，`--radius-full`）。
- **`CheckStatus` / `StatusDot`**：用于提交记录、PR 列表检查与 CI/CD 运行行，区分 `passed`（绿 `✓`）、`failed`（红 `✕`）、`running`（黄点/加载环）、`pending`（黄空心点）、`skipped`（灰）；列表内点击通过 `Popover` 展示明细，不打断当前页面上下文。
- **`Alert / Flash`**（`feedback.tsx`）：圆角 `6px`，使用各语义 `muted` 背景配 `border-muted` 边框，错误态 `role="alert"`，其余 `role="status"`。

### Toast（`NotificationProvider` / `useNotification`）

在组件中用 `const { notify } = useNotification()` 获取通知函数，操作完成后调用 `notify({ status, message, title, duration })`。例如，创建成功后在详情页显示 `success` Toast。通知默认在右上角显示 4500ms，`duration: 0` 时保留至关闭。右侧关闭按钮使用带本地化名称的 `IconButton`，键盘聚焦时显示 2px `--focus-outlineColor` 焦点环，按 Enter 或空格即可关闭。

四种状态共用 `--overlay-bgColor` 背景、`--borderColor-default` 边框、6px 圆角、14px 正文和字重 600 的可选标题。卡片使用 `--shadow-floating-medium` 阴影，通知层使用 `--af-z-toast`。左侧 40px 宽的实心语义色带贯穿整张通知。`info`、`success`、`warning`、`error` 分别使用 accent、success、attention、danger 的 `--bgColor-*-emphasis`。错误使用 `role="alert"`，其余使用 `role="status"`。

## 2. 搜索栏与筛选栏组件（Search & Filter Bar）

### 2.1 全局命令搜索（Topbar Trigger + `CommandPalette`）
- **触发器**：位于 Topbar 右侧，宽 `260px`（`<= 960px` 为 `160px`，`<= 640px` 折叠为 `32px × 32px` 图标按钮），高 `32px`，圆角 `6px`，透明背景配 `1px solid var(--borderColor-default)` 与 `<kbd>/</kbd>`。
- **弹层**：按 `/` 或 `⌘K` / `Ctrl+K` 唤起，宽 `min(760px, calc(100vw - 24px))`，圆角 `12px`，支持 `org:` / `repo:` / `is:` 作用域前缀高亮（`--bgColor-accent-muted`）、`↑`/`↓` 选中（左侧 2px 蓝线）、`Enter` 跳转与 `ESC` 关闭并归还焦点。

### 2.2 列表语法筛选栏（`FilterBar`）
用于 Changesets、Issues、Repositories、Members 列表顶部（单行 `gap: 8px`，移动端自动换行）：
1. **组合筛选输入**：前置 `Filters ▾` 按钮（左圆角 `6px`）拼接语法输入框（`flex: 1`，右圆角 `6px`，如 `is:changeset is:open`），输入 `300ms` 防抖、`Enter` 立即查询。
2. **辅助按钮组**：`ButtonGroup`（如 `Labels` + `CounterLabel`、`Milestones` + `CounterLabel`）。
3. **主操作按钮**：右侧放置唯一绿色 `Button variant="primary"`（如 `New changeset`）。

## 3. Diff 状态组件（Diff & DiffStat）

- **`DiffStat`**：展示 `+<additions>`（`--fgColor-success`）与 `-<deletions>`（`--fgColor-danger`）及 **5 格比例方块**（每格 `8px × 8px`，圆角 `1px`，间距 `1px`；全零时 5 格灰，非零时按比例分配绿/红，有增删各自至少占 1 格）。
- **`FileStatusBadge`**：`16px × 16px` 圆角 `3px` 等宽字母框——`A`（Added 绿）、`M`（Modified 黄）、`D`（Deleted 红）、`R`（Renamed 蓝）。
- **`DiffViewer`**：包裹在 `BorderBox` 内，文件头固定展示折叠按钮、等宽文件路径、`DiffStat` 与 `Viewed` 勾选框（勾选后折叠代码体）；代码区强制使用双主题 Token（`--diff-add-bg` / `--diff-del-bg` / `--diff-hunk-bg`），等宽 `12px / 20px`，行号列宽 `44px`。

## 4. Label 与微组件规范

| 组件 | 尺寸与圆角 | 变体与规则 |
| :--- | :--- | :--- |
| **`Label`**（已实现） | 高 `20px`，`padding: 0 7px`，`12px`，`--radius-full` | `default` / `accent` / `success` / `done` / `attention` / `danger`；低饱和度浅底配语义边框 |
| **`CounterLabel`**（已实现） | 最小宽 `20px`，高 `20px`，`padding: 0 6px`，`12px`，`--radius-full` | `primary` / `secondary`；超出 `999` 展示 `999+` |
| **`BranchChip`**（已实现） | `padding: 1px 7px`，等宽 `12px`，`--radius-md` | 统一 `--bgColor-accent-muted` + `--fgColor-accent` |

## 5. 按钮规范（`Button` / `IconButton` / `ButtonGroup`）

- **按钮变体**：
  - `default`（默认最高频）：`--button-default-bg` + `1px solid --button-default-border` + `--fgColor-default`。
  - `primary`（每屏主区最多 1 个）：GitHub 绿 `--button-primary-bg` + `--fgColor-onEmphasis`。
  - `danger` 用于独立高风险操作，常态保留默认描边和底色，配红色文字 `--button-danger-fg`，**仅 Hover 时转为实心红底白字**（`--button-danger-bg-hover`）。
  - `ghost / invisible`：透明无框，Hover 显示 `--control-bg-hover`。
- **3 种尺寸**：`small`（`28px` / `12px`）、`medium`（默认 `32px` / `14px`）、`large`（`40px` / `14px`），圆角统一 `6px`。
- **`ButtonGroup`**：相邻按钮 `margin-left: -1px` 合并中缝边框，仅首尾保留 `6px` 外圆角（如 `Watch | 14`、`Unified | Split`）。
- **行内危险操作**使用 `IconButton variant="danger-ghost"`。移除仓库用 `trash` 图标和本地化 `aria-label`，常态透明无框、图标取 `--fgColor-danger`，悬停取 `--bgColor-danger-muted`，键盘聚焦保留焦点环。菜单删除项使用 `ActionListItem danger`，沿用相同的前景色和悬停底色。
- **SplitButton** 复用 `ButtonGroup` 组合左侧 `Button variant="primary"` 与右侧 `ActionMenu triggerVariant="primary"`。主按钮按当前模式提交，右侧带可访问名称的下拉箭头只打开模式菜单。普通创建与草稿是互斥的 `menuitemradio`，用 `aria-checked` 和勾选图标标明当前项。方向键移动焦点，选择后更新主按钮文案。选择或按 Escape 都会收起菜单并将焦点还给箭头。表单未填完整时仍可切换模式，提交期间禁用整组操作。

## 6. 容器与导航原语（已实现于 `primer.tsx`）

- **`BorderBox`**（`BorderBox` / `BorderBoxHeader` / `BorderBoxRow`）：外框 `1px solid --borderColor-default` 圆角 `6px`，头栏 `--bgColor-muted`，行间 `--borderColor-muted` 弱分割线，支持 `hoverable` 与 `danger`（Danger Zone 红框）。
- **`UnderlineNav`**：高 `44px`，背景 `--bgColor-inset`，激活项 `font-weight: 600` 配 `2px` 珊瑚橙底条（`--underlineNav-borderColor-active`）与 `aria-current="page"`。
- **`ActionList`**（`ActionList` / `ActionListGroup` / `ActionListItem`）：分组侧栏导航与菜单，激活项带左侧 `4px` 蓝色圆角竖条与 `--bgColor-neutral-muted` 底色。
- **`Subhead`**：`24px` 标题 + 可选描述 + 右侧操作槽 + 底部 `--borderColor-muted` 分割线，支持 `danger` 变体。

## 7. 通用选择器与提交卡片规范

| 组件 | 配置与职责 |
| --- | --- |
| `RichPicker` | 带图标或说明的受控单选器。调用方传 `label`、`value`、`onChange` 和 `options`，每项含 `value`、`label` 和可选的 `icon`、`description`、`disabled`。传 `searchLabel` 启用搜索，按名称和说明匹配。触发按钮声明 `aria-haspopup="listbox"`。打开时聚焦搜索框或列表，↑/↓ 跳过禁用项，Enter 选中，选择或 Escape 后焦点回到触发按钮。浮层最宽 320px，左右各留至少 8px。 |
| `UserPicker` | 用 `items`、`value` 和 `onChange` 控制选择，`items` 只提供 ID、显示名和可选头像。搜索即时匹配显示名。调用方提供占位、搜索、空状态及可访问名称。提供 `resetLabel` 时才显示重置操作，重置返回 `null`。 |
| `CalendarPicker` | 接收和返回 `YYYY-MM-DD` 或 `null`。`selectedLabel`、`weekdayLabels`、`monthLabels` 控制展示。`minYear`、`maxYear`、`isDateDisabled` 控制可选范围，`clearLabel` 和 `todayLabel` 分别启用对应操作。月份与年份下拉和翻月按钮只改变浏览位置。 |
| `CommitCard` | 用 props 接收 SHA、标题、作者、时间及可选的详情、检查、签名和操作。调用方负责取数、组装链接、解释业务状态和执行操作。使用方按需要传入本地化文案及操作标签。 |
| `ProfileCard` | 纯展示组件。提供名称和可选头像标识、头像 URL、账号、状态、简介、元信息。状态栏下方使用 1px 边框。主区使用 48px 头像、16px / 600 名称和 13–14px 正文。元信息图标为 16px，可选预置图标或自定义节点。有效链接带下划线。 |
| `Popover (triggerMode="hover")` + `ProfileCard` | 资料浮层由两者组合实现。Popover 包裹一个可聚焦的触发元素并控制打开与关闭，面板内渲染 ProfileCard。调用方提供资料，缺少扩展资料时由调用方组装基础卡片。调用方通过 `ariaLabel` 提供本地化的面板名称。 |

- **业务边界**。共享组件接收展示数据和回调。提交历史页面负责作者筛选、日期分组、URL 参数和双语文案。选择器的组件名和 props 使用通用术语。
- **键盘与焦点**。`UserPicker` 与 `CalendarPicker` 的触发按钮声明 `aria-haspopup="dialog"` 和 `aria-expanded`。打开后焦点进入面板，用户选择器优先聚焦搜索框。按 Escape 关闭并恢复焦点至触发按钮。点击外部关闭时保留点击目标的焦点行为。提交卡片的描述开关用 `aria-expanded` 和 `aria-controls` 标识，签名弹层采用同样的 Escape 和焦点恢复行为。
- **样式与窄屏**。面板用 12px 圆角和共享的 `--af-color-*` 语义 Token，在浅色和深色主题中保留焦点、选中及禁用状态。320px 视口打开面板时，控件及面板均应留在视口内，页面无水平滚动。工具栏可换行，用户长名称可换行或截断，日历保留七列。提交卡片允许元数据与操作区换行，短 SHA、复制及浏览操作保持可达。

- **资料浮层交互**。`Popover` 的 `triggerMode` 默认为 `click`。悬停模式默认延迟 150ms 打开、180ms 关闭，可分别通过 `openDelayMs` 和 `closeDelayMs` 配置。鼠标移入面板时取消关闭。悬停模式下键盘聚焦立即打开，焦点可以进入面板链接，离开整个容器时立即关闭。Escape 立即关闭，焦点在面板内时回到触发元素。悬停触发不抢走已有 `Button` / `Link` 的点击行为。浮层是带可访问名称的 `region`。
- **多提交者**。每位提交者有独立的名称和头像触发点。键盘通过名称访问资料。名称列表按语言连接，点击筛选回调保留。没有扩展资料时仍显示姓名、默认头像和仓库贡献元信息。
- **资料浮层尺寸**。使用 12px 圆角、`--af-color-overlay` 和 `--af-shadow-floating-large`。悬停模式默认 `fitViewport`，浮层根据可用空间定位并随滚动、窗口尺寸变化更新。320px 视口应在四边保留至少 8px，长内容可换行或在面板内滚动。

## 8. 设计原则与经验沉淀

- **实体、结构与容器命名**。组件名按所渲染的对象命名，实体用通用名词（`ProfileCard`、`CommitCard`），选择器用「对象 + Picker」（`UserPicker`、`CalendarPicker`），容器与浮层用通用结构名（`Popover`）。不要用触发方式命名组件，如禁止 `HoverCard` / `ProfileHovercard`。hover / click / focus 是触发模式，由触发配置（如 `triggerMode`）表达，不是组件身份的一部分。
- **业务解耦**。共享组件与 props 采用通用术语，不引入业务概念。规则通过 props 驱动，由调用方传入数据、文案和回调，组件不感知具体页面。
- **已有原语优先**。实现新能力先检查共享层是否已有原语，如 `Popover`、`SearchInput`、`AccountAvatar`、`Octicon`。优先组合或扩展现有原语，避免重复实现和嵌套样式冲突。

## 9. MarkdownEditor 与 Compare → Create 布局

- **MarkdownEditor** 用 `label`、`value` 和 `onChange` 绑定描述。Write / Preview 页签无间隙，选中页签与内容区同底色、无底部分隔。两者共用一份文本，只有 Write 显示格式工具栏。工具按「标题、粗体、斜体」「引用、代码、链接」「无序、有序、任务列表」分三组，组间以 1px 竖线分隔。内容区顶部与两侧内缩 8px，输入框有独立的 6px 圆角，底部用 Markdown 图标和本地化文字提示支持 Markdown。Preview 默认渲染 GitHub Flavored Markdown，跳过原始 HTML，可用 `renderPreview` 自定义。输入区和预览区最小高度均为 160px。编辑器**容器宽度 ≤ 440px** 时，标签页独占首行，工具栏移到下一行并允许换行。
- **Compare → Create** 分两步。Compare 先展示仓库、base、source、逐行状态和汇总，主按钮打开 Create 并聚焦标题。Create 保留可交互的比较区，在其下展示标题、Markdown 描述、提交操作与参与仓库摘要。表单底部仅显示右对齐的绿色 SplitButton，可选择 `New changeset` 或 `Create as draft`。两个阶段都可切换下方的 Commits / Files changed 预览。
- **窄屏布局**以视口宽度为准。≤ 800px 时，每个仓库的三个 `RichPicker` 按仓库、base、source 的顺序各占一行，隐藏方向箭头，保留分支前缀、状态和移除按钮。参与仓库摘要从表单右侧移到表单下方。SplitButton 两段保持相连。Compare 和表单的 `BorderBox` 允许浮层越过边框，宽 diff 在预览区内滚动。
- **详情页目标仓库列表**在视口 ≤ 640px 时每仓显示两行。首行显示仓库名与合并状态，次行显示 `base ← source` 与提交 SHA 的前 12 位。
- **验收**覆盖 390px 浅色和深色视口。分别检查比较摘要、创建表单、模式菜单和文件预览，确认控件可操作、浮层可见，且 `document.documentElement.scrollWidth` 不超过视口宽度。
