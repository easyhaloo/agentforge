import { authPagePath, authReturnPath } from "../../shared/routing";
import { Navigate, Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useState, useEffect, type FormEvent } from "react";
import { Alert, Button, Input, PasswordInput } from "../../shared/ui";
import { authAPI, APIError } from "../../shared/api/identity";
import { SSOProviders } from "../../features/sso/SSOProviders";
import { AuthShell } from "../../features/auth/AuthShell";
import { isValidAuthEmail } from "../../features/auth/email-validation";
import "./RegisterPage.css";

type AuthCheckState = "checking" | "authenticated" | "unauthenticated";
type PasswordStrength = "weak" | "medium" | "strong";

function getPasswordStrength(password: string): PasswordStrength {
  if (password.length < 8) return "weak";

  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^a-zA-Z0-9]/.test(password);

  const criteriaCount = [hasLower, hasUpper, hasNumber, hasSpecial].filter(Boolean).length;

  if (password.length >= 12 && criteriaCount >= 3) return "strong";
  if (password.length >= 8 && criteriaCount >= 2) return "medium";
  return "weak";
}

export function RegisterPage() {
  const { t } = useTranslation("register");
  const [searchParams] = useSearchParams();
  const [authState, setAuthState] = useState<AuthCheckState>("unauthenticated");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [registerSuccess, setRegisterSuccess] = useState(false);
  const passwordStrength = getPasswordStrength(password);

  // Check if user is already authenticated
  useEffect(() => {
    fetch("/api/v1/me", { credentials: "include" })
      .then((res) => {
        if (res.ok) {
          setAuthState("authenticated");
        } else {
          setAuthState("unauthenticated");
        }
      })
      .catch(() => {
        setAuthState("unauthenticated");
      });
  }, []);

  const returnPath = authReturnPath(searchParams.get("return"));
  if (authState === "authenticated" || registerSuccess) {
    return <Navigate to={returnPath ?? "/orgs/current/changesets"} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");

    // Client-side validation
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError(t("errors.emailRequired"));
      return;
    }

    if (!isValidAuthEmail(trimmedEmail)) {
      setError(t("errors.emailInvalid"));
      return;
    }

    if (!displayName.trim()) {
      setError(t("errors.nameRequired"));
      return;
    }

    if (!password) {
      setError(t("errors.passwordRequired"));
      return;
    }

    if (password.length < 8) {
      setError(t("errors.passwordWeak"));
      return;
    }

    if (password !== confirmPassword) {
      setError(t("errors.passwordMismatch"));
      return;
    }

    setLoading(true);
    try {
      await authAPI.registerUser(trimmedEmail, password, displayName.trim());
      setRegisterSuccess(true);
    } catch (err) {
      if (err instanceof APIError) {
        if (err.status === 409) {
          setError(t("errors.emailExists"));
        } else {
          setError(t("errors.generic"));
        }
      } else if (err instanceof TypeError) {
        setError(t("errors.networkError"));
      } else {
        setError(t("errors.generic"));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      headingId="register-heading"
      title={t("title")}
      subtitle={t("tagline")}
      footer={<>{t("hasAccount")} <Link to={authPagePath("login", returnPath)}>{t("signInLink")}</Link></>}
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <Input
          type="email"
          name="email"
          label={t("email")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
        />

        <Input
          type="text"
          name="displayName"
          label={t("displayName")}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          autoComplete="name"
        />

        <div className="password-field-group">
          <PasswordInput
            name="password"
            label={t("password")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          {password && (
            <div className={`password-strength password-strength--${passwordStrength}`} role="status">
              <div className="password-strength__bar" />
              <span className="password-strength__label">
                {t(`passwordStrength.${passwordStrength}`)}
              </span>
            </div>
          )}
        </div>

        <PasswordInput
          name="confirmPassword"
          label={t("confirmPassword")}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          autoComplete="new-password"
        />

        {error && <Alert status="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="large" loading={loading}>
          {t("createButton")}
        </Button>
      </form>
      <SSOProviders divider={t("orDivider")} legacyLabel={t("ssoButton")} returnPath={returnPath} />
    </AuthShell>
  );
}
