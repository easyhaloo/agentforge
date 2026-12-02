import { Octicon } from "../../../shared/ui/components/Octicon";
import { useTranslation } from "react-i18next";

export function DeliveryFlowFooter() {
  const { t } = useTranslation("common");
  return <div className="flow-bottom-note"><Octicon name="check-circle" size={14} />
    {t("delivery.footer.hint")}
  </div>;
}
