# 组件规范（Components）

> 统一导入入口：`@/shared/ui`（源码位于 `apps/web/src/shared/ui/components/`）  
> 静态门禁：`apps/web/src/architecture/shared-ui-usage.test.ts`（禁止业务页面绕过共享组件编写原生 `<button>` / `<input>` / `<select>` / `<textarea>` / `<table>`）

## 1. 状态组件（State Components）

- **`StateLabel`**（已实现于 `primer.tsx`）：实心药丸状态徽标，支持 `status: "open" | "merged" | "closed" | "draft"` 与 `size: "small" | "medium"`（高 `22px` / `28px`，`--radius-full`）。
- **`CheckStatus` / `StatusDot`**：用于提交记录、PR 列表检查与 CI/CD 运行行，区分 `passed`（绿 `✓`）、`failed`（红 `✕`）、`running`（黄点/加载环）、`pending`（黄空心点）、`skipped`（灰）；列表内点击通过 `Popover` 展示明细，不打断当前页面上下文。
- **`Alert / Flash`**（`feedback.tsx`）：圆角 `6px`，使用各语义 `muted` 背景配 `border-muted` 边框，错误态 `role="alert"`，其余 `role="status"`。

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

- **4 种变体**：
  - `default`（默认最高频）：`--button-default-bg` + `1px solid --button-default-border` + `--fgColor-default`。
  - `primary`（每屏主区最多 1 个）：GitHub 绿 `--button-primary-bg` + `--fgColor-onEmphasis`。
  - `danger`：静默态为 Default 底配红色文字 `--button-danger-fg`，**仅 Hover 时转为实心红底白字**（`--button-danger-bg-hover`）。
  - `ghost / invisible`：透明无框，Hover 显示 `--control-bg-hover`。
- **3 种尺寸**：`small`（`28px` / `12px`）、`medium`（默认 `32px` / `14px`）、`large`（`40px` / `14px`），圆角统一 `6px`。
- **`ButtonGroup`**：相邻按钮 `margin-left: -1px` 合并中缝边框，仅首尾保留 `6px` 外圆角（如 `Watch | 14`、`Unified | Split`）。

## 6. 容器与导航原语（已实现于 `primer.tsx`）

- **`BorderBox`**（`BorderBox` / `BorderBoxHeader` / `BorderBoxRow`）：外框 `1px solid --borderColor-default` 圆角 `6px`，头栏 `--bgColor-muted`，行间 `--borderColor-muted` 弱分割线，支持 `hoverable` 与 `danger`（Danger Zone 红框）。
- **`UnderlineNav`**：高 `44px`，背景 `--bgColor-inset`，激活项 `font-weight: 600` 配 `2px` 珊瑚橙底条（`--underlineNav-borderColor-active`）与 `aria-current="page"`。
- **`ActionList`**（`ActionList` / `ActionListGroup` / `ActionListItem`）：分组侧栏导航与菜单，激活项带左侧 `4px` 蓝色圆角竖条与 `--bgColor-neutral-muted` 底色。
- **`Subhead`**：`24px` 标题 + 可选描述 + 右侧操作槽 + 底部 `--borderColor-muted` 分割线，支持 `danger` 变体。

## 7. 通用选择器与提交卡片规范

