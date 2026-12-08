import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useParams } from "react-router-dom";
import { Octicon } from "../../shared/ui/components/Octicon";
import { useTranslation } from "react-i18next";
import { changesetAPI, listActiveOrganizationMembers, repositoryPreviewAPI, type OrganizationMember, type OrganizationSummary, type RepositoryPreviewRefs, type StoredChangeset } from "../../shared/api/identity";
import { APIError, translateError } from "../../shared/api/errors";
import { useDateFormatting } from "../../shared/i18n/format";
import { changesetPath, changesetTabs, organizationHandle, webIDEPath, type ChangesetTab } from "../../shared/routing";
import { Button, Label, Input, Modal, Select } from "../../shared/ui";
import { auditEntryLabel, changesetReviewRefusal, changesetStatusVariant, changesetStatusLabel, reviewStatusLabel } from "./changeset-status";
import { currentChangesetGates } from "../../features/changesets/current-gates";
import { RepositoryCommitDiff } from "../repositories/RepositoryCommitDiff";
import { createRestriction } from "./changeset-creation";
import { IssueMarkdown } from "../repositories/IssueMarkdown";
import { TargetFiles, TargetMatrix, TargetRevisions } from "./ui/ChangesetTargets";
import { ChangesetTargetMerge } from "./ui/ChangesetTargetMerge";
import { ChangesetGateChecklist } from "./ui/ChangesetGateChecklist";

type Props = {
  organization: OrganizationSummary;
  accountUserID: string;
  changesetID: string;
  tab: ChangesetTab;
  onNotify: (message: string) => void;
};

/**
 * The shared `Button` renders a real button element, so a link that looks like a button carries the
 * button classes itself. They are the classes the shared button would have rendered.
 */
const webIDELinkClasses = "af-button af-button--secondary af-button--middle button secondary";

/** The entry point into the WebIDE for the files of a changeset at its current revision. */
function WebIDELink({ handle, changeset, revision }: {
  handle: string;
  changeset: StoredChangeset["changeset"];
  revision: StoredChangeset["changeset"]["revisions"][number];
}) {
  const { t } = useTranslation();
  const primary = changeset.targets?.[0];
  const commit = primary ? revision.targets?.find(pin => pin.repository === primary.repository)?.commit_sha : revision.commit_sha;
  if (!commit) return null;
  return <Link
    className={webIDELinkClasses}
    to={webIDEPath(handle, { repository: primary?.repository ?? changeset.repository, commit, changeset: primary ? undefined : changeset.id })}
  >
    <Octicon name="code" size={14}/> {t("changesets:detail.viewFilesInWebIDE")}
  </Link>;
}

/**
 * The changeset detail page. Every part of the lifecycle is a route, so each one can be linked to.
 * The server owns the status and the merge gate, so the buttons follow the status it reports
 * instead of deriving the lifecycle in the browser (ADR-003).
 */
