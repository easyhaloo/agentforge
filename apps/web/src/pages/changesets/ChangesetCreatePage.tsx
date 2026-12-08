import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { APIError, translateError } from "../../shared/api/errors";
import { changesetAPI, type OrganizationSummary, type RepositoryMetadata } from "../../shared/api/identity";
import { changesetPath, organizationHandle, orgPath } from "../../shared/routing";
import { Alert, BorderBox, BorderBoxHeader, BorderBoxRow, Button, SplitButton, CommitCard, CounterLabel, Empty, Input, Loading, Octicon, Subhead, Tabs, MarkdownEditor } from "../../shared/ui";
import { branchPair, createRestriction, useChangesetRepositories, type BranchPair, type ComposerRow, type Preview } from "./changeset-creation";
import { ChangesetCreateTarget } from "./ChangesetCreateTarget";
import { useDateFormatting } from "../../shared/i18n/format";
import { RepositoryDiffViewer } from "../repositories/RepositoryDiffViewer";
import "./ChangesetCreatePage.css";

type Props = { organization: OrganizationSummary; onNotify: (message: string) => void };

export function ChangesetCreatePage({ organization, onNotify }: Props) {
  const { t } = useTranslation("changesets");
  const { org } = useParams();
  const handle = org || organizationHandle(organization);
  const restriction = createRestriction(organization);
  const { repositories, repositoryError } = useChangesetRepositories(restriction ? undefined : organization.id);
  const cancel = <Link to={orgPath(handle, "changesets")}>{t("common:actions.cancel")}</Link>;
  return <section className="changeset-create">
    {(restriction || repositoryError || !repositories?.length) && <Subhead as="h1" heading={t("composer.heading")} description={t("composer.intro")} />}
    {restriction ? <><Alert>{t(restriction)}</Alert>{cancel}</>
      : repositoryError ? <><Alert status="error">{repositoryError}</Alert>{cancel}</>
      : !repositories ? <><Loading label={t("create.repositoriesLoading")} />{cancel}</>
      : !repositories.length ? <Empty title={t("empty.noRepositories")} description={t("empty.noRepositoriesDescription")} action={cancel} />
      : <Composer key={organization.id} org={organization.id} handle={handle} repositories={repositories} onNotify={onNotify} />}
  </section>;
}

