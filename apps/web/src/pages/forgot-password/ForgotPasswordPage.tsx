import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AuthShell } from "../../features/auth/AuthShell";
import { isValidAuthEmail } from "../../features/auth/email-validation";
import { authPagePath } from "../../shared/routing";
import { Alert, Button, Input } from "../../shared/ui";

export function ForgotPasswordPage() {
  const { t } = useTranslation("forgotPassword");
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<"emailRequired" | "emailInvalid">();
  const [status, setStatus] = useState<"editing" | "submitting" | "complete">("editing");
  const loading = status === "submitting";

  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setStatus("complete"), 400);
    return () => window.clearTimeout(timer);
  }, [loading]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (status !== "editing") return;
    const address = email.trim();
    if (!address || !isValidAuthEmail(address)) {
      setError(address ? "emailInvalid" : "emailRequired");
      return;
    }
    setError(undefined);
    setStatus("submitting");
  }

  return (
    <AuthShell
      headingId="forgot-password-heading"
      title={t("title")}
      subtitle={t("subtitle")}
      footer={<Link to={authPagePath("login", searchParams.get("return"))}>{t("backToLogin")}</Link>}
    >
      {status === "complete" ? (
        <Alert status="success">{t("success")}</Alert>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <p className="auth-demo-note">{t("demo")}</p>
          <Input
            type="email"
            name="email"
            label={t("email")}
            autoComplete="email"
            required
            disabled={loading}
            error={error ? t(`errors.${error}`) : undefined}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(undefined);
            }}
          />
          <Button type="submit" variant="primary" size="large" loading={loading}>
            {loading ? t("loading") : t("submit")}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
