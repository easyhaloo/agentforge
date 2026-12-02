# 图标体系规范（Icons）

AgentForge 通过 `@primer/octicons-react` 使用 GitHub 官方 Octicons。

页面通过共享的 `Octicon` 组件渲染图标，例如 `<Octicon name="git-branch" />`。使用新图标时，在 `Octicon.tsx` 中从 `@primer/octicons-react` 导入对应组件，并在 `icons` 中注册图标名称。`size` 控制显示尺寸，官方组件会为该尺寸选择图形。

## 1. 尺寸与对齐

| 场景 | 尺寸 | 对齐规则 |
| :--- | :--- | :--- |
| 默认正文 / 导航 / 按钮 / 列表行 | `16px × 16px` | 与 `14px / 20px` 文本垂直居中，图标与文字间距固定 `8px`（紧凑按钮内 `6px`） |
| 紧凑微图标（徽标、下拉箭头、内联状态） | `12px × 12px` | 用于 `StateLabel`、`Label`、排序箭头或展开折叠指示器 |
| 空态 / 独立引导图标 | `24px–32px` | 用于 `Empty`、授权空态等独立占位容器 |

## 2. 图标颜色语义

- **默认态**：统一使用 `--fgColor-muted`，避免图标喧宾夺主抢夺标题视觉重心。
- **激活态 / 悬停态**：在激活的 `UnderlineNav`、`ActionListItem` 或悬停图标按钮中切换为 `--fgColor-default`。
- **实心强调容器内**：在 Primary 按钮或 `StateLabel` 内继承 `--fgColor-onEmphasis`。
- **语义状态图标**：严格绑定业务状态色——Open/Pass 用 `--fgColor-success`，Merged/Agent 用 `--fgColor-done`，Closed/Fail/Danger 用 `--fgColor-danger`，Running/Warning 用 `--fgColor-attention`。

## 3. GitHub 核心领域图标语义映射

同一业务概念全站必须使用唯一固定图标，禁止同一页面或不同页面混用多个隐喻：

| 业务概念 | Octicon |
| :--- | :--- |
| 仓库（Repository） | `repo` / `repo-locked` / `repo-forked` |
| 代码 / 分支 / 提交 | `code` / `git-branch` / `git-commit` |
| Changeset / PR | `git-pull-request` / `git-merge` / `git-pull-request-closed` / `git-pull-request-draft` |
| Issue（议题） | `issue-opened` / `issue-closed` |
| CI / CD 流水线 | `triangle-circle` / `check-circle-fill` / `x-circle-fill` |
| 文件树目录与文件 | `file-directory-fill` / `file-directory-open-fill` / `file` |
| 项目布局 | `table` / `columns` / `project-roadmap` |
| 全局搜索 / 设置 / 菜单 | `search` / `gear` / `three-bars` |

## 4. 无障碍与禁止事项

- **装饰性图标**（旁边已有明确可见文字）：组件默认隐藏装饰图标。单独传递状态的图标通过 `label` 提供本地化的可访问名称。
- **纯图标按钮（`IconButton`）**：按钮本身必须提供本地化的 `aria-label` 与 `title`（或 Tooltip），图标设 `aria-hidden="true"`。
- **禁止 Emoji 替代功能图标**：除用户 Markdown 正文或 Reaction 场景外，UI 控件与导航栏禁止使用原生 Emoji 替代矢量图标。