function Composer({ org, handle, repositories, onNotify }: {
  org: string; handle: string; repositories: RepositoryMetadata[]; onNotify: Props["onNotify"];
}) {
  const { t } = useTranslation("changesets");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [rows, setRows] = useState<ComposerRow[]>(() => {
    const slug = params.get("repository");
    const selected = repositories.find(item => item.slug === slug) ?? repositories[0];
    const source = (!slug || selected.slug === slug) ? params.get("branch") ?? "" : "";
    return [{ id: 1, pair: branchPair(selected, source) }];
  });
  const nextID = useRef(2);
  const focusRow = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (focusRow.current !== undefined) {
      document.getElementById(`changeset-target-${focusRow.current}-repo`)?.focus();
      focusRow.current = undefined;
    }
  }, [rows]);
  const compared = useCallback((pair: BranchPair, preview: Preview | null) => {
    setRows(current => current.map(row => row.pair === pair ? { ...row, preview } : row));
  }, []);
  const used = new Set(rows.map(row => row.pair.repository));
  const available = repositories.find(repo => !used.has(repo.slug));
  const previews = rows.flatMap(row => row.preview ? [row.preview] : []);
  const commits = previews.reduce((n, p) => n + p.commits.length, 0);
  const files = previews.reduce((n, p) => n + p.fileCount, 0);
  const truncated = previews.some(preview => preview.commits_truncated);
  const repositoryCount = t("composer.repositoryCount", { count: rows.length });
  const summary = [repositoryCount, t(truncated ? "create.commitCountTruncated" : "create.commitCount", { count: commits }),
    t("create.fileCount", { count: files })].join(" · ");
  const [tab, setTab] = useState("commits");
  const { formatDateTime } = useDateFormatting();
  const [formOpen, setFormOpen] = useState(false);
  const latest = previews.flatMap(p => p.commits.slice(0, 1)).sort((a, b) => Date.parse(b.authored_at) - Date.parse(a.authored_at))[0];
  const [manualTitle, setTitle] = useState<string>();
  const title = manualTitle ?? latest?.subject.slice(0, 200) ?? "";
  const [description, setDescription] = useState("");
  const [draft, setDraft] = useState(false);
  const readyLabel = t("create.title");
  const draftLabel = t("create.draft");
  const modeLabel = t("create.mode");
  const [titleTouched, setTitleTouched] = useState(false);
  const [failure, setFailure] = useState<{ cause: unknown }>();
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const titleMessage = !title.trim() ? t("create.titleRequired") : undefined;
  const targets = rows.flatMap(({ pair, preview }) => preview ? [{ repository: pair.repository, base_branch: pair.base,
    source_branch: pair.source, expected_head_sha: preview.head_sha }] : []);
  const canSubmit = !busy && !titleMessage && targets.length === rows.length;
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const created = await changesetAPI.create(org, { title: title.trim(), description: description.trim(), draft, targets });
      if (!active.current) return;
      onNotify(t("create.successMessage"));
      navigate(changesetPath(handle, created.changeset.id));
    } catch (cause) {
      if (active.current) {
        setFailure({ cause });
        if (cause instanceof APIError && cause.status === 409) {
          setRows(current => current.map(({ id, pair }) => ({ id, pair: { ...pair } })));
        }
      }
    } finally {
      if (active.current) setBusy(false);
    }
  }

  async function copySHA(sha: string) {
    try {
      await navigator.clipboard.writeText(sha);
      onNotify(t("repositories:browser.shaCopied"));
    } catch {
      onNotify(t("repositories:browser.copyFailed"));
    }
  }

  return <>
    <Subhead as="h1" heading={t(formOpen ? "create.title" : "composer.heading")} description={formOpen ? undefined : t("composer.intro")} />
    <BorderBox className="changeset-compare-box">
      <fieldset className="changeset-compare" disabled={busy} aria-label={t("composer.repositories")}>
        <Octicon name="git-compare" size={20} />
        <div className="changeset-compare__rows">
          {rows.map((row, index) => <ChangesetCreateTarget key={row.id} org={org} row={row} number={index + 1}
            repositories={repositories} used={used} onCompared={compared}
            onChange={pair => setRows(current => current.map(item => item.id === row.id ? { id: item.id, pair } : item))}
            onRemove={() => {
              focusRow.current = (rows[index + 1] ?? rows[index - 1]).id;
              setRows(current => current.filter(item => item.id !== row.id));
            }} />)}
          <Button type="button" disabled={!available} onClick={() => {
            if (!available) return;
            const id = nextID.current++;
            focusRow.current = id;
            setRows(current => [...current, { id, pair: branchPair(available) }]);
          }}><Octicon name="plus" size={16} />{t("composer.add")}</Button>
        </div>
      </fieldset>
    </BorderBox>
    {!formOpen ? <Alert status="info"><div className="changeset-summary">
      <div><strong>{t("composer.guide")}</strong><div>{summary}</div></div>
      <Button variant="primary" onClick={() => setFormOpen(true)}>{t("create.title")}</Button>
    </div></Alert> : <form className="changeset-form-layout" aria-label={t("create.title")} onSubmit={create}>
      <BorderBox className="changeset-form">
        <Input id="changeset-title" autoFocus label={`${t("composer.titleLabel")} *`} aria-label={t("composer.titleLabel")} required maxLength={200}
          disabled={busy} value={title} placeholder={t("create.titlePlaceholder")} onBlur={() => setTitleTouched(true)}
          onChange={event => setTitle(event.target.value)} hint={!titleTouched ? titleMessage : undefined}
          error={titleTouched && titleMessage && <><Octicon name="exclamation" size={14} />{titleMessage}</>} />
        <MarkdownEditor label={t("composer.descriptionLabel")} placeholder={t("create.descriptionPlaceholder")}
          disabled={busy} value={description} onChange={setDescription} />
        {failure && <Alert status="error">{translateError(failure.cause, t, "create.errorMessage")}</Alert>}
        <fieldset className="changeset-form__actions" disabled={busy}>
          <SplitButton ariaLabel={modeLabel} value={draft} onChange={setDraft} submitDisabled={!canSubmit}
            loading={busy} loadingLabel={t("create.submitting")} options={[
              { value: false, label: readyLabel },
              { value: true, label: draftLabel, description: t("create.draftHelp") },
            ]} />
        </fieldset>
      </BorderBox>
      <aside className="changeset-participants" aria-label={t("composer.participants")}>
        <h2>{t("composer.participants")}</h2>
        <ul>{rows.map(({ id, pair, preview }) => <li key={id}>
          <strong><Octicon name="repo" /> {pair.repository}</strong>
          <div>{pair.base} ← {pair.source || t("composer.chooseBranch")}</div>
          {!preview && <small>{t("composer.incomplete")}</small>}
        </li>)}</ul>
      </aside>
    </form>}
    <div className="changeset-preview-heading">
      <Tabs variant="underline" id="changeset-preview" ariaLabel={t("composer.preview")} value={tab} onChange={setTab} items={[
        { key: "commits", label: <>{t("repositories:browser.commits")} <CounterLabel>{commits}{truncated && "+"}</CounterLabel></> },
        { key: "files", label: <>{t("composer.files")} <CounterLabel>{files}</CounterLabel></> },
      ]} />
      <span>{formOpen ? summary : repositoryCount}</span>
    </div>
    <div className="changeset-preview" id="changeset-preview-panel" role="tabpanel" aria-labelledby={`changeset-preview-tab-${tab}`}>
      {!(tab === "commits" ? commits : files) && <p>{t(tab === "commits" ? "composer.emptyCommits" : "composer.emptyFiles")}</p>}
      {rows.map(({ id, pair, preview }) => preview && (tab === "commits" ? preview.commits.length : preview.fileCount) > 0 &&
        <BorderBox key={id} role="region" aria-labelledby={`preview-repository-${id}`}>
          <BorderBoxHeader><h2 id={`preview-repository-${id}`}><Octicon name="repo" /> {pair.repository}</h2></BorderBoxHeader>
          {tab === "files" ? <RepositoryDiffViewer patch={preview.patch} /> : preview.commits.map(commit =>
            <BorderBoxRow key={commit.sha}><CommitCard sha={commit.sha} subject={commit.subject} authors={[{ name: commit.author }]}
              authoredAt={commit.authored_at} authoredLabel={t("repositories:browser.authoredOn", { date: formatDateTime(commit.authored_at) })}
              onCopySha={copySHA} /></BorderBoxRow>)}
        </BorderBox>)}
    </div>
  </>;
}
