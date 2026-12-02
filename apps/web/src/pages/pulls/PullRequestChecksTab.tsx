import { Octicon } from "../../shared/ui/components/Octicon";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, CheckRunStatusIcon, CheckRunTime } from "../../shared/ui";
import type { CommitCheckRun, PullRequestRequiredWorkflows, StoredChangeset } from "../../shared/api/identity";
import { translateError } from "../../shared/api/errors";
import { pipelines } from "../../shared/api/pipelines";

type WorkflowRowsProps = {
  requiredWorkflows: PullRequestRequiredWorkflows["checks"];
  runs: readonly CommitCheckRun[];
  runHref: (runID: string) => string;
  rerunOrganization?: string;
};

type Props = WorkflowRowsProps & {
  onEvaluate: () => void;
  canEvaluate: boolean;
  activeRevision?: StoredChangeset["changeset"]["revisions"][number];
  activeEvaluation?: StoredChangeset["changeset"]["evaluations"][number];
  activeEvidence: StoredChangeset["changeset"]["evidence"];
  workflowStatus?: string;
  onRetryWorkflows?: () => void;
};

function WorkflowRow({ name, status, state, required, run, runHref, onRerun, busy, error, newRunID }: {
  name: string;
  status: string;
  state: string;
  required?: boolean;
  run?: { id: string; status?: string; createdAt?: string; completedAt?: string };
  runHref: WorkflowRowsProps["runHref"];
  onRerun?: (runID: string) => void;
  busy: boolean;
  error?: string;
  newRunID?: string;
}) {
  const { t } = useTranslation(["common", "pulls"]);

  return <li className="pull-workflow-row">
    {state === "behind" || state === "source_moved" ? <Octicon name="alert" size={16} className="checks-required"/>
      : <CheckRunStatusIcon status={state}/>}
    <div className="pull-workflow-description">
      <div><strong>{name}</strong>{required && <span className="pull-workflow-required">{t("pulls:requiredWorkflows.required")}</span>}</div>
      <div className="pull-workflow-meta"><span>{status}</span><CheckRunTime createdAt={run?.createdAt} completedAt={run?.completedAt}/></div>
    </div>
    {run && <div className="pull-workflow-actions">
      <Link to={runHref(run.id)} aria-label={t("common:commitBar.detailsFor", { name })}>{t("common:commitBar.details")}</Link>
      {onRerun && run.status && run.status !== "queued" && run.status !== "running" &&
        <Button aria-disabled={busy} onClick={() => onRerun(run.id)}>{t("pulls:requiredWorkflows.rerun")}</Button>}
    </div>}
    {error && <p role="alert" className="org-error">{error}</p>}
    {newRunID && <div role="status" className="pull-rerun-result">
      <Link to={runHref(newRunID)}>{t("pulls:requiredWorkflows.viewNewRun")}</Link>
    </div>}
  </li>;
}

export function PullRequestWorkflowRows({ requiredWorkflows, runs, runHref, rerunOrganization }: WorkflowRowsProps) {
  const { t } = useTranslation(["pulls", "pipelines"]);
  const [activeRunID, setActiveRunID] = useState<string>();
  const [rerunResult, setRerunResult] = useState<{ runID: string; error?: string; newRunID?: string }>();
  async function rerun(runID: string) {
    if (activeRunID || !rerunOrganization) return;
    setActiveRunID(runID);
    setRerunResult(undefined);
    try {
      const next = await pipelines.rerun(rerunOrganization, runID);
      setRerunResult({ runID, newRunID: next.id });
    } catch (cause) {
      setRerunResult({ runID, error: translateError(cause, t, "pulls:requiredWorkflows.rerunFailed") });
    } finally {
      setActiveRunID(undefined);
    }
  }

  function rerunProps(runID?: string) {
    return {
      onRerun: rerunOrganization ? rerun : undefined,
      busy: !!activeRunID,
      ...(rerunResult && rerunResult.runID === runID ? rerunResult : undefined),
    };
  }

  return <>
    {requiredWorkflows.length > 0 && <ul className="pull-workflow-list">
      {requiredWorkflows.map(check => <WorkflowRow key={`${check.pipeline_id}/${check.run_id ?? ""}`}
        name={check.name} status={t(`pulls:requiredWorkflows.status.${check.status}`)} required
        state={check.status}
        run={check.run_id ? { id: check.run_id, status: check.run_status, createdAt: check.created_at, completedAt: check.completed_at } : undefined}
        runHref={runHref} {...rerunProps(check.run_id)}/>)}
    </ul>}
    {runs.length > 0 && <section className="pull-all-checks">
      <h4>{t("pulls:requiredWorkflows.allRuns")}</h4>
      <ul className="pull-workflow-list">
        {runs.map(run => <WorkflowRow key={run.run_id} name={run.name} required={run.required}
          status={t(`pipelines:${run.status}`)} state={run.status}
          run={{ id: run.run_id, status: run.status, createdAt: run.created_at, completedAt: run.completed_at }}
          runHref={runHref} {...rerunProps(run.run_id)}/>)}
      </ul>
    </section>}
  </>;
}

