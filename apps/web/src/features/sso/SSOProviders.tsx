import { ChevronDown, Github, LockKeyhole } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { getEnabledProviders, type SSOProvider } from "../../shared/api/providers";
import { Alert, Button } from "../../shared/ui";
import "./SSOProviders.css";

const providerButton = "af-button af-button--secondary af-button--large";
const googleMark = new URL("./google-g.png", import.meta.url).href;

export function SSOProviders({ divider, legacyLabel, returnPath }: {
  divider: string;
  legacyLabel: string;
  returnPath?: string;
}) {
  const { t } = useTranslation("login");
  const [providers, setProviders] = useState<SSOProvider[]>([]);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const drawerId = useId();

  useEffect(() => {
    const controller = new AbortController();
    getEnabledProviders(controller.signal)
      .then((enabled) => {
        if (!controller.signal.aborted) setProviders(enabled);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  if (failed) return <Alert className="sso-discovery-status" status="warning">{t("providers.unavailable")}</Alert>;
  if (!providers.length) return null;

  const additionalProviders = providers.filter((provider) => "label" in provider);

  return (
    <>
      <div className="sso-divider">{divider}</div>
      <div className="sso-providers">
        {providers.filter((provider) => !("label" in provider)).map(({ id, loginUrl }) => (
          <a
            key={id}
            href={returnPath && id !== "oidc" ? `${loginUrl}?${new URLSearchParams({ return: returnPath })}` : loginUrl}
            className={providerButton}
          >
            {id === "google" && <img alt="" src={googleMark} width={18} height={18} />}
            {id === "github" && <Github aria-hidden="true" size={16} />}
            {id === "oidc" && <LockKeyhole aria-hidden="true" size={16} />}
            {id === "oidc" ? legacyLabel : t(`providers.${id}`)}
          </a>
        ))}
      </div>
      {additionalProviders.length > 0 && (
        <div className="sso-disclosure">
          <Button
            size="large"
            aria-controls={drawerId}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {t("providers.moreOidc")} <ChevronDown size={16} aria-hidden="true" />
          </Button>
          <div className="sso-drawer" id={drawerId} data-expanded={expanded} inert={!expanded}>
            <div>
              <div className="sso-providers">
                {additionalProviders.map(({ id, label, loginUrl }) => (
                  <a className={providerButton} href={loginUrl} key={id}>
                    <LockKeyhole aria-hidden="true" size={16} />
                    <span>{label}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
