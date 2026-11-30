// A quoted span is part of one token, including in free text or an unknown qualifier.
const tokens = /(?:"(?:\\.|[^"\\])*"|"(?:\\.|[^"\\])*\\?$|[^\s"]|")+/g;
const qualifier = /^([a-z\d_-]+):("(?:\\.|[^"\\])*"|[^\s"]+)$/i;

export function searchQualifierTokens(raw: string, allowedKeys?: readonly string[]) {
  return [...raw.matchAll(tokens)].map(({ 0: rawToken, index }) => {
    const match = qualifier.exec(rawToken);
    const key = match?.[1].toLowerCase();
    if (!match || !key || (allowedKeys && !allowedKeys.some(allowed => allowed.toLowerCase() === key))) {
      return { raw: rawToken, index };
    }
    const literal = match[2];
    const value = literal.startsWith('"') ? literal.slice(1, -1).replace(/\\(["\\])/g, "$1") : literal;
    return { raw: rawToken, index, qualifier: { key, value, literal } };
  });
}

export function parseSearchQuery(raw: string, allowedKeys?: readonly string[]): { text: string; qualifiers: Record<string, string[]> } {
  const text: string[] = [];
  const qualifiers: Record<string, string[]> = Object.create(null);
  for (const token of searchQualifierTokens(raw, allowedKeys)) {
    if (!token.qualifier) text.push(token.raw);
    else (qualifiers[token.qualifier.key] ??= []).push(token.qualifier.value);
  }
  return { text: text.join(" "), qualifiers };
}

export function setSearchQualifier(raw: string, key: string, value: string | null): string {
  if (!/^[a-z\d_-]+$/i.test(key)) return raw;
  key = key.toLowerCase();
  const literal = value !== null && (!value || /[\s"\\]/.test(value)) ? `"${value.replace(/["\\]/g, "\\$&")}"` : value;
  let replacement = literal === null ? null : `${key}:${literal}`;
  const parts: string[] = [];
  for (const token of searchQualifierTokens(raw)) {
    if (token.qualifier?.key === key) {
      if (replacement !== null) parts.push(replacement);
      replacement = null;
    } else parts.push(token.raw);
  }
  if (replacement !== null) parts.push(replacement);
  return parts.join(" ");
}

export function toggleSearchQualifier(raw: string, key: string, value: string): string {
  const values = parseSearchQuery(raw, [key]).qualifiers[key.toLowerCase()];
  return setSearchQualifier(raw, key, values?.includes(value) ? null : value);
}
