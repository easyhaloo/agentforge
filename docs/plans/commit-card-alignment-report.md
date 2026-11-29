# CommitCard 中文验收报告

验收日期为 2026 年 11 月 29 日。验收基线为 `f00200d2` 及其工作树中的 CommitCard 改动，包含 Git 尚未跟踪的新组件和测试。

指定的全量单测、构建及定向 E2E 均通过。Chromium 实测通过默认展示、描述展开、签名弹层关闭与焦点恢复、复制完整 SHA，以及 320px 换行和防溢出断言。真实 history API 的扩展字段供给仍待接入。代码审查还确认了短 SHA 提示的 Escape 行为及多作者行的筛选快捷入口问题。

## 复用组件与审查文件

| 文件（相对仓库根目录） | 验收内容 |
| --- | --- |
| `apps/web/src/shared/ui/components/CommitCard.tsx`、`components.css` | 可复用卡片及其描述、元数据和操作样式。复用 `AccountAvatar` 生成缺省头像、共享 `Popover` 展示签名详情、React Router `Link` 保留应用内导航，以及 `Octicon` 的复制与代码图标。 |
| `apps/web/src/shared/ui/components/Octicon.tsx`、`apps/web/src/shared/ui/index.ts`、`apps/web/THIRD_PARTY_NOTICES.txt` | 公共导出、装饰图标语义及 Octicons MIT 声明。 |
| `apps/web/src/pages/repositories/CommitHistory.tsx`、`RepositoryBrowserPage.tsx`、`repositories.css` | 仓库页面接入共享卡片，复用 `Button`、`Select` 和日期格式化能力，保留日期分组、筛选与浏览器回退。 |
| `apps/web/src/shared/api/identity.ts` | `RepositoryCommit` 新增可选字段 `body`、`co_authors`、`checks`、`verification` 和兼容布尔字段 `verified`。 |
| `apps/web/src/locales/en-US/repositories.json`、`apps/web/src/locales/zh-CN/repositories.json` | 描述、签名、检查计数、详情及相关操作的英中文案。关闭按钮沿用 `common:actions.close`。 |
| `apps/web/src/shared/ui/components/CommitCard.test.tsx`、`apps/web/src/pages/repositories/CommitHistory.test.tsx` | 分别覆盖 6 项组件行为及 5 项历史集成行为，包含扩展字段映射。 |

## 展示与交互对齐

- 桌面首条记录呈现 3 枚缺省头像，相邻重叠 5px。作者、时间、绿色勾选和 `6 / 6` 显示在标题下方。另两条记录展示 `3 / 6` 以及缺少可选元数据时的降级布局。
- 右侧操作从左到右为 `Verified`、适用时的「与当前提交比较」、7 位短 SHA、复制和 `<>` 浏览。短 SHA、复制和浏览的默认计算边框均为 `0px`，悬停或键盘聚焦时使用背景反馈。短 SHA 进入同一提交的详情，复制写入完整 40 字符 SHA，`<>` 打开该 SHA 对应的文件树。定向 E2E 实际点击了浏览链接，并验证刷新后仍固定在该提交。
- 提交描述默认折叠，点击 `…` 后保留正文换行。具备签名详情时点击 `Verified` 进入弹层，显示签名说明、GPG 密钥 ID 和验证时间。仅收到 `verified: true` 时显示静态胶囊。

## 代码审查与实测

