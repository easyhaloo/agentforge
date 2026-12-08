import { Octicon } from "../../shared/ui/components/Octicon";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { DeliveryFlowDemo } from "@/features/delivery";
import {
  ActionList,
  ActionListGroup,
  ActionListItem,
  ActionMenu,
  Alert,
  AsyncSelect,
  BorderBox,
  BorderBoxHeader,
  BorderBoxRow,
  BranchChip,
  Button,
  ButtonGroup,
  SplitButton,
  Checkbox,
  ChangesetHovercard,
  ChecksBadge,
  CommitAuthorByline,
  CommitCard,
  CommitDetailHeader,
  CommitMessageCard,
  CommitMetaHovercard,
  ConfirmDialog,
  CopyField,
  CounterLabel,
  DataTable,
  DisplayDensityToggle,
  DatePicker,
  DateRangePicker,
  DiffExplorer,
  FileDiffCard,
  FileDiffHunk,
  FileDiffLine,
  DiffStat,
  Drawer,
  Empty,
  FileStatusBadge,
  FilterBar,
  FilterMenu,
  ListFilterHeader,
  Pagination,
  QualifierSearchBar,
  RichPicker,
  MarkdownEditor,
  parseSearchQuery,
  setSearchQualifier,
  Form,
  FormItem,
  Input,
  IconButton,
  Label,
  LatestCommitBar,
  Loading,
  Modal,
  NotificationProvider,
  NumberInput,
  PasswordInput,
  Popover,
  ProfileCard,
  RadioGroup,
  SearchInput,
  SegmentedControl,
  Select,
  Skeleton,
  StateLabel,
  Subhead,
  Switch,
  TextArea,
  UnderlineNav,
  useNotification,
  type DataTableColumn,
  type DisplayDensity,
  type SelectOption,
} from "@/shared/ui";

type PrimerTheme = "dark" | "dark-dimmed" | "light";

type DemoRow = { id: number; name: string; status: string; updated: string };
const initialRows: DemoRow[] = [
  { id: 1001, name: "API Gateway", status: "Healthy", updated: "2026-11-17" },
  { id: 1002, name: "Worker Runtime", status: "Deploying", updated: "2026-11-16" },
  { id: 1003, name: "Policy Engine", status: "Healthy", updated: "2026-11-15" },
];
const environmentOptions: SelectOption[] = [
  { label: "Development", value: "development" },
  { label: "Staging", value: "staging" },
  { label: "Production", value: "production" },
];
const primerThemes: readonly { id: PrimerTheme; label: string; description: string }[] = [
  { id: "dark", label: "Dark default", description: "Inset #010409 / Canvas #0d1117" },
  { id: "dark-dimmed", label: "Dark dimmed", description: "Inset #1c2128 / Canvas #22272e" },
  { id: "light", label: "Light default", description: "Inset #f6f8fa / Canvas #ffffff" },
];
const canvasSwatches = [
  { name: "Canvas Inset", token: "--bgColor-inset" },
  { name: "Canvas Default", token: "--bgColor-default" },
  { name: "Canvas Muted", token: "--bgColor-muted" },
  { name: "Underline Active", token: "--underlineNav-borderColor-active" },
] as const;

async function loadTeamOptions(keyword: string, signal: AbortSignal) {
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, 280);
    signal.addEventListener("abort", () => { window.clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); }, { once: true });
  });
  const all = ["Platform Engineering", "Runtime Team", "Security Operations", "Developer Experience"];
  return all.filter((name) => name.toLowerCase().includes(keyword.toLowerCase())).map((name) => ({ label: name, value: name.toLowerCase().replaceAll(" ", "-") }));
}

export function UIShowcasePage() {
  return <NotificationProvider><UIShowcaseContent /></NotificationProvider>;
}