export function PullRequestChecksTab({ activeRevision, activeEvaluation, activeEvidence, onEvaluate, canEvaluate,
  requiredWorkflows, runs, runHref, rerunOrganization, workflowStatus, onRetryWorkflows }: Props) {
  const { t } = useTranslation(["pulls", "changesets"]);

  const hasChecks = !!activeEvaluation;
  const allPassed = activeEvaluation?.status === "passed";
  const someFailed = activeEvaluation?.status === "failed";

  let statusIcon = <Octicon name="clock" size={20}/>;
  let statusText = t("pulls:checks.pending");
  let statusClass = "checks-pending";

  if (someFailed) {
    statusIcon = <Octicon name="x-circle" size={20}/>;
    statusText = t("pulls:checks.failed");
    statusClass = "checks-failed";
  } else if (allPassed && activeEvidence.length > 0) {
    statusIcon = <Octicon name="check-circle" size={20}/>;
    statusText = t("pulls:checks.passed");
    statusClass = "checks-passed";
  } else if (activeEvaluation && activeEvidence.length === 0) {
    statusIcon = <Octicon name="alert" size={20}/>;
    statusText = t("pulls:checks.required");
    statusClass = "checks-required";
  }

  return <div className="pull-checks-tab card">
    <div className="pull-checks-header">
      <h3>{t("pulls:checks.title")}</h3>
      <Button disabled={!canEvaluate} onClick={onEvaluate}>{t("changesets:detail.runEvaluationButton")}</Button>
      {activeRevision && <p>{t("pulls:checks.forRevision", { revision: activeRevision.id.slice(0, 7) })}</p>}
    </div>

    {!hasChecks ? (
      <div className="checks-empty">
        <Octicon name="alert" size={22}/>
        <p>{t(requiredWorkflows.length || runs.length ? "pulls:checks.noEvaluation" : "pulls:checks.noChecks")}</p>
      </div>
    ) : (
      <>
        <div className={`checks-status ${statusClass}`}>
          {statusIcon}
          <span>{statusText}</span>
        </div>

        {activeEvaluation && (
          <div className="checks-evaluation">
            <h4>{t("changesets:detail.evaluationTitle")}</h4>
            <div className="evaluation-item">
              <span className={`evaluation-status evaluation-status-${activeEvaluation.status}`}>
                {t(`pulls:checks.status.${activeEvaluation.status}`)}
              </span>
              <p>{activeEvaluation.summary}</p>
            </div>
          </div>
        )}

        {activeEvidence.length > 0 && (
          <div className="checks-evidence">
            <h4>{t("changesets:detail.evidenceTitle")}</h4>
            <div className="evidence-list">
              {activeEvidence.map(e => (
                <div key={e.id} className="evidence-item">
                  <span className={`evidence-status evidence-status-${e.status}`}>
                    {e.status === "active" ? <Octicon name="check-circle" size={16}/> : <Octicon name="clock" size={16}/>}
                  </span>
                  <span className="evidence-kind">{e.kind}</span>
                  <span className="evidence-uri">{e.uri}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </>
    )}

    {(workflowStatus || runs.length > 0) && <div className="pull-required-workflows">
      {workflowStatus && <h4>{t("pulls:requiredWorkflows.title")}</h4>}
      {workflowStatus && <div className="pull-workflow-summary">
        <span role="status">{workflowStatus}</span>
        {onRetryWorkflows && <Button onClick={onRetryWorkflows}>{t("pulls:actions.retry")}</Button>}
      </div>}
      <PullRequestWorkflowRows requiredWorkflows={requiredWorkflows} runs={runs} runHref={runHref} rerunOrganization={rerunOrganization}/>
    </div>}
  </div>;
}
