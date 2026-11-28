# 仓库主页 GitHub 样式对齐与可复用组件设计

## 1. 目标
对齐 GitHub 仓库主页（Code Tab）的交互与视觉规范，优先在 `apps/web/src/shared/ui` 沉淀可复用基础组件，再集成到仓库主页与分支选择器中：

1. **仓库主页工具栏对齐**：左侧 `main ▾` 分支切换 + `Branches / Tags` 统计；右侧 `Go to file [T]` (`SearchInput`) + `Add file ▾` (`ActionMenu`) + 绿色 `<> Code ▾` 主操作下拉面板。
2. **分支/标签切换面板（`Switch branches/tags`）**：内部搜索框统一使用 `SearchInput`，保留 `Branches / Tags` 标签页、当前选中项勾选与 `default` 徽章，并在底部增加 `View all branches` / `View all tags` 跳转链接。
3. **`Add file ▾` 下拉菜单**：使用通用 `ActionMenu` 组件，提供 `Create new file`（跳转 WebIDE 新建）与 `Upload files`（跳转仓库文件上传/WebIDE）。
4. **绿色 `<> Code ▾` 下拉面板**：使用 `Popover` + `Tabs` + `SegmentedControl` + `CopyField` 组合，支持 `Local`（`HTTPS` / `SSH` / `CLI` 协议切换与一键复制）、`Open in WebIDE` 及 `Manage Git credentials`（打开 `RepositoryCloneDialog`）。

---

## 2. `shared/ui` 新增可复用组件

### 2.1 `ActionMenu`（通用下拉菜单）
- 文件：`apps/web/src/shared/ui/components/primer.tsx`（及 `primer.css`、`shared/ui/index.ts` 导出）
- 组合 `Popover` + `ActionList`：
  - `trigger`: `ReactNode`（按钮内容，如 `Add file ▾`）
  - `triggerVariant` / `triggerSize` / `triggerClassName` / `ariaLabel`
  - `items`: `readonly ActionMenuItem[]`（支持 `id`、`label`、`icon`、`href` 或 `onSelect`、`disabled`）
  - 点击菜单项后自动关闭 `Popover` 并执行导航或回调；支持 `Escape` 关闭并恢复触发器焦点。

### 2.2 `SegmentedControl`（分段切换控件）
- 文件：`apps/web/src/shared/ui/components/primer.tsx`（及 `primer.css`、`shared/ui/index.ts` 导出）
- 用于 `HTTPS` / `SSH` / `CLI` 等互斥选项切换：
  - `ariaLabel`: `string`
  - `value`: `string`
  - `onChange`: `(value: string) => void`
  - `items`: `readonly { key: string; label: string }[]`
  - 语义：`role="tablist"` / `role="tab"` + `aria-selected`，选中态白底描边高亮，与 GitHub `Code` 弹窗分段控件一致。

### 2.3 `CopyField`（只读可复制输入框）
- 文件：`apps/web/src/shared/ui/components/primer.tsx`（及 `primer.css`、`shared/ui/index.ts` 导出）
- 用于展示并一键复制 Clone 地址 / 命令：
  - `value`: `string`
  - `ariaLabel`: `string`
  - `copyAriaLabel` / `copiedLabel`: `string`
  - `monospace?: boolean`（默认 `true`）
  - 点击复制按钮调用 `navigator.clipboard.writeText(value)` 并短暂切换为已复制状态图标/提示。

---

## 3. 业务界面集成

1. **[RepositoryRefPicker.tsx](file:///Users/shenggangshu/llm/agentforge/apps/web/src/pages/repositories/RepositoryRefPicker.tsx)**：
   - 将原 `<Search /> + <Input />` 替换为 `<SearchInput debounceMs={0} />`。
   - 增加可选 `allBranchesHref` / `allTagsHref` props，在面板底部渲染 `View all branches` / `View all tags` 链接。
2. **[RepositoryBrowserPage.tsx](file:///Users/shenggangshu/llm/agentforge/apps/web/src/pages/repositories/RepositoryBrowserPage.tsx)**：
   - 工具栏右侧按 `Go to file [T]` → `Add file ▾` (`ActionMenu`) → 绿色 `<> Code ▾` (`Popover` + `Tabs` + `SegmentedControl` + `CopyField`) 排列，统一 32px 控件高度。
   - 保持 `Watch`、`RepositoryCloneDialog`（通过 `<> Code` 面板内 `Manage Git credentials` 入口触发）与 `Open in WebIDE` 功能完整可用。
   - 所有新增 UI 文案在 `en-US` 与 `zh-CN` 中补齐。
