# 提交者资料浮层验收报告

基线为 `origin/main` 的 `af5094f5`，功能分支为 `feature/profile-hovercard`。验收日期为 2026 年 11 月 29 日。

## 实现与审查

- 提交卡片与 UI Showcase 组合使用 `Popover triggerMode="hover"` 和纯展示组件 `ProfileCard`。`Popover` 负责悬停延迟、指针进入面板时保持展开、键盘访问和 Escape 焦点恢复，复用 `fitViewport` 约束面板边界。`ProfileCard` 复用 `AccountAvatar` 和主题令牌呈现状态、头像、名称、简介及元信息。
- 主作者和共同作者的姓名、头像分别触发对应资料。点击姓名或头像可筛选该作者参与的提交。缺少 `author_profiles` 时展示姓名、默认头像和仓库贡献信息。提交历史负责 API 字段映射及中英文文案。扩展资料由 API 响应提供，本次新增前端消费。
- 审查确认共享组件无业务取数依赖，元信息链接只接受 HTTP(S) 和可解析为 HTTP(S) 的相对路径。UI Showcase 提供可聚焦的示例。[设计系统第 7 节](../development/design-system/components.md#7-通用选择器与提交卡片规范)

## 验证结果

| 检查 | 结果 |
| --- | --- |
| `npm test` | 62 个测试文件，489 项测试通过。`ProfileCard.test.tsx`、`CommitCard.test.tsx`、`components.test.tsx`、`CommitHistory.test.tsx` 分别通过 1、7、29、7 项，其中新增 4 项 `Popover` 悬停模式测试。 |
| `npm run build` | TypeScript 和 Vite 生产构建成功。构建输出包含 500 kB 分块提示。 |
| `WEB_PORT=4178 npx playwright test e2e/repositories.pw.ts -g "commit history" --reporter=list` | Chromium 2 项通过。覆盖已有分组及筛选流程、独立资料触发、进入浮层、键盘访问链接、Escape 焦点恢复、共同作者筛选和 320px 边界。 |
| 临时 Playwright 截图脚本 | Chromium 141.0.7390.37，2 项通过。通过本地页面的 Files → Commit history 入口和 API 契约样本，验证完整资料。320px 下浮层边界为 x=8–312px、y=138.875–437.5px，页面 `scrollWidth` 为 320px。脚本已清理。 |

## 真实浏览器截图

截图使用 API 契约样本，随报告提交。

### 桌面浅色主题（1280×800）

![桌面提交历史浮层，显示状态、48px 头像、简介、地点、仓库贡献及团队和组织链接](profile-hovercard/profile-hovercard-desktop.png)

### 窄屏深色主题（320×720）

![320px 深色主题提交历史，浮层定位在作者上方并为左右各保留 8px](profile-hovercard/profile-hovercard-mobile-320.png)