| 核查项 | 结果 |
| --- | --- |
| TypeScript | `tsconfig.json` 启用了 `strict: true`。审查范围内未发现显式 `any`，`tsc --noEmit` 退出成功。 |
| 双语 i18n | 两套资源均包含新增界面键。Chromium 验证了英文和中文界面，中文抽查覆盖标题、描述开关、复制、浏览、检查提示、已验证及关闭按钮。`verification.reason` 若将来返回非 `valid` 文本，当前会直接展示 API 原值。 |
| 无障碍 | 描述按钮维护 `aria-expanded` 和 `aria-controls`。操作按钮具有可访问名称，装饰图标对辅助技术隐藏。点击或按 Enter 打开签名弹层后，焦点落在关闭按钮上。按 Escape 或点击关闭按钮后，焦点恢复至 `Verified`。短 SHA 的提示支持悬停和键盘聚焦。 |
| 320px 窄屏 | 默认、展开描述、打开签名弹层三个状态均实测 `scrollWidth = 320`、`innerWidth = 320`，通过 `document.documentElement.scrollWidth <= window.innerWidth`。首条操作区另起一行，右缘为 x=292px。较长的比较项与 SHA 操作组分行，签名弹层宽 241px 且位于视口内。 |
| 浅色／深色 Token | 比对了 Chromium 计算样式与语义变量。正文 `--af-color-text` 浅色／深色分别为 `rgb(31, 35, 40)`／`rgb(240, 246, 252)`。次要文字使用 `--af-color-text-muted`。胶囊描边和通过图标的 `--af-color-success` 分别解析为 `rgb(26, 127, 55)`／`rgb(63, 185, 80)`。签名面板的 `--af-color-overlay` 分别为 `rgb(255, 255, 255)`／`rgb(21, 27, 35)`。源码中的边框、焦点、悬停和 tooltip 也引用共享 token。复用头像的缺省底色由 `AccountAvatar` 固定。 |

审查确认的遗留项如下。

