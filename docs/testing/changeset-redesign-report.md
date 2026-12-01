# Changeset 重设计第二阶段验收报告

验收日期为 2026 年 11 月 30 日。验收范围覆盖计划第 4、5 节所列的 Changeset 列表、Changeset 与 PR 详情、交付演示隔离及回归测试。前端单测、生产构建和模拟 API 的 Chromium 回归通过。批准门禁已通过领域单测及 HTTP 集成测试。真实 PostgreSQL 联调受沙箱网络权限限制。[重设计计划](../plans/changeset-redesign.md)

## 变更文件与验收结果

| 范围 | 主要文件 | 验收结果 |
| --- | --- | --- |
| API 适配 | `apps/web/src/shared/api/identity.ts` | 支持 `closed`、`kind=all\|pr\|changeset`、`required_approvals` 和多评审记录。关闭与重开通过 `POST /changesets/{id}/state` 提交 `{ action }`。创建时可提交 `source_branch`。 |
| Changeset 列表 | `pages/changesets/ChangesetsPage.tsx`、`changeset-filters.ts`、`changeset-status.ts`、`ui/ChangesetTable.tsx` | PR / Changeset 徽标与 `source → base` 同屏展示。类型和状态进入 URL，由 API 筛选。PR 条目链接和行点击均进入仓库 PR 详情。创建表单可选仓库分支。 |
| Changeset 详情 | `pages/changesets/ChangesetDetailPage.tsx`、`ui/ChangesetGateChecklist.tsx` | Revision 表单从仓库分支和标签取值，评审表单从组织活跃成员取值。概览显示四项门禁与阻塞原因，关闭和重开需要确认，操作后焦点回到对应按钮。`Files` 比较默认分支提交和当前 Revision。 |
| PR 详情 | `pages/pulls/PullRequestDetailPage.tsx`、`pulls.css` | 侧栏列出当前 Revision 的评审人及其决策，显示已获批准数与所需数量。历史评审和评估默认折叠，可通过键盘展开。`Files` 可在 PR 基线与上一 Revision 间切换。 |
| 门禁与 Diff 复用 | `features/changesets/current-gates.ts`、`pages/repositories/RepositoryCommitDiff.tsx`、`pages/repositories/IssueCreateMetadata.tsx` | 两种详情页共用当前 Revision 的门禁投影及 Diff 展示。评审选择和 Issue 元数据共用活跃组织成员分页读取。 |
| 演示隔离与路由 | `features/delivery/DeliveryFlow.tsx`、`features/delivery/index.ts`、`pages/ui-showcase/index.tsx`、`app/{RouteElements,routes,navigation,navigation-labels}`、`shared/routing/paths.ts` | `DeliveryFlow` 从工作区入口移入 `/dev/ui` 的完整交付演示，页面明确标示浏览器本地模拟。路由、导航与测试同步更新。 [ADR-008](../architecture/decisions.md) · [前端开发规范](../development/frontend.md) |
| 双语与布局 | `locales/{en-US,zh-CN}/{changesets,common,navigation,pulls}.json`、`styles/index.css`、`pages/pulls/pulls.css` | 同步更新两种语言。沿用浅色与深色主题变量。列表与详情经过 320 px 深色中文场景的横向溢出检查。 |
| 回归测试 | `features/changesets/current-gates.test.ts`、列表与路由单测、`e2e/{changesets,business-flows,coordination,routing}.pw.ts`、`e2e/support/api-mocks.ts` | 增加当前 Revision 门禁、多评审、筛选与跳转、关闭与重开、Diff、键盘焦点以及窄屏场景覆盖。 |

表中前端源码路径相对于 `apps/web/src/`，E2E 路径相对于 `apps/web/`。

## 组件复用与代码审查

- 分支、标签及成员沿用共享 `Select`，列表搜索沿用 `SearchInput`，状态确认沿用 `ConfirmDialog`。PR 历史记录使用原生 `details` 和 `summary`。浏览器用例覆盖键盘进入 Files、展开历史记录、取消及确认状态变更后的焦点。
- `RepositoryCommitDiff` 使用现有仓库比较 API 与 `RepositoryDiffViewer`。请求以 Git commit SHA 为比较参数，响应必须匹配仓库及两端 SHA。组件提供加载、错误和重试状态。PR 基线继续使用原有 PR 比较视图。
- `currentChangesetGates` 按当前 Revision ID 筛选评估、证据和评审。前后端均要求当前 Revision 的最新评估通过，并且该 Revision 存在活跃证据。同一 Revision 的评估失败会阻止批准，重新评估通过后仍可使用该 Revision 上已有的活跃证据。过期或属于其他 Revision 的证据不计入门禁。批准按评审人去重，已有的驳回在该评审人重新作出批准决定前持续阻塞。旧 Revision 的记录进入历史区。前端批准按钮要求当前评估和证据，合并入口沿用服务端生命周期与既有 PR 合并策略。
- `DecideReview` 保留当前 Revision、待办状态和评审人校验。批准时按顺序复查最新评估与活跃证据，分别返回 `ErrEvaluationRequired` 或 `ErrEvidenceRequired`。失败的批准不修改评审或审计记录，仍可提交请求修改。领域单测和 HTTP 集成测试覆盖先分配评审、同一 Revision 评估失败、批准请求返回 409、重试通过且无新证据时批准成功的流程。
- 上次全量回归中的 SSO 取消回跳失败已在临时 Chromium 配置中单独复现。Playwright 路由拦截只处理 mock `303` 重定向链的首个 URL，临时配置依赖拦截服务 `/login`，因此回跳页面没有加载。`auth-sso.pw.ts` 的 mock 改用 `location.replace` 发起独立的页面导航，并断言完整回跳 URL、取消提示和深链接保留。Go 身份测试 `TestSSOCallbackCorrelatesBeforeHandlingDenial` 验证真实回调返回 `303` 和正确的 `Location`。此次修复仅涉及浏览器 mock。
- 严格 TypeScript 构建通过。新增界面复用现有主题变量，截图展示桌面浅色英文与 320 px 深色中文。标准浏览器用例同时检查选择器、状态说明与可访问交互。

