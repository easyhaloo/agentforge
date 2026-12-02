import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { parseSearchQuery, setSearchQualifier } from "../ui";

/** Read older deep links whose filters predate the qualifier search box. */
export function readListQuery(params: URLSearchParams, aliases: Readonly<Record<string, string>> = {}): string {
  let query = params.get("q") ?? "";
  const { qualifiers } = parseSearchQuery(query, Object.keys(aliases));
  for (const [key, parameter] of Object.entries(aliases)) {
    const value = params.get(parameter);
    if (value && !qualifiers[key]) query = setSearchQualifier(query, key, value);
  }
  return query;
}

/** Filters live in q. The draft drives menu selection while typing and commits on debounce or explicit submission. */
export function useListSearch(aliases: Readonly<Record<string, string>> = {}) {
  const [params, setParams] = useSearchParams();
  const query = readListQuery(params, aliases);
  const [previousParams, setPreviousParams] = useState(params);
  const [draft, setDraft] = useState(query);
  if (previousParams !== params) {
    setPreviousParams(params);
    setDraft(query);
  }

  function queryParams(value: string) {
    const next = new URLSearchParams(params);
    for (const parameter of Object.values(aliases)) next.delete(parameter);
    next.delete("offset");
    if (value) next.set("q", value);
    else next.delete("q");
    return next;
  }

  function submit(value: string, replace = true) {
    if (value === query) return;
    setParams(queryParams(value), { replace, preventScrollReset: true, flushSync: true });
  }

  function select(key: string, value: string | null) {
    const next = setSearchQualifier(draft, key, value);
    setDraft(next);
    submit(next, false);
  }

  function setOffset(offset: number) {
    const next = new URLSearchParams(params);
    if (offset > 0) next.set("offset", String(offset));
    else next.delete("offset");
    setParams(next, { preventScrollReset: true });
  }

  return { params, setParams, query, draft, setDraft, queryParams, submit, select, setOffset };
}
