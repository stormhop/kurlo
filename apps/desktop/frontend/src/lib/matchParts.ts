export type MatchPart = { text: string; match: boolean };

export function matchParts(text: string, query: string): MatchPart[] {
  const needle = query.trim().toLowerCase();
  const haystack = text.toLowerCase();
  if (!needle || haystack.length !== text.length) return [{ text, match: false }];
  const parts: MatchPart[] = [];
  let from = 0;
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, from)) {
    if (at > from) parts.push({ text: text.slice(from, at), match: false });
    from = at + needle.length;
    parts.push({ text: text.slice(at, from), match: true });
  }
  if (from < text.length || !parts.length) parts.push({ text: text.slice(from), match: false });
  return parts;
}