| 组件 | 配置与职责 |
| --- | --- |
| `UserPicker` | 用 `items`、`value` 和 `onChange` 控制选择，`items` 只提供 ID、显示名和可选头像。搜索即时匹配显示名。调用方提供占位、搜索、空状态及可访问名称。提供 `resetLabel` 时才显示重置操作，重置返回 `null`。 |
| `CalendarPicker` | 接收和返回 `YYYY-MM-DD` 或 `null`。`selectedLabel`、`weekdayLabels`、`monthLabels` 控制展示。`minYear`、`maxYear`、`isDateDisabled` 控制可选范围，`clearLabel` 和 `todayLabel` 分别启用对应操作。月份与年份下拉和翻月按钮只改变浏览位置。 |
| `CommitCard` | 用 props 接收 SHA、标题、作者、时间及可选的详情、检查、签名和操作。调用方负责取数、组装链接、解释业务状态和执行操作。使用方按需要传入本地化文案及操作标签。 |
| `ProfileCard` | 纯展示组件。提供名称和可选头像标识、头像 URL、账号、状态、简介、元信息。状态栏下方使用 1px 边框。主区使用 48px 头像、16px / 600 名称和 13–14px 正文。元信息图标为 16px，可选预置图标或自定义节点。有效链接带下划线。 |
| `Popover (triggerMode="hover")` + `ProfileCard` | 资料浮层由两者组合实现。Popover 包裹一个可聚焦的触发元素并控制打开与关闭，面板内渲染 ProfileCard。调用方提供资料，缺少扩展资料时由调用方组装基础卡片。调用方通过 `ariaLabel` 提供本地化的面板名称。 |

- **业务边界**。共享组件接收展示数据和回调。提交历史页面负责作者筛选、日期分组、URL 参数和双语文案。选择器的组件名和 props 使用通用术语。
- **键盘与焦点**。触发按钮声明 `aria-haspopup="dialog"` 和 `aria-expanded`。打开后焦点进入面板，用户选择器优先聚焦搜索框。按 Escape 关闭并恢复焦点至触发按钮。点击外部关闭时保留点击目标的焦点行为。提交卡片的描述开关用 `aria-expanded` 和 `aria-controls` 标识，签名弹层采用同样的 Escape 和焦点恢复行为。
- **样式与窄屏**。面板用 12px 圆角和共享的 `--af-color-*` 语义 Token，在浅色和深色主题中保留焦点、选中及禁用状态。320px 视口打开面板时，控件及面板均应留在视口内，页面无水平滚动。工具栏可换行，用户长名称可换行或截断，日历保留七列。提交卡片允许元数据与操作区换行，短 SHA、复制及浏览操作保持可达。

- **资料浮层交互**。`Popover` 的 `triggerMode` 默认为 `click`。悬停模式默认延迟 150ms 打开、180ms 关闭，可分别通过 `openDelayMs` 和 `closeDelayMs` 配置。鼠标移入面板时取消关闭。悬停模式下键盘聚焦立即打开，焦点可以进入面板链接，离开整个容器时立即关闭。Escape 立即关闭，焦点在面板内时回到触发元素。悬停触发不抢走已有 `Button` / `Link` 的点击行为。浮层是带可访问名称的 `region`。
- **多提交者**。每位提交者有独立的名称和头像触发点。键盘通过名称访问资料。名称列表按语言连接，点击筛选回调保留。没有扩展资料时仍显示姓名、默认头像和仓库贡献元信息。
- **资料浮层尺寸**。使用 12px 圆角、`--af-color-overlay` 和 `--af-shadow-floating-large`。悬停模式默认 `fitViewport`，浮层根据可用空间定位并随滚动、窗口尺寸变化更新。320px 视口应在四边保留至少 8px，长内容可换行或在面板内滚动。

## 8. 设计原则与经验沉淀

- **实体、结构与容器命名**。组件名按所渲染的对象命名，实体用通用名词（`ProfileCard`、`CommitCard`），选择器用「对象 + Picker」（`UserPicker`、`CalendarPicker`），容器与浮层用通用结构名（`Popover`）。不要用触发方式命名组件，如禁止 `HoverCard` / `ProfileHovercard`。hover / click / focus 是触发模式，由触发配置（如 `triggerMode`）表达，不是组件身份的一部分。
- **业务解耦**。共享组件与 props 采用通用术语，不引入业务概念。规则通过 props 驱动，由调用方传入数据、文案和回调，组件不感知具体页面。
- **已有原语优先**。实现新能力先检查共享层是否已有原语，如 `Popover`、`SearchInput`、`AccountAvatar`、`Octicon`。优先组合或扩展现有原语，避免重复实现和嵌套样式冲突。
