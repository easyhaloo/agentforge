# 跨仓库 Changeset 前端验收

2026-12-07 验收 `cross-repo-changeset-redesign.md` 的 Phase 2、Phase 3 与第 6 节共享组件升级。测试从组织的 Changesets 列表进入创建页，组合两个默认分支不同的仓库，随后验证联合 Revision、分仓 Diff、评审和协同合并。

## 代码审查

| 复核项 | 结果 |
| --- | --- |
| 创建契约与兼容性 | 新表单把 `repository`、`base_branch`、`source_branch`、`expected_head_sha` 放入有序的 `targets[]`。旧调用继续发送顶层 `repository` 和可选 `source_branch`。单测分别校验请求体。 |
| 并发与重试 | 每行预览只更新发起对比的分支组合。切换分支和删除行会使旧结果失效。创建遇到 409 后重新对比，用户确认后再提交。手动修改或清空的标题在异步结果返回时保持原值。 |
| 创建页交互 | 选择两个有差异的仓库后，页面仍停留在 Compare。点击横幅的 `New changeset` 后，标题输入框获得焦点。顶部 Compare Bar 保持可用，修改分支后，参与仓库摘要和提交目标随之更新。提交中整组分支选择器可见且禁用。填写态操作区仅显示右对齐的绿色 SplitButton。菜单选择 `New changeset` 或 `Create as draft` 后焦点返回下拉按钮，主按钮显示所选模式。只有主按钮提交表单。 |
| 预览 Tab 栏 | 创建页的 Tabs 使用透明底，整行共用 `1px solid var(--borderColor-default)` 底边框。1280 px 下统计与 Tabs 基线对齐，390 px 填写态的完整统计自然换到下一行。 |
| 文件头 | 普通修改仅显示 `manifest.json` 或 `release.md`。真正重命名显示 `旧路径 → 新路径`。共享查看器的普通文件头、可折叠文件头和文件卡片使用同一标题，评论与复制仍使用文件路径。PullRequest 详情单测及 PR Files 修订版对比 E2E 通过。 |
| Markdown 描述 | 创建页与 Showcase 共用 `MarkdownEditor`。九种工具作用于光标或选区并回焦文本域。Write / Preview 支持方向键，预览可使用内置 Markdown 渲染或 `renderPreview`。浏览器用例选中 `manifest` 加粗，检查预览中的 `<strong>`，再核对创建请求中的原始 Markdown。 |
| 列表与详情 | 仓库列显示首仓与附加仓库数，悬停可读各仓分支。详情矩阵按仓库匹配 SHA 和合并回执。Files 校验响应中的仓库和固定的 base/head SHA，再分组展示补丁。 |
| Revision 与合并 | 刷新一个仓库只发送该仓的 `{repository, ref}`，批量刷新发送所有参与仓库。合并预览逐仓核对返回的 SHA。正式合并发送 `POST /changesets/{id}/merge` 和空对象，由服务端重新校验当前 Revision 的门禁、分支与仓库策略，并返回各仓 `merge_commit_sha`。 |
| 第 6 节组件拼接 | 分支对比容器使用 BorderBox，保留 fieldset 在提交中禁用整组控件。信息横幅使用 Alert，预览复用 Primer 下划线样式并保留 Tabs 键盘交互。行状态、列表状态、详情门禁与合并矩阵均使用共享 Label。目标矩阵中的合并状态药丸保持单行。 |
| 删除与反馈 | 单仓禁用删除，多仓时红色垃圾桶可用，默认无边框、透明底，图标使用 `--fgColor-danger`，悬停背景为 `--bgColor-danger-muted`。E2E 在浅、深主题读取实际样式并比对语义 Token。提交成功后，从详情路由的 Notifications 区域验证绿色成功 Toast。Showcase 的中英文用例逐一验证四种 Toast 的完整色带、14px 正文、600 标题、6px 圆角和关闭按钮焦点环。 |
| 类型与静态门禁 | TypeScript strict 编译通过，复核本次 TS/TSX 变更未引入显式 `any`。`shared-ui-usage`、`i18n-keys` 与中英文资源一致性检查全部通过。 |
| 语言与组件 | 创建页按第 4.1 节使用 Subhead、RichPicker、BorderBox、Tabs、CounterLabel 和 CommitCard。创建与详情视图复用 RepositoryDiffViewer。验收覆盖英文、中文资源和 shared/ui 静态检查。 |
| 窄屏布局 | 640 px 及以下，Target repositories 每仓显示两行。首行左侧为仓库全名，右侧为合并状态。次行展示 `base ← source` 和固定提交的 12 位 SHA。390 px 浅色和深色用例检查仓库名单行、状态 `nowrap`、分支与 SHA 对齐，以及整页宽度。 |

## 验证范围

2026-12-08 在 `apps/web` 下复验单测、生产构建与 Changeset 端到端测试。

| 命令 | 结果 |
| --- | --- |
| `npm test` | 76 个测试文件、579 项测试全部通过。 |
| `npm run build` | TypeScript strict 检查和 Vite 生产构建通过。Vite 提示部分压缩后的块超过 500 kB。 |
| `npx playwright test e2e/changesets.pw.ts` | 35 项全部通过，覆盖显式切换、标题预填与焦点、直接修改分支后保留表单内容、Markdown 工具栏和预览、创建模式的键盘切换、草稿与就绪请求体、提交中状态、多仓双 Tab 预览、完整 SHA 复制、列表标记、目标矩阵、分组 Diff 和协同合并。 |
| `npx playwright test e2e/shared-ui.pw.ts` | 前次验收 15 项全部通过，包含中英文 Showcase 的四种 Toast 与键盘关闭。 |