| 发现 | 影响 |
| --- | --- |
| 当前 Go history 响应缺少扩展字段。 | 实际浏览器已验证字段到 UI 的映射。签名、检查、共著者和正文来自 Playwright 拦截的前端契约样本。现有服务端 `RepositoryCommit` 仅序列化 SHA、父提交、作者、时间和标题。 [服务端响应类型](../../backend/api/internal/delivery/preview.go#L194) |
| 短 SHA tooltip 在保持键盘焦点时按 Escape 仍显示。 | 已在 Chromium 复现。签名弹层的 Escape 关闭与焦点恢复通过。 [提示样式](../../apps/web/src/shared/ui/components/components.css#L316) |
| 多作者行的主作者显示为普通文本。 | 单作者行保留直接点击筛选，多作者行仍可通过顶部作者筛选器操作。 [作者渲染](../../apps/web/src/shared/ui/components/CommitCard.tsx#L83) |
| 英文相对时间和展开布局各有一处对齐差异。 | 截图中出现 `authored on 1 day ago`。两行描述展开后，桌面操作区随卡片居中下移 21px。 [英文资源](../../apps/web/src/locales/en-US/repositories.json#L437) · [卡片样式](../../apps/web/src/shared/ui/components/components.css#L216) |

## 实际验证数据

命令均在 `apps/web` 执行。

| 命令 | 实际输出 |
| --- | --- |
| `npm test` | Vitest 3.2.7 输出 `Test Files 59 passed (59)`、`Tests 459 passed (459)`，汇总耗时 `5.22s`。 |
| `npm run build` | `tsc --noEmit && vite build` 成功，Vite 转换 `2632` 个模块，耗时 `3.04s`。输出含超过 500 kB 的 chunk 提示，退出码为 0。 |
| `npx playwright test e2e/repositories.pw.ts -g "commit history" --reporter=list` | `Running 1 test using 1 worker`，Chromium 用例耗时 `2.1s`，汇总 `1 passed (2.8s)`。该用例覆盖日期分组与筛选、回退保留筛选、剪贴板以及固定提交下的文件浏览。 |
| 临时 Playwright 截图脚本 | Chromium `141.0.7390.37` 从 Vite preview 的仓库 Files 入口点击进入 history。history 拦截保留 `{ repository, commit_sha, items }` 响应结构，并注入要求的扩展字段。三份 PNG 以 DPR 1 在浏览器中直接截取，桌面、窄屏、主题及键盘断言通过。 |

## 实浏览器截图

### 桌面默认状态（1280×800）

![提交历史桌面截图，展示多作者头像栈、6 / 6 检查、Verified 胶囊和无边框操作](/Users/shenggangshu/.gemini/antigravity/brain/072af621-e564-49c6-91c9-37b2ed4576b0/commit-card-desktop.png)

### 桌面交互状态（1280×800）

![提交描述已展开，签名详情弹层展示 GPG 密钥 ID 和验证时间](/Users/shenggangshu/.gemini/antigravity/brain/072af621-e564-49c6-91c9-37b2ed4576b0/commit-card-interactive.png)

### 320px 窄屏状态（320×720）

![320px 窄屏截图，标题、元数据和操作区换行，短 SHA、复制和浏览留在视口内](/Users/shenggangshu/.gemini/antigravity/brain/072af621-e564-49c6-91c9-37b2ed4576b0/commit-card-mobile-320.png)

## UserPicker 与 CalendarPicker

- `UserPicker` 和 `CalendarPicker` 已从 `shared/ui` 导出。两者通过 props 驱动展示和交互，并复用共享 `Popover` 的外部点击关闭、Escape 关闭与焦点恢复。用户列表使用 `AccountAvatar`，日历支持月年切换、日期限制和可选的 Clear / Today 操作。
- `UserPicker` 复用 `SearchInput` 的即时过滤、双语清除按钮和清除后焦点恢复。搜索边框和蓝色焦点环由外层绘制，选中项显示蓝色 `Octicon` 对勾，底部重置操作悬停时显示下划线。
- 提交历史用两个选择器替换旧下拉控件。作者搜索、空状态、重置和日历操作使用英中双语配置。日期按账户时区分组，筛选写入 ISO `day` 参数，并兼容既有历史链接。
- [设计系统第 7 节](../development/design-system/components.md#7-通用选择器与提交卡片规范) 记录了 `CommitCard` 和两个选择器的职责、配置规则、键盘交互和 320px 窄屏规范。

| 验证 | 实际结果 |
| --- | --- |
| `npm test` | Vitest 3.2.7，61 个文件、482 项测试通过，耗时 7.03s。`UserPicker` 的 3 项单测覆盖选中对勾、搜索过滤、清除及焦点恢复。 |
| `npm run build` | `tsc --noEmit && vite build` 成功，转换 2633 个模块，Vite 构建耗时 2.84s。构建仍有超过 500 kB 的 chunk 提示。 |
| `WEB_PORT=4177 npx playwright test e2e/repositories.pw.ts -g "commit history" --reporter=list` | Chromium 1 项通过，用例 3.1s，总计 6.4s。覆盖搜索和选作者、选日期、ISO URL、浏览器回退、复制和固定提交的浏览流程。 |
| 临时 Playwright 截图脚本 | Chromium 141.0.7390.37，1 项通过，用例 1.6s，总计 2.7s。通过本地应用的 Files 入口和 API 契约样本进入提交历史，复验单层搜索边框与焦点环、选中对勾、清除和重置操作样式，并重新采集 1280×800 用户选择器截图。临时脚本已清理。 |
| `UserPicker` 的 320px 浅色和深色 | 两种主题下均无横向溢出，页面 `scrollWidth = innerWidth = 320`，面板 `scrollWidth = clientWidth = 282`，边界 x=13–297。按 Enter 打开后聚焦搜索框，按 Escape 关闭后焦点返回触发按钮。 |

### 用户选择器（1280×800）

![用户选择器弹层，展示搜索框的单层蓝色焦点环、选中用户的蓝色对勾及底部重置操作](/Users/shenggangshu/.gemini/antigravity/brain/072af621-e564-49c6-91c9-37b2ed4576b0/user-picker-popover.png)

### 日历选择器（1280×800）

![日历选择器弹层，展示月份与年份、翻月按钮、日期网格和 Clear、Today 操作](/Users/shenggangshu/.gemini/antigravity/brain/072af621-e564-49c6-91c9-37b2ed4576b0/calendar-picker-popover.png)
