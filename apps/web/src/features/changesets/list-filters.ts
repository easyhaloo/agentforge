import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { changesetSorts, listActiveOrganizationMembers, type ChangesetSort, type OrganizationMember } from "../../shared/api/identity";

export function readChangesetSort(value: string | undefined): ChangesetSort | undefined {
  return changesetSorts.find(sort => sort === value);
}

export function useChangesetSortOptions() {
  const { t } = useTranslation("common");
  return [
    { value: "updated-desc", label: t("listSearch.recentlyUpdated") },
    { value: "created-desc", label: t("listSearch.newest") },
    { value: "created-asc", label: t("listSearch.oldest") },
  ];
}

export function useChangesetPeople(organizationID: string) {
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  useEffect(() => {
    let active = true;
    setMembers([]);
    void listActiveOrganizationMembers(organizationID).then(items => {
      if (active) setMembers(items);
    }, () => { /* Exact IDs remain available through the query. */ });
    return () => { active = false; };
  }, [organizationID]);
  return members.map(member => ({ value: member.user_id, label: member.display_name || member.user_id }));
}