Playwright 以 Chromium 和模拟 API 验证浏览器旅程与请求体。前次后端验收在本地 PostgreSQL 和真实 Git 仓库执行 `go test -count=1 ./internal/platform/postgres -run '^TestCrossRepo'`，6 个顶层测试通过，覆盖创建与次仓筛选、默认／同名分支、固定 SHA 对比与部分刷新、草稿转就绪、次仓检查失败阻断交付，以及协同合并。

## Markdown 编辑器视觉验收

Write 页签紧贴外框左上角。桌面端九个工具按文字样式、引用与链接、列表分为三组，组间用 16 px 高的竖线分隔。390 px 宽度下，工具栏排在页签下方，按完整的组换行。Write 文本域与外框之间留出 8 px 空白，文本域使用独立的 6 px 圆角边框、高度至少 160 px。Preview 使用相同的内容区边距。底部的 Markdown 图标与提示文字垂直居中。

下表中 Write 和 Preview 两列的 8 张截图覆盖两种主题及两种宽度。Write 图同时展示选区加粗后的焦点环，Preview 图展示渲染后的粗体。视觉核对依据为需求中列出的尺寸、颜色和排版，原始参考图未随本次消息传入。

## 截图

下表展示同一组两个仓库在 Compare、填写、描述 Preview 和 Files changed 四个状态下的 16 张截图。1280 px 时仓库摘要在表单右侧，390 px 时堆叠在表单下方。本轮重新采集两种主题及宽度的创建页截图。浏览器测试确认表单底部只有拆分按钮组，其右边缘与标题输入框对齐，并检查整页宽度及删除按钮颜色。

| 主题与宽度 | Compare | 填写 · Write | 描述 · Preview | Files changed |
| --- | --- | --- | --- | --- |
| 浅色 · 1280 px | ![对比，浅色 1280 px](screenshots/cross-repo-changesets/create-banner-light-1280.png) | ![填写，浅色 1280 px](screenshots/cross-repo-changesets/create-light-1280.png) | ![描述预览，浅色 1280 px](screenshots/cross-repo-changesets/create-preview-light-1280.png) | [文件预览，浅色 1280 px](screenshots/cross-repo-changesets/create-files-light-1280.png) |
| 浅色 · 390 px | ![对比，浅色 390 px](screenshots/cross-repo-changesets/create-banner-light-390.png) | ![填写，浅色 390 px](screenshots/cross-repo-changesets/create-light-390.png) | ![描述预览，浅色 390 px](screenshots/cross-repo-changesets/create-preview-light-390.png) | [文件预览，浅色 390 px](screenshots/cross-repo-changesets/create-files-light-390.png) |
| 深色 · 1280 px | ![对比，深色 1280 px](screenshots/cross-repo-changesets/create-banner-dark-1280.png) | ![填写，深色 1280 px](screenshots/cross-repo-changesets/create-dark-1280.png) | ![描述预览，深色 1280 px](screenshots/cross-repo-changesets/create-preview-dark-1280.png) | [文件预览，深色 1280 px](screenshots/cross-repo-changesets/create-files-dark-1280.png) |
| 深色 · 390 px | ![对比，深色 390 px](screenshots/cross-repo-changesets/create-banner-dark-390.png) | ![填写，深色 390 px](screenshots/cross-repo-changesets/create-dark-390.png) | ![描述预览，深色 390 px](screenshots/cross-repo-changesets/create-preview-dark-390.png) | [文件预览，深色 390 px](screenshots/cross-repo-changesets/create-files-dark-390.png) |

拆分菜单截图展示已选中的草稿模式和说明。详情截图展示同一组仓库在桌面表格与窄屏双行布局中的排列。

| 主题与宽度 | 创建模式菜单 | Target repositories |
| --- | --- | --- |
| 浅色 · 1280 px | [草稿菜单](screenshots/cross-repo-changesets/create-mode-light-1280.png) | [详情](screenshots/cross-repo-changesets/detail-light-1280.png) |
| 浅色 · 390 px | [草稿菜单](screenshots/cross-repo-changesets/create-mode-light-390.png) | [详情](screenshots/cross-repo-changesets/detail-light-390.png) |
| 深色 · 1280 px | [草稿菜单](screenshots/cross-repo-changesets/create-mode-dark-1280.png) | [详情](screenshots/cross-repo-changesets/detail-dark-1280.png) |
| 深色 · 390 px | [草稿菜单](screenshots/cross-repo-changesets/create-mode-dark-390.png) | [详情](screenshots/cross-repo-changesets/detail-dark-390.png) |

本轮同时更新了 4 张单仓创建页截图。在 `apps/web` 下运行以下命令可重新采集创建页截图。

```sh
CHANGESET_SCREENSHOTS=create JOINT_SCREENSHOTS=create npx playwright test e2e/changesets.pw.ts -g 'multi-target delivery|list and create layouts'
```