## 实测记录

| 命令或范围 | 结果 |
| --- | --- |
| `cd apps/web && npm test` | 63 个测试文件，491 项通过，0 项失败。 |
| `cd apps/web && npm run build` | TypeScript 和 Vite 构建成功。Vite 报告大于 500 kB 的分块警告。 |
| 全量 Chromium，临时拦截配置 | 共 217 项，199 项通过，18 项跳过，0 项失败。 |
| `e2e/changesets.pw.ts` 与 `e2e/auth-sso.pw.ts`，同一配置 | 共 27 项通过（Changeset 21 项，SSO 6 项），0 项失败，0 项跳过。复验期间采集了 10 张 Changeset 与 PR 截图。 |
| `cd backend/api && go build ./cmd/server` | 构建成功。 |
| 后端 `go test -count=1 -json ./...`（指定 `DATABASE_URL`） | 按已结束的顶层用例统计，120 项通过，4 项跳过，121 项失败。其中 117 项无法连接测试数据库，4 项无法启动 `httptest` 监听。 |
| 后端 `go test -count=1 -json ./...`（未设置 `DATABASE_URL`） | 按已结束的顶层用例统计，124 项通过，117 项跳过，4 项因 `httptest` 无法监听而失败。 |
| 后端领域、HTTP 集成和 SSO 回调定向复验 | 21 项顶层用例通过，0 项失败，0 项跳过。 |

标准 Playwright 配置尝试启动 Vite 时，沙箱拒绝监听 `127.0.0.1:4173`，浏览器用例未启动。上表 Chromium 计数来自临时配置，通过请求拦截服务生产构建、测试页面及 mock API 响应。18 项跳过的用例需要真实测试环境。沙箱同时拒绝连接 `localhost:15439` 与 Docker socket，因此真实 PostgreSQL 联调未完成。Go 计数仅包含输出了通过、失败或跳过结果的顶层用例，测试进程因监听错误中止后未执行的用例不计入。

## 浏览器截图

截图为 Chromium 实际渲染结果，画面数据来自 Playwright Mock HTTP 响应。桌面截图宽 1280 px，窄屏截图尺寸为 320 × 1010 px。可在标准测试环境中用 `CHANGESET_SCREENSHOTS=1 npm run test:e2e -- e2e/changesets.pw.ts` 重新采集。

### 01 Changeset 列表、类型和分支

![Changeset 列表、类型筛选和源分支到目标分支](screenshots/changeset-redesign/01-changesets-list.png)

### 02 当前 Revision 的门禁清单

![Revision、Evaluation、Evidence、Review 门禁与评审阻塞原因](screenshots/changeset-redesign/02-gate-checklist.png)

### 03 Revision 分支与标签选择器

![展开的仓库分支与标签选择器](screenshots/changeset-redesign/03-revision-picker.png)

### 04 组织评审人选择器

![展开的组织成员选择器](screenshots/changeset-redesign/04-reviewer-picker.png)

### 05 Changeset 只读 Diff

![Files 标签页中的当前 Revision 与默认分支 Diff](screenshots/changeset-redesign/05-read-only-diff.png)

### 06 已关闭的 Changeset

![关闭状态、重开入口与门禁说明](screenshots/changeset-redesign/06-closed-changeset.png)

### 07 PR 多评审人状态

![当前评审人决策、批准计数及折叠的历史评审](screenshots/changeset-redesign/07-pr-reviewers.png)

### 08 PR 历史评估默认折叠

![当前 Revision 检查和折叠的历史评估](screenshots/changeset-redesign/08-pr-evaluation-history.png)

### 09 PR 与上一 Revision 比较

![Files 标签页切换到上一 Revision 后的只读 Diff](screenshots/changeset-redesign/09-pr-previous-revision.png)

### 10 320 px 深色中文布局

![320 像素宽的深色中文 Changeset 详情](screenshots/changeset-redesign/10-narrow-dark-zh.png)