function UIShowcaseContent() {
  const [draft, setDraft] = useState(false);
  const [markdown, setMarkdown] = useState("");
  const [demoDiffCollapsed, setDemoDiffCollapsed] = useState(false);
  const { t } = useTranslation();
  const { notify } = useNotification();
  const [previewTheme, setPreviewTheme] = useState<PrimerTheme>(() => {
    const current = document.documentElement.getAttribute("data-theme");
    return current === "light" || current === "dark-dimmed" ? current : "dark";
  });
  const [navTab, setNavTab] = useState("code");
  const [settingsSection, setSettingsSection] = useState("members");
  const cloneModeId = useId();
  const [cloneMode, setCloneMode] = useState("https");
  const [filterQuery, setFilterQuery] = useState("is:changeset is:open");
  const [submittedFilter, setSubmittedFilter] = useState("is:changeset is:open");
  const [listQuery, setListQuery] = useState("is:open");
  const [submittedListQuery, setSubmittedListQuery] = useState(listQuery);
  const [demoPage, setDemoPage] = useState(1);
  const [demoDensity, setDemoDensity] = useState<DisplayDensity>("default");
  const listQualifiers = parseSearchQuery(listQuery).qualifiers;
  const [diffViewMode, setDiffViewMode] = useState<"unified" | "split">("unified");

  const [inputValue, setInputValue] = useState("agentforge-core");
  const [branch, setBranch] = useState("main");
  const [environment, setEnvironment] = useState("staging");
  const [date, setDate] = useState("2026-11-17");
  const [dateRange, setDateRange] = useState({ start: "2026-11-01", end: "2026-11-17" });
  const [search, setSearch] = useState("");
  const [searchResult, setSearchResult] = useState("");
  const [fileSearch, setFileSearch] = useState("");
  const [qualifierSearch, setQualifierSearch] = useState("is:pr state:open");
  const [searchDialogOpen, setSearchDialogOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [team, setTeam] = useState("");
  const [password, setPassword] = useState("agentforge-secret");
  const [replicas, setReplicas] = useState(3);
  const [notifications, setNotifications] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [accessLevel, setAccessLevel] = useState("maintainer");
  const [selectedRows, setSelectedRows] = useState<Array<string | number>>([]);
  const [rows] = useState(initialRows);
  const [sortMessage, setSortMessage] = useState("No sort applied");

  useEffect(() => {
    const previousTheme = document.documentElement.getAttribute("data-theme");
    document.documentElement.setAttribute("data-theme", previewTheme);
    return () => {
      if (previousTheme === null) {
        document.documentElement.removeAttribute("data-theme");
      } else {
        document.documentElement.setAttribute("data-theme", previousTheme);
      }
    };
  }, [previewTheme]);

  const columns: DataTableColumn<DemoRow>[] = [
    { key: "id", title: "ID", width: 90, sortable: true },
    { key: "name", title: "SERVICE", sortable: true },
    { key: "status", title: "STATUS", filterOptions: [{ label: "Healthy", value: "Healthy" }, { label: "Pending", value: "Pending" }], render: (value) => <span className={value === "Healthy" ? "af-showcase-status is-good" : "af-showcase-status is-pending"}>{String(value)}</span> },
    { key: "updated", title: "UPDATED", sortable: true },
  ];

  return (
    <div className="af-showcase">
      <section className="af-showcase-intro">
        <div>
          <span className="af-showcase-kicker">DESIGN SYSTEM / GITHUB PRIMER</span>
          <h2>Shared UI components</h2>
          <p>GitHub Primer-aligned tokens, navigation primitives, form controls and data tables used across AgentForge.</p>
        </div>
        <div className="af-showcase-row">
          {primerThemes.map((theme) => (
            <Button
              key={theme.id}
              size="small"
              variant={previewTheme === theme.id ? "primary" : "secondary"}
              onClick={() => setPreviewTheme(theme.id)}
            >
              {theme.label}
            </Button>
          ))}
        </div>
      </section>

      <section className="af-showcase-section" aria-label={t("common:delivery.healing.demoTitle")}>
        <Subhead heading={t("common:delivery.healing.demoTitle")} />
        <DeliveryFlowDemo onNotify={message => notify({ status: "success", message, duration: 2600 })} />
      </section>

      <section className="af-showcase-section">
        <Subhead
          heading="Primer Theme & Canvas Tokens"
          description="Live preview across Dark default, Dark dimmed and Light default themes."
          actions={<Label variant="accent">{previewTheme}</Label>}
        />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          {canvasSwatches.map((swatch) => (
            <BorderBox key={swatch.token}>
              <div style={{ height: 48, background: `var(${swatch.token})`, borderBottom: "1px solid var(--borderColor-muted)" }} />
              <div style={{ padding: "8px 12px" }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{swatch.name}</div>
                <code style={{ fontSize: 12, color: "var(--fgColor-muted)" }}>{swatch.token}</code>
              </div>
            </BorderBox>
          ))}
        </div>
      </section>

      <section className="af-showcase-section">
        <Subhead
          heading="UnderlineNav & Semantic Badges"
          description="Coral-orange active bar, StateLabel, Label pills, CounterLabel and BranchChip."
          actions={<BranchChip>feat/primer-ui-components</BranchChip>}
        />
        <BorderBox>
          <UnderlineNav
            ariaLabel="Showcase repository sections"
            activeKey={navTab}
            onChange={setNavTab}
            items={[
              { key: "code", label: "Code" },
              { key: "changesets", label: "Changesets", counter: 6 },
              { key: "pipelines", label: "CI / CD", counter: 2 },
              { key: "settings", label: "Settings" },
            ]}
          />
          <BorderBoxRow>
            <span style={{ color: "var(--fgColor-muted)", fontSize: 13 }}>
              Active UnderlineNav tab: <strong style={{ color: "var(--fgColor-default)" }}>{navTab}</strong>
            </span>
          </BorderBoxRow>
        </BorderBox>

        <div className="af-showcase-row">
          <StateLabel status="open">Open</StateLabel>
          <StateLabel status="merged">Merged</StateLabel>
          <StateLabel status="closed">Closed</StateLabel>
          <StateLabel status="draft" size="small">Draft</StateLabel>
          <Label variant="accent">ui-system</Label>
          <Label variant="success">verified</Label>
          <Label variant="done">dark-mode</Label>
          <Label variant="attention">needs-review</Label>
          <Label variant="danger">breaking</Label>
          <CounterLabel>42</CounterLabel>
          <CounterLabel scheme="secondary">7</CounterLabel>
        </div>
      </section>

      <section className="af-showcase-section">
        <Subhead
          heading="ActionList & BorderBox"
          description="Grouped settings navigation paired with standard and danger BorderBox containers."
        />
        <div className="af-showcase-grid">
          <BorderBox>
            <BorderBoxHeader>
              <strong>Settings Navigation</strong>
              <Label>{settingsSection}</Label>
            </BorderBoxHeader>
            <div style={{ padding: 12 }}>
              <ActionList>
                <ActionListGroup title="Organization">
                  <ActionListItem
                    active={settingsSection === "members"}
                    trailingVisual={<CounterLabel>5</CounterLabel>}
                    onClick={() => setSettingsSection("members")}
                  >
                    Members &amp; Invitations
                  </ActionListItem>
                  <ActionListItem
                    active={settingsSection === "general"}
                    onClick={() => setSettingsSection("general")}
                  >
                    General
                  </ActionListItem>
                </ActionListGroup>
                <ActionListGroup title="Access & Security">
                  <ActionListItem
                    active={settingsSection === "sso"}
                    onClick={() => setSettingsSection("sso")}
                  >
                    SSO &amp; SSH Keys
                  </ActionListItem>
                  <ActionListItem
                    danger
                    onClick={() => notify({ status: "warning", title: "Danger action", message: "Destructive actions require confirmation." })}
                  >
                    Delete organization
                  </ActionListItem>
                </ActionListGroup>
              </ActionList>
            </div>
          </BorderBox>

          <div style={{ display: "grid", gap: 12 }}>
            <BorderBox>
              <BorderBoxHeader>
                <strong>Active Changesets</strong>
                <CounterLabel>2</CounterLabel>
              </BorderBoxHeader>
              <BorderBoxRow hoverable style={{ justifyContent: "space-between" }}>
                <span>#184 feat(ui): adopt Primer tokens</span>
                <StateLabel status="open" size="small">Open</StateLabel>
              </BorderBoxRow>
              <BorderBoxRow hoverable style={{ justifyContent: "space-between" }}>
                <span>#181 fix(repo): clean hardcoded hex values</span>
                <StateLabel status="merged" size="small">Merged</StateLabel>
              </BorderBoxRow>
            </BorderBox>

            <BorderBox danger>
              <BorderBoxHeader>
                <strong style={{ color: "var(--fgColor-danger)" }}>Danger Zone</strong>
                <Label variant="danger">Restricted</Label>
              </BorderBoxHeader>
              <BorderBoxRow style={{ justifyContent: "space-between" }}>
                <span>Archive or permanently delete this workspace</span>
                <Button size="small" variant="danger" onClick={() => setConfirmOpen(true)}>{t("common:actions.delete")}</Button>
              </BorderBoxRow>
            </BorderBox>
          </div>
        </div>
      </section>

      <section className="af-showcase-section" aria-label={t("common:listSearch.demoTitle")}>
        <Subhead heading={t("common:listSearch.demoTitle")} />
        <QualifierSearchBar value={listQuery} onChange={setListQuery} onSearch={setSubmittedListQuery}
          allowedQualifiers={["is", "author"]}
          presets={[
            { label: t("common:listSearch.allOpen"), query: "is:open" },
            { label: t("common:listSearch.allClosed"), query: "is:closed" },
          ]}
          trailingAction={<Button variant="primary" onClick={() => setSubmittedListQuery(listQuery)}>{t("common:listSearch.demoApply")}</Button>} />
        <BorderBox>
          <ListFilterHeader states={[
            { key: "open", label: t("common:listSearch.open"), count: 4, active: listQualifiers.is?.[0] !== "closed", onClick: () => setListQuery(query => setSearchQualifier(query, "is", "open")) },
            { key: "closed", label: t("common:listSearch.closed"), count: 2, active: listQualifiers.is?.[0] === "closed", onClick: () => setListQuery(query => setSearchQualifier(query, "is", "closed")) },
          ]} filters={<FilterMenu label={t("common:listSearch.author")} searchable clearLabel={t("common:listSearch.clear")}
            value={listQualifiers.author?.[0] ?? ""} options={[{ value: "octocat", label: "octocat", count: 4 }, { value: "hubot", label: "hubot", count: 2 }]}
            onChange={author => setListQuery(query => setSearchQualifier(query, "author", author || null))} />}
            trailing={<DisplayDensityToggle value={demoDensity} onChange={setDemoDensity} />} />
          <BorderBoxRow style={{ paddingBlock: demoDensity === "compact" ? 6 : 12 }}>
            <output>{t("common:listSearch.demoQuery", { query: submittedListQuery })}</output>
            <span>{t("common:pagination.demoPage", { page: demoPage, total: 12 })}</span>
          </BorderBoxRow>
        </BorderBox>
        <Pagination page={demoPage} pageSize={10} total={120} onPageChange={setDemoPage} />
      </section>

      <section className="af-showcase-section">
        <Subhead
          heading="FilterBar, ButtonGroup & Diff Indicators"
          description="Syntax filter bar, joined button groups, 5-block DiffStat and Git FileStatusBadge."
          actions={
            <ButtonGroup ariaLabel="Diff view mode">
              <Button size="small" variant={diffViewMode === "unified" ? "primary" : "secondary"} onClick={() => setDiffViewMode("unified")}>Unified</Button>
              <Button size="small" variant={diffViewMode === "split" ? "primary" : "secondary"} onClick={() => setDiffViewMode("split")}>Split</Button>
            </ButtonGroup>
          }
        />
        <FilterBar
          value={filterQuery}
          onChange={setFilterQuery}
          onSubmit={setSubmittedFilter}
          placeholder="Filter changesets (e.g. is:open label:ui-system)..."
          ariaLabel="Showcase filter bar"
          filterPrefix={<Button onClick={() => setFilterQuery("is:changeset is:open")}>Filters <Octicon name="chevron-down" /></Button>}
          trailingControls={
            <ButtonGroup ariaLabel="Filter presets">
              <Button onClick={() => setFilterQuery("is:open label:ui-system")}>Labels <CounterLabel>12</CounterLabel></Button>
              <Button onClick={() => setFilterQuery("is:open milestone:v2.4")}>Milestones <CounterLabel>3</CounterLabel></Button>
            </ButtonGroup>
          }
          primaryAction={<Button variant="primary" onClick={() => setSubmittedFilter(filterQuery)}>Apply</Button>}
        />
        <div className="af-showcase-result">Submitted query: <b>{submittedFilter || "(empty)"}</b> · Diff mode: <b>{diffViewMode}</b></div>
        <BorderBox>
          <BorderBoxHeader>
            <strong>Changed files</strong>
            <DiffStat additions={142} deletions={38} />
          </BorderBoxHeader>
          <BorderBoxRow hoverable style={{ justifyContent: "space-between" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><FileStatusBadge status="added" /><code>apps/web/src/shared/ui/components/primer.tsx</code></span>
            <DiffStat additions={120} deletions={0} />
          </BorderBoxRow>
          <BorderBoxRow hoverable style={{ justifyContent: "space-between" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><FileStatusBadge status="modified" /><code>apps/web/src/shared/ui/theme/theme.css</code></span>
            <DiffStat additions={18} deletions={12} />
          </BorderBoxRow>
          <BorderBoxRow hoverable style={{ justifyContent: "space-between" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><FileStatusBadge status="renamed" /><code>docs/development/design-system/colors.md</code></span>
            <DiffStat additions={4} deletions={2} />
          </BorderBoxRow>
          <BorderBoxRow hoverable style={{ justifyContent: "space-between" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><FileStatusBadge status="deleted" /><code>apps/web/src/styles/legacy-sidebar.css</code></span>
            <DiffStat additions={0} deletions={24} />
          </BorderBoxRow>
        </BorderBox>
      </section>

      <section className="af-showcase-section">
        <div className="af-showcase-section__heading"><div><h3>Actions</h3><p>Consistent button hierarchy and feedback states.</p></div></div>
        <div className="af-showcase-row"><Button variant="primary">Primary action</Button><Button>Secondary</Button><Button variant="ghost">Ghost</Button><IconButton variant="danger-ghost" icon="trash" aria-label={t("common:actions.delete")} onClick={() => setConfirmOpen(true)} /><Button loading>Saving</Button><Button disabled>Disabled</Button></div>
        <form onSubmit={event => { event.preventDefault(); notify({ message: t(draft ? "changesets:create.draft" : "changesets:create.title") }); }}>
          <SplitButton ariaLabel={t("changesets:create.mode")} value={draft} onChange={setDraft} options={[
            { value: false, label: t("changesets:create.title") },
            { value: true, label: t("changesets:create.draft"), description: t("changesets:create.draftHelp") },
          ]} />
        </form>
      </section>

      <section className="af-showcase-section">
        <div className="af-showcase-section__heading"><div><h3>Form controls</h3><p>Labels, validation, native date values and remote options.</p></div></div>
        <div className="af-showcase-grid">
          <Form onSubmit={(event) => event.preventDefault()}>
            <FormItem><Input label="Workspace name" value={inputValue} onChange={(event) => setInputValue(event.target.value)} hint="Unique name within your organization" /></FormItem>
            <FormItem><Input label="Invalid example" value="bad value" readOnly error="Only letters, numbers and hyphens are allowed" /></FormItem>
            <FormItem><Select label="Environment" value={environment} onChange={(event) => setEnvironment(event.target.value)} options={environmentOptions} /></FormItem>
            <FormItem><RichPicker label={t("changesets:create.branchLabel")} searchLabel={t("changesets:create.searchBranches")}
              value={branch} onChange={setBranch} options={["main", "release"].map(value => ({ value, label: value, icon: <Octicon name="git-branch" /> }))} /></FormItem>
            <FormItem><DatePicker label="Release date" value={date} onChange={(event) => setDate(event.target.value)} /></FormItem>
            <FormItem><DateRangePicker start={dateRange.start} end={dateRange.end} onChange={setDateRange} /></FormItem>
            <FormItem><AsyncSelect value={team} onChange={setTeam} loadOptions={loadTeamOptions} placeholder="Find a team..." /></FormItem>
          </Form>
          <div className="af-showcase-card">
            <h4>{t("common:components.submitSearch")}</h4>
            <SearchInput value={search} onChange={setSearch} onSearch={setSearchResult} placeholder={t("navigation:topbar.searchRepositories")} />
            <SearchInput
              mode="trigger"
              ariaLabel={t("navigation:commandPalette.title")}
              triggerHint={{ prefix: t("common:components.searchHintPrefix"), suffix: t("common:components.searchHintSuffix") }}
              shortcut={{ key: "/", placement: "inline-hint" }}
              onTrigger={() => setSearchDialogOpen(true)}
            />
            <SearchInput value={fileSearch} onChange={setFileSearch} onSearch={setSearchResult} placeholder={t("common:components.goToFile")}
              shortcut={{ key: "T", placement: "trailing", globalListen: true }} />
            <SearchInput value={qualifierSearch} onChange={setQualifierSearch} onSearch={setSearchResult} leadingIcon={false}
              qualifiers={{ enabled: true }} clearButtonStyle="filled" submitButton />
            <div className="af-showcase-result">{t("common:components.lastSubmittedSearch")} <b>{searchResult || "—"}</b></div>
          </div>
        </div>
      </section>

      <section className="af-showcase-section">
        <div className="af-showcase-section__heading"><div><h3>Extended form controls</h3><p>Accessible password, numeric, multiline, choice and toggle inputs.</p></div></div>
        <div className="af-showcase-grid">
          <Form>
            <FormItem><MarkdownEditor label={t("changesets:composer.descriptionLabel")} value={markdown} onChange={setMarkdown} /></FormItem>
            <FormItem><TextArea label="Description" rows={3} defaultValue="A reusable workspace for agent-driven development." hint="Keep descriptions concise and actionable." /></FormItem>
            <FormItem><PasswordInput label="API token" value={password} onChange={(event) => setPassword(event.target.value)} hint="Visibility can be toggled without changing the value." autoComplete="new-password" /></FormItem>
            <FormItem><NumberInput label="Worker replicas" min={1} max={20} step={1} value={replicas} onChange={(event) => setReplicas(Number(event.target.value))} /></FormItem>
            <FormItem><Checkbox label="I accept the workspace policy" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} /></FormItem>
          </Form>
          <div className="af-showcase-card">
            <h4>Choice and preferences</h4>
            <p>Controlled radio group and accessible switch.</p>
            <RadioGroup label="Default access level" name="showcase-access" direction="vertical" value={accessLevel} onChange={setAccessLevel} options={[{ label: "Viewer", value: "viewer" }, { label: "Maintainer", value: "maintainer" }, { label: "Administrator", value: "admin" }]} />
            <div className="af-showcase-result"><b>{accessLevel}</b> access selected</div>
            <Switch label="Release notifications" description="Receive updates when a release changes state." checked={notifications} onChange={(event) => setNotifications(event.target.checked)} />
            <div className="af-showcase-result">Notifications: <b>{notifications ? "Enabled" : "Disabled"}</b> · Replicas: <b>{replicas || 0}</b></div>
          </div>
        </div>
      </section>

      <section className="af-showcase-section">
        <div className="af-showcase-section__heading"><div><h3>Overlays and contextual UI</h3><p>Dialog, side panel, confirmation and anchored content.</p></div></div>
        <div className="af-showcase-row">
          <Button variant="primary" onClick={() => setModalOpen(true)}>Open modal</Button>
          <Button onClick={() => setDrawerOpen(true)}>Open drawer</Button>
          <Button variant="danger" onClick={() => setConfirmOpen(true)}>Confirm destructive action</Button>
          <Popover trigger="Show contextual info"><div><b>Popover content</b><p>Use for short contextual details and lightweight actions.</p></div></Popover>
          <Popover triggerMode="hover" trigger={<Button>{t("components.profileExample")}</Button>}
            ariaLabel={t("commitBar.detailsFor", { name: "Alex Morgan" })}>
            <ProfileCard name="Alex Morgan" handle="@alex" status={{ emoji: "🎯", text: t("components.profileExampleStatus") }} />
          </Popover>
          <CommitAuthorByline authors={[
            { name: "Alex Morgan", profile: { name: "Alex Morgan", handle: "@alex" } },
            { name: "Jo Chen", profile: { name: "Jo Chen", handle: "@jo" } },
          ]} authoredLabel={t("repositories:browser.authoredOn", { date: t("repositories:history.today") })} authoredAt="2026-01-01"/>
          <CommitMetaHovercard trigger={<Button>a1b2c3d</Button>} ariaLabel={t("repositories:browser.parentCommit")}
            title={t("repositories:browser.parentCommit")} reference="a1b2c3d" branch="main"/>
          <ChangesetHovercard trigger={<Button>#12</Button>} ariaLabel={t("repositories:browser.linkedIssues")}
            title={t("repositories:browser.linkedIssues")} reference="#12" stats={{ additions: 8, deletions: 2 }}/>
          <ActionMenu ariaLabel={t("components.fileActions")} trigger={<>{t("components.fileActions")} <Octicon name="chevron-down" /></>} items={[
            { id: "preview", label: t("components.previewFile"), onSelect: () => notify({ message: t("components.previewSelected") }) },
            { id: "archive", label: t("components.archiveFile"), disabled: true },
          ]}/>
        </div>
        <div className="af-showcase-card">
          <h4>{t("repositories:diff.fileTree")}</h4>
          <CommitDetailHeader sha="e491d28de69ea120659134b6aba78e4a003cb638" browseTo="#demo-diff"
            onCopyPermalink={() => void navigator.clipboard.writeText(window.location.href)}
            author={{ authors: [{ name: "Alex Morgan" }, { name: "Jo Chen" }, { name: "Sam Rivera" }], authoredAt: "2026-01-01",
              authoredLabel: t("repositories:diff.committed", { date: t("repositories:history.today") }) }}
            checks={{ passed: 5, total: 6 }} verified/>
          <CommitMessageCard sha="e491d28de69ea120659134b6aba78e4a003cb638" subject={`${t("commitBar.exampleSubject")} #12`}
            body={t("commitBar.exampleBody")} branch="main" references={[{ number: 12, kind: "pull", to: "#demo-diff" }]}
            parents={[{ sha: "a1b2c3d", to: "#demo-diff" }]} stats={{ count: 1, additions: 1, deletions: 0 }}
            onCopySHA={sha => void navigator.clipboard.writeText(sha)}/>
          <DiffExplorer files={[{ path: ".github/workflows/verify.yml", status: "modified", id: "demo-diff" }]}
            onSelectFile={() => {
              setDemoDiffCollapsed(false);
              document.getElementById("demo-diff")?.scrollIntoView({ block: "nearest" });
            }}
            countMatches={(_, query) => "name: verify".includes(query) ? 1 : 0}
            renderFile={file => <FileDiffCard key={file.path} id={file.id} path={file.path} collapsed={demoDiffCollapsed}
              onToggle={() => setDemoDiffCollapsed(value => !value)}
              onCopyPath={() => void navigator.clipboard.writeText(file.path)} additions={1} deletions={0}
              actions={[{ id: "view", label: t("repositories:diff.viewFile"), to: "#demo-diff" }]}>
              <FileDiffHunk header="@@ -0,0 +1 @@"/>
              <FileDiffLine kind="add" newNumber={1} marker="+">name: verify</FileDiffLine>
            </FileDiffCard>}/>
        </div>
        <div className="af-showcase-card">
          <h4>{t("components.cloneControls")}</h4>
          <SegmentedControl id={cloneModeId} ariaLabel={t("repositories:clone.protocol")} value={cloneMode} onChange={setCloneMode}
            items={[{ key: "https", label: "HTTPS" }, { key: "cli", label: "CLI" }]}/>
          <div id={`${cloneModeId}-panel`} role="tabpanel" aria-labelledby={`${cloneModeId}-tab-${cloneMode}`}>
            <CopyField ariaLabel={t(cloneMode === "cli" ? "repositories:clone.command" : "repositories:clone.url")}
              copyAriaLabel={t(cloneMode === "cli" ? "repositories:clone.copyCommand" : "repositories:clone.copyUrl")} copiedLabel={t("repositories:clone.copied")}
              value={cloneMode === "cli" ? "git clone https://example.com/demo.git" : "https://example.com/demo.git"}/>
          </div>
        </div>
      </section>

      <section className="af-showcase-section" aria-label={t("commitBar.example")}>
        <div className="af-showcase-card">
          <h4>{t("commitBar.example")}</h4>
          <LatestCommitBar sha="e491d28de69ea120659134b6aba78e4a003cb638" commitTo="#example-commit"
            historyTo="#example-history" commitCount={693} commit={{
              author: "Alex Rivera", subject: t("commitBar.exampleSubject"), body: t("commitBar.exampleBody"),
              authoredAt: "2026-11-25T14:00:00Z", pullRequest: { number: 184, to: "#example-pull" },
              diffStat: { additions: 28, deletions: 6 }, checks: {
                summary: { status: "passed", passed: 2, failed: 0, pending: 0, total: 2, runs: [
                  { run_id: "build", pipeline_id: "build", name: "CI / build", status: "succeeded", event: "push",
                    created_at: "2026-11-25T14:00:00Z", completed_at: "2026-11-25T14:01:08Z" },
                  { run_id: "e2e", pipeline_id: "e2e", name: "CI / e2e", status: "succeeded", event: "push",
                    created_at: "2026-11-25T14:00:00Z", completed_at: "2026-11-25T14:02:10Z" },
                ] },
                runHref: run => `#example-${run.run_id}`,
              },
            }}/>
          <div className="af-showcase-row">
            <ChecksBadge summary={{ status: "passed", passed: 2, total: 2 }} />
            <ChecksBadge summary={{ status: "failed", passed: 1, total: 2 }} />
            <ChecksBadge summary={{ status: "pending", passed: 0, total: 2 }} />
          </div>
          <CommitCard sha="e491d28de69ea120659134b6aba78e4a003cb638" subject={t("commitBar.exampleSubject")}
            authors={[{ name: "Alex Rivera" }]} authoredLabel="2026-11-25" authoredAt="2026-11-25T14:00:00Z"
            checksSummary={{ status: "failed", passed: 0, failed: 1, pending: 0, total: 1, runs: [
              { run_id: "build", pipeline_id: "build", name: "CI / build", status: "timed_out", event: "push",
                created_at: "2026-11-25T14:00:00Z", completed_at: "2026-11-25T14:10:00Z" },
            ] }} checksRunHref={run => `#example-${run.run_id}`} />
        </div>
      </section>

      <section className="af-showcase-section">
        <div className="af-showcase-section__heading"><div><h3>Feedback and async states</h3><p>Inline status, transient notifications, empty states, skeletons and loading indicators.</p></div></div>
        <div className="af-showcase-grid">
          <div className="af-showcase-card">
            <h4>Inline alerts</h4>
            <div style={{ display: "grid", gap: 9 }}>
              <Alert status="info" title="Information">A background task has been queued.</Alert>
              <Alert status="success" title="Deployment complete">All checks passed successfully.</Alert>
              <Alert status="warning" title="Rate limit approaching">Review usage before starting another run.</Alert>
              <Alert status="error" title="Action required" closable>One integration needs attention.</Alert>
            </div>
          </div>
          <div className="af-showcase-card">
            <h4>{t("components.notifications")}</h4>
            <div className="af-showcase-row">
              {(["info", "success", "warning", "error"] as const).map(status => (
                <Button key={status} onClick={() => notify({ status, title: t(`status.${status}`), message: t(`toastDemo.${status}`) })}>
                  {t(`status.${status}`)}
                </Button>
              ))}
            </div>
          </div>
          <div className="af-showcase-card">
            <h4>Loading and skeleton</h4>
            <Loading label="Fetching service data" />
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>
              <Skeleton width={38} height={38} circle />
              <div style={{ flex: 1 }}><Skeleton width="65%" height={11} /><Skeleton width="42%" height={9} /></div>
            </div>
            <div style={{ marginTop: 12 }}><Skeleton lines={3} width="100%" height={9} /></div>
          </div>
          <div className="af-showcase-card">
            <h4>Empty state</h4>
            <Empty title="No deployments yet" description="Create your first deployment to see runtime health and release history." action={<Button size="small" variant="primary">{t("common:resourceActions.deployment")}</Button>} />
          </div>
        </div>
      </section>

      <section className="af-showcase-section">
        <div className="af-showcase-section__heading"><div><h3>Data table</h3><p>Sortable columns, row selection and server-driven pagination callbacks.</p></div><span className="af-showcase-meta">{selectedRows.length} selected · {sortMessage}</span></div>
        <DataTable columns={columns} data={rows} rowKey="id" selectedRowKeys={selectedRows} onSelectionChange={setSelectedRows} onSort={(key, direction) => setSortMessage(direction ? key + " " + direction : "No sort applied")} bulkActions={<Button size="small" variant="danger" onClick={() => setSelectedRows([])}>Clear selection</Button>} pagination={{ page: 1, pageSize: 10, total: rows.length }} />
      </section>

      <Modal open={searchDialogOpen} title={t("navigation:commandPalette.title")} onCancel={() => setSearchDialogOpen(false)}>
        <SearchInput value={search} onChange={setSearch} />
      </Modal>

      <Modal open={modalOpen} title={t("repositories:workspace.create")} onCancel={() => setModalOpen(false)} onOk={async () => { await new Promise((resolve) => window.setTimeout(resolve, 350)); setModalOpen(false); }}>
        <Form><Input label="Workspace name" defaultValue="new-workspace" /><Select label="Environment" defaultValue="development" options={environmentOptions} /></Form>
      </Modal>
      <Drawer open={drawerOpen} title="Service details" onClose={() => setDrawerOpen(false)}>
        <h3>API Gateway</h3><p>Service metadata and operational details can live in a side panel without losing list context.</p><p className="af-showcase-status is-good">Healthy</p>
      </Drawer>
      <ConfirmDialog open={confirmOpen} title="Delete workspace?" description="This is a demonstration. No workspace will actually be deleted." confirmText="Delete" danger onCancel={() => setConfirmOpen(false)} onConfirm={() => setConfirmOpen(false)} />
    </div>
  );
}