export function ChangesetDetailPage({ organization, accountUserID, changesetID, tab, onNotify }: Props) {
  const { t } = useTranslation();
  const { formatDateTime } = useDateFormatting();
  const { org } = useParams();
  const handle = org || organizationHandle(organization);
  const [item, setItem] = useState<StoredChangeset | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revisionRef, setRevisionRef] = useState("");
  const [reviewerID, setReviewerID] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [targetRef, setTargetRef] = useState("main");
  const [decisionComment, setDecisionComment] = useState("");
  const [refs, setRefs] = useState<RepositoryPreviewRefs>();
  const [members, setMembers] = useState<OrganizationMember[]>();
  const [optionsError, setOptionsError] = useState("");
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [confirmState, setConfirmState] = useState<"close" | "reopen">();
  const repository = item?.changeset.repository;
  const canWrite = !createRestriction(organization);
  const targets = item?.changeset.targets;
  const needsRefs = !targets?.length && ((tab === "files" && !!item?.changeset.revisions.length && !item.changeset.pull_request) || (tab === "revisions" && canWrite && item?.status !== "closed" && item?.status !== "merged"));

  useEffect(() => {
    if (!repository || !needsRefs) return;
    let live = true;
    void repositoryPreviewAPI.refs(organization.id, repository).then(result => {
      if (live) setRefs(result);
    }, cause => {
      if (live) setOptionsError(translateError(cause, t, "changesets:errors.refsFailed"));
    });
    return () => { live = false; };
  }, [organization.id, repository, needsRefs, optionsAttempt, t]);

  useEffect(() => {
    if (tab !== "review" || !canWrite) return;
    let live = true;
    void listActiveOrganizationMembers(organization.id).then(result => {
      if (live) setMembers(result);
    }, cause => {
      if (live) setOptionsError(translateError(cause, t, "changesets:errors.membersFailed"));
    });
    return () => { live = false; };
  }, [tab, canWrite, organization.id, optionsAttempt, t]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      setItem(await changesetAPI.get(organization.id, changesetID));
    } catch (cause) {
      setItem(null);
      setError(translateError(cause, t, "changesets:errors.detailLoadFailed"));
    } finally { setLoading(false); }
  }, [organization.id, changesetID, t]);
  useEffect(() => { void load(); }, [load]);

  const run = async (action: () => Promise<StoredChangeset>, message: string) => {
    setBusy(true); setError("");
    try {
      setItem(await action());
      onNotify(message);
      return true;
    } catch (cause) {
      // The server explains why it refused (409 "revision is not current", 409 "Review already approved").
      const message = translateError(cause, t, "changesets:errors.operationFailed");
      const detail = cause instanceof APIError && cause.status === 409 ? cause.detail?.split(/[\s:]+/) : undefined;
      const failed = targets?.find(target => detail?.includes(target.repository));
      setError(failed ? `${failed.repository} · ${message}` : message);
      return false;
    } finally { setBusy(false); }
  };

  if (loading) return <section className="changeset-detail card"><div className="org-loading">{t("changesets:detail.loading")}</div></section>;
  if (!item) return <section className="changeset-detail card">
    <div className="org-error" role="alert">{error || t("changesets:errors.detailLoadFailed")}</div>
  </section>;

  const changeset = item.changeset;
  const { revision, evaluation, evidence, reviews } = currentChangesetGates(changeset);
  const terminal = item.status === "closed" || item.status === "merged";
  const canAddRevision = canWrite && !terminal;
  const canEvaluate = canAddRevision && !!revision;
  const description = changeset.description || changeset.pull_request?.description;
  const draft = changeset.draft || changeset.pull_request?.draft;
  const canAssignReview = canAddRevision && !draft
    && ["review_required", "in_review", "changes_requested"].includes(item.status);
  const canMerge = canWrite && !draft && item.status === "ready_to_merge";
  const canManage = canWrite && item.status !== "merged"
    && (changeset.created_by === accountUserID || ["owner", "admin"].includes(organization.role));
  const stateAction = item.status === "closed" ? "reopen" : "close";
  const refOptions = refs?.items.filter(ref => !changeset.pull_request
    || (ref.kind === "branch" && ref.name === changeset.pull_request.source_branch)).map(ref => ({
      value: changeset.pull_request ? ref.name : `refs/${ref.kind === "branch" ? "heads" : "tags"}/${ref.name}`,
      label: t(`changesets:detail.refKind.${ref.kind}`, { name: ref.name }),
    })) ?? [];
  const reviewerOptions = members?.filter(member => member.user_id !== changeset.created_by && member.role !== "viewer"
    && !reviews.some(review => review.reviewer === member.user_id && review.status === "approved"))
    .map(member => ({ value: member.user_id, label: member.display_name || member.user_id })) ?? [];
  const ownReview = reviews.find(review => review.reviewer === accountUserID && review.status === "pending");
  const canApprove = evaluation?.status === "passed" && evidence.length > 0;
  const diffBase = changeset.pull_request ? revision?.base_sha : refs?.resolved_commit_sha;
  const optionsLoading = (needsRefs && tab === "revisions" && canAddRevision && !refs)
    || (tab === "review" && canAssignReview && !members)
    || (needsRefs && tab === "files" && !!revision && !refs);

  return <>
    <nav className="changeset-tabs" aria-label={t("changesets:detail.sectionsAriaLabel")}>
      {changesetTabs.map(name => <NavLink key={name} to={changesetPath(handle, changeset.id, name)} end={name === "overview"} className={({ isActive }) => `changeset-tab${isActive ? " is-active" : ""}`}>{t(`changesets:tabs.${name}`)}</NavLink>)}
    </nav>
    <section className="changeset-detail card">
      <div className="changeset-detail__head">
        <div>
          <h3>{changeset.title}</h3>
          <p>{t("changesets:detail.createdBy", { repository: changeset.repository, actor: changeset.created_by })}</p>
        </div>
        <div className="changeset-detail__state">
          <Label variant={changesetStatusVariant(item.status)}>{changesetStatusLabel(item.status, t)}</Label>
          {canManage && !terminal && changeset.draft && <Button disabled={busy} onClick={() => void run(
            () => changesetAPI.updateState(organization.id, changeset.id, "ready"), t("changesets:targetDetail.readyDone"),
          )}>{t("changesets:targetDetail.markReady")}</Button>}
          {canManage && <Button onClick={() => { setError(""); setConfirmState(stateAction); }} disabled={busy && !confirmState}>{t(`changesets:state.${stateAction}`)}</Button>}
        </div>
      </div>
      {error && !confirmState && <div className="org-error" role="alert">{error}</div>}
      {tab === "overview" && <>
        {description && <IssueMarkdown content={description}
          organizationID={organization.id} handle={handle} repository={changeset.repository}/>}
        {!!targets?.length && <TargetMatrix targets={targets} revision={revision} merge={changeset.merge}/>}
        <ChangesetGateChecklist item={item} handle={handle}/>
        {revision && <div className="org-actions">
          <WebIDELink handle={handle} changeset={changeset} revision={revision}/>
        </div>}
        {changeset.audit.length > 0 && <div className="changeset-audit"><h4>{t("changesets:detail.auditTitle")}</h4>{changeset.audit.slice().reverse().map(event => <div key={event.sequence}><span>{auditEntryLabel(event.operation, event.outcome, t)}</span><small>{t("changesets:detail.auditEntry", { actor: event.actor, at: formatDateTime(event.at) })}</small></div>)}</div>}
      </>}
      {optionsError && <div className="org-error" role="alert">{optionsError} <Button onClick={() => {
        setOptionsError(""); setOptionsAttempt(attempt => attempt + 1);
      }}>{t("common:actions.retry")}</Button></div>}
      {optionsLoading && !optionsError && <p role="status">{t("common:status.loading")}</p>}
      {tab === "revisions" && !!targets?.length && <TargetRevisions targets={targets} revisions={changeset.revisions} disabled={!canAddRevision || busy}
        onRefresh={rows => void run(() => changesetAPI.addRevision(organization.id, changeset.id,
          rows.map(row => ({ repository: row.repository, ref: row.source_branch }))), t("changesets:notify.revisionResolved"))}/>}
      {tab === "revisions" && !targets?.length && <>
        <div className="changeset-workflow">
          <form onSubmit={async event => {
            event.preventDefault();
            if (!canAddRevision || busy || !refOptions.some(option => option.value === revisionRef)) return;
            if (await run(() => changesetAPI.addRevision(organization.id, changeset.id, revisionRef), t("changesets:notify.revisionResolved"))) setRevisionRef("");
          }}>
            <Select label={t("changesets:detail.resolveRefLabel")} placeholder={t("changesets:detail.refPlaceholder")}
              value={revisionRef} onChange={event => setRevisionRef(event.target.value)} options={refOptions}
              disabled={busy || !canAddRevision || !refOptions.length}/>
            {canAddRevision && refs && !refOptions.length && <p className="changeset-hint">{t("changesets:detail.noRefs")}</p>}
            <Button className="button secondary" type="submit" disabled={busy || !canAddRevision || !revisionRef}>{t("changesets:detail.addRevisionButton")}</Button>
          </form>
          <div><label><Octicon name="git-branch" size={14}/> {t("changesets:detail.revisionsTitle")}</label><p>{changeset.revisions.length ? changeset.revisions.map(entry => `${entry.ref} · ${entry.commit_sha}`).join(", ") : t("changesets:detail.noRevision")}</p><Label variant={revision ? "accent" : "default"}>{revision ? t("changesets:detail.currentRevisionBadge") : t("changesets:detail.resolveRefToStart")}</Label></div>
        </div>
      </>}
      {tab === "evaluation" && <>
        <div className="changeset-workflow">
          <div><label><Octicon name="play" size={14}/> {t("changesets:detail.evaluationTitle")}</label><p>{evaluation ? evaluation.summary : t("changesets:detail.evaluationEmpty")}</p><Button className="button secondary" disabled={busy || !canEvaluate} onClick={() => void run(() => changesetAPI.evaluate(organization.id, changeset.id), t("changesets:notify.evaluationCompleted"))}>{t("changesets:detail.runEvaluationButton")}</Button></div>
          <div><label><Octicon name="file-check" size={14}/> {t("changesets:detail.evidenceTitle")}</label><p>{evidence.length ? evidence.map(value => value.sha256 || value.uri).join(", ") : t("changesets:detail.evidencePending")}</p><Label variant={evidence.length ? "success" : "attention"}>{evidence.length ? t("changesets:detail.evidenceVerified") : t("changesets:detail.evidenceAwaiting")}</Label></div>
        </div>
      </>}
      {tab === "review" && <>
        <div className="changeset-workflow">
          <form onSubmit={async event => {
            event.preventDefault();
            if (!canAssignReview || busy || !reviewerOptions.some(option => option.value === reviewerID)) return;
            if (await run(() => changesetAPI.assignReview(organization.id, changeset.id, reviewerID, reviewComment), t("changesets:notify.reviewAssigned"))) {
              setReviewerID(""); setReviewComment("");
            }
          }}>
            <Select label={t("changesets:detail.assignReviewLabel")} placeholder={t("changesets:detail.reviewerPlaceholder")}
              value={reviewerID} onChange={event => setReviewerID(event.target.value)} options={reviewerOptions}
              disabled={busy || !canAssignReview || !reviewerOptions.length}/>
            <Input label={t("changesets:detail.reviewCommentPlaceholder")} disabled={!canAssignReview || busy}
              value={reviewComment} onChange={event => setReviewComment(event.target.value)}/>
            <Button className="button secondary" type="submit" disabled={busy || !canAssignReview || !reviewerID}>{t("changesets:detail.assignReviewButton")}</Button>
            {!canAssignReview && <p className="changeset-hint">{changesetReviewRefusal(item.status, t)}</p>}
            {canAssignReview && members && !reviewerOptions.length && <p className="changeset-hint">{t("changesets:detail.noEligibleReviewers")}</p>}
          </form>
          <div>
            <label><Octicon name="shield-check" size={14}/> {t("changesets:detail.reviewDecisionTitle")}</label>
            {reviews.length ? <ul>{reviews.map(review => <li key={review.id}>
              {t("changesets:detail.reviewAssigned", { reviewer: members?.find(member => member.user_id === review.reviewer)?.display_name || review.reviewer, status: reviewStatusLabel(review.status, t) })}
              {review.comment && ` · ${review.comment}`}
            </li>)}</ul> : <p>{t("changesets:detail.noReviewAssigned")}</p>}
            {canAddRevision && !draft && ownReview && <>
              <Input label={t("changesets:detail.decisionPlaceholder")} value={decisionComment} onChange={event => setDecisionComment(event.target.value)}/>
              <div className="org-actions">
                <Button disabled={busy || !canApprove} onClick={() => void run(() => changesetAPI.decideReview(organization.id, changeset.id, ownReview.id, true, decisionComment), t("changesets:notify.reviewApproved"))}>{t("changesets:detail.approveButton")}</Button>
                <Button disabled={busy} onClick={() => void run(() => changesetAPI.decideReview(organization.id, changeset.id, ownReview.id, false, decisionComment), t("changesets:notify.changesRequested"))}>{t("changesets:detail.requestChangesButton")}</Button>
              </div>
              {!canApprove && <p className="changeset-hint">{t("changesets:gate.reviewNeedsEvidence")}</p>}
            </>}
          </div>
        </div>
        {revision && <div className="org-actions">
          <WebIDELink handle={handle} changeset={changeset} revision={revision}/>
        </div>}
      </>}
      {tab === "files" && !!targets?.length && (revision
        ? <TargetFiles key={revision.id} org={organization.id} id={changeset.id} targets={targets} revision={revision}/>
        : <p>{t("changesets:detail.noRevision")}</p>)}
      {tab === "files" && !targets?.length && (revision && diffBase
        ? <section className="changeset-diff" aria-label={t("changesets:tabs.files")}>
          <p className="changeset-hint">{t("changesets:detail.diffBase", { base: changeset.pull_request?.base_branch || refs?.default_branch, sha: diffBase.slice(0, 12) })}</p>
          <RepositoryCommitDiff organizationID={organization.id} repository={changeset.repository} base={diffBase} head={revision.commit_sha}/>
        </section>
        : !optionsLoading && <p className="changeset-hint">{t(revision ? "changesets:detail.noDiffBase" : "changesets:detail.noRevision")}</p>)}
      {tab === "merge" && !!targets?.length && <ChangesetTargetMerge key={`${revision?.id}:${item.version}:${canWrite}`} org={organization.id} targets={targets} revision={revision}
        merge={changeset.merge} previewAllowed={canWrite && !terminal} canMerge={canMerge} busy={busy}
        onMerge={() => run(() => changesetAPI.merge(organization.id, changeset.id), t("changesets:notify.mergeCompleted"))}/>}
      {tab === "merge" && !targets?.length && <>
        <div className="changeset-workflow">
          <form onSubmit={event => { event.preventDefault(); if (!canMerge || busy) return; void run(() => changesetAPI.merge(organization.id, changeset.id, targetRef), t("changesets:notify.mergeCompleted")); }}>
            <div><label><Octicon name="git-merge" size={14}/> {t("changesets:detail.mergeTargetLabel")}</label><Input required value={targetRef} onChange={event => setTargetRef(event.target.value)} placeholder="main"/></div>
            <Button className="button primary" type="submit" disabled={busy || !canMerge}>{t("changesets:detail.mergeButton")}</Button>
          </form>
        </div>
        {changeset.merge && <div className="changeset-merge-result"><Octicon name="check-circle" size={15}/> {t("changesets:detail.mergedAs", { commit: changeset.merge.commit_sha, ref: changeset.merge.target_ref })}</div>}
      </>}
      <Modal open={!!confirmState} title={t(`changesets:state.${stateAction}`)} okText={t(`changesets:state.${stateAction}`)}
        onCancel={() => setConfirmState(undefined)} confirmLoading={busy}
        onOk={async () => {
          if (confirmState && canManage && !busy && await run(() => changesetAPI.updateState(organization.id, changeset.id, confirmState), t(`changesets:state.${confirmState}Done`))) setConfirmState(undefined);
        }}>
        <p>{t(`changesets:state.${stateAction}Confirm`)}</p>
        {error && <p role="alert">{error}</p>}
      </Modal>
    </section>
  </>;
}
