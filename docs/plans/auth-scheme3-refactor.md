# AgentForge 登录认证体系重构设计方案（方案 3 · 静谧流场与悬浮登录舱）

## 1. 目标与范围

基于原型方案 3（[03-obsidian-neural-field.html](../../design-demos/03-obsidian-neural-field.html)），对 `apps/web` 的登录认证体系进行统一重构，打通 **登录（`/login`）— 注册（`/register`）— 忘记密码（`/forgot-password`）** 完整闭环，并保持对现有 `auth-login.pw.ts`、`auth-registration.pw.ts`、`auth-sso.pw.ts` 等 E2E 契约与 `AGENTS.md` 规范的完全兼容。

## 2. 视觉与动态规范（方案 3）

- **空间与色彩**：
  - 深空玄武岩背景（`#050608`）+ 琥珀金（`#e2b86b`）与冷银（`#cfd8e3`）微光氛围层；在浅色主题 `[data-theme="light"]` 下保持可读对比度与令牌回退。
  - 居中悬浮磨砂玻璃登录舱（`max-width: 420px`，`backdrop-filter: blur(24px)`，1px 半透明描边与顶部微高光）。
  - 顶部呼吸式六边形 AgentForge 徽章（`AuthEmblem`）。
- **动态效果与无障碍**：
  - `AuthFlowCanvas`：轻量 2D 矢量流体粒子场（随鼠标微弱排斥涟漪）；当 `prefers-reduced-motion: reduce` 时自动停止动画并隐藏粒子更新。
  - 保留 `<main aria-labelledby="login-heading">` 上的 `::before` 环境光动画 `login-ambient-in`（受 `@media (prefers-reduced-motion: no-preference)` 控制，满足 `auth-login.pw.ts` 断言）。
  - 320px 窄屏下无横向滚动条（`document.documentElement.scrollWidth === 320`）。

## 3. 可复用组件规划

### 3.1 `apps/web/src/shared/ui` 或 `apps/web/src/features/auth/`
1. **`AuthShell`（认证统一外壳）**：
   - 统一承载 `AuthFlowCanvas`、氛围光晕、`AuthEmblem`、主标题/副标题、悬浮玻璃登录舱容器，以及底部切换链接槽位。
   - Props：`headingId`、`title`、`subtitle`、`children`、`footer`、`mainClassName`。
2. **`AuthFlowCanvas`（矢量流体背景画布）**：
   - 独立可复用组件，支持 `prefers-reduced-motion` 侦听与自动清理 `requestAnimationFrame`。
3. **`SSOProviders`（重构为单列纵向 + 可扩展 OIDC）**：
   - 保留 `/auth/providers` 发现机制与 `returnPath` 安全透传逻辑，**不破坏**现有 `auth-sso.pw.ts` 对 `google`、`github`、`oidc` 链接文本与顺序的断言。
   - **布局改为单列纵向**（`flex-direction: column`），GitHub 与 Google 均附带品牌 Logo（`Github` 图标与 `google-g.png`）。
   - **更多 OIDC 展开**：支持在存在额外 OIDC 提供商（或演示扩展列表）时提供可折叠抽屉（`aria-expanded`），平滑展开更多企业 OIDC 入口。

## 4. 页面与路由闭环

1. **登录页（`/login` -> `LoginPage.tsx`）**：
   - 默认展示「密码登录」视图（含邮箱、密码显隐切换、`忘记密码？` 链接至 `/forgot-password`、主提交按钮），以及可选「Passkey 密钥」演示切换 Tab（明确标注为本地预览/WebAuthn 演示，不伪造后端成功）。
   - 下方接入单列纵向 `SSOProviders`，底部提供前往 `/register` 的链接（保留精确文案 `Sign up` / `注册`）。
2. **注册页（`/register` -> `RegisterPage.tsx`）**：
   - 复用 `AuthShell` 视觉外壳与玻璃登录舱，保留现有邮箱格式校验、用户名、密码强度指示器、确认密码、`authAPI.registerUser` 调用与 `/login` 跳转链接，下方接入单列 `SSOProviders`。
3. **忘记密码页（`/forgot-password` -> `ForgotPasswordPage.tsx`）**：
   - 在 `apps/web/src/app/routes.tsx` 与 `RouteElements.tsx` 新增 `/forgot-password` 路由（无外壳兄弟路由，与 `/login`、`/register` 一致）。
   - 复用 `AuthShell` 外壳，提供邮箱校验、提交加载态、以及清晰标注为本地演示/Mock 的重置邮件发送成功反馈与「返回登录」链接（不假装真实邮件已发出）。

## 5. 国际化（`en-US` & `zh-CN`）

- 同步更新 `locales/en-US/login.json`、`locales/zh-CN/login.json`、`locales/en-US/register.json`、`locales/zh-CN/register.json`，并新增 `forgotPassword` 命名空间或键值（覆盖标题、副标题、表单标签、校验错误、演示提示、返回登录、Passkey Tab 与 OIDC 展开按钮文案）。
- 保留现有 E2E 依赖的英文/中文精确文案（如 `"Sign in to AgentForge"`, `"Email address"`, `"Password"`, `"Sign in"`, `"Don't have an account?"`, `"Sign up"`, `"Show password"`, `"Continue with GitHub"`, `"Continue with Google"`, `"SSO"` 等）。

## 6. 验收标准

1. `npm test`（Vitest 单元测试）全部通过，含新增组件/页面测试。
2. `npm run build`（TypeScript 严格检查 + Vite 构建）零错误。
3. Playwright E2E：`auth-login.pw.ts`、`auth-registration.pw.ts`、`auth-sso.pw.ts` 及新增 `/forgot-password` 闭环测试全部通过。
4. 产出真实浏览器截图（`/login`、`/register`、`/forgot-password`、320px 窄屏）与中文验收报告。
