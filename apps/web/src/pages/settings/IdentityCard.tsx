import { Octicon } from "../../shared/ui/components/Octicon";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Identity } from "../../shared/api/identities";
import { useDateFormatting } from "../../shared/i18n/format";
import { Button, ConfirmDialog } from "../../shared/ui/components";

export interface IdentityCardProps {
  identity: Identity;
  onChangePassword?: () => void;
  onUnlink?: (id: string) => void;
  isOnly: boolean;
}

export function IdentityCard({ identity, onChangePassword, onUnlink, isOnly }: IdentityCardProps) {
  const { t } = useTranslation("settings");
  const { formatDate } = useDateFormatting();
  const [confirmUnlinkOpen, setConfirmUnlinkOpen] = useState(false);

  const isPlatformPassword = identity.issuer === "platform:internal";
  const formattedDate = formatDate(identity.created_at);

  const handleUnlink = () => {
    if (!isOnly && onUnlink) {
      setConfirmUnlinkOpen(true);
    }
  };

  const confirmUnlink = () => {
    if (onUnlink) {
      onUnlink(identity.id);
    }
    setConfirmUnlinkOpen(false);
  };

  return (
    <>
      <div className="identity-card">
        <div className="identity-card__icon">
          <Octicon name={isPlatformPassword ? "lock" : "clock"} size={20} />
        </div>
        <div className="identity-card__content">
          <div className="identity-card__header">
            <h3 className="identity-card__title">
              {identity.provider_display || t("identities.platformPassword")}
            </h3>
            {identity.email && (
              <p className="identity-card__email">{identity.email}</p>
            )}
          </div>
          <p className="identity-card__meta">
            {t("identities.connectedAt")}: {formattedDate}
          </p>
        </div>
        <div className="identity-card__actions">
          {isPlatformPassword && onChangePassword && (
            <Button
              variant="secondary"
              onClick={onChangePassword}
            >
              {t("identities.changePassword")}
            </Button>
          )}
          {!isPlatformPassword && onUnlink && (
            <Button
              variant="danger"
              onClick={handleUnlink}
              disabled={isOnly}
              title={isOnly ? t("identities.cannotUnlinkLast") : undefined}
              aria-label={isOnly ? t("identities.cannotUnlinkLast") : t("identities.unlink")}
            >
              {t("identities.unlink")}
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmUnlinkOpen}
        title={t("identities.unlinkConfirm")}
        description={t("identities.unlinkDescription", { provider: identity.provider_display })}
        confirmText={t("identities.unlink")}
        danger
        onCancel={() => setConfirmUnlinkOpen(false)}
        onConfirm={confirmUnlink}
      />
    </>
  );
}
