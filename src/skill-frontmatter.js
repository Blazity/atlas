import { parseVersion } from "./version.js";

// Keep physical line numbers for diagnostics. Only the opening header counts.
export function parseFrontmatter(content) {
  const lines = content.split(/\r?\n/u);
  if (lines[0]?.trim() !== "---") return null;
  const end = lines.findIndex((line, index) => index > 0 && /^(?:---|\.\.\.)[ \t]*$/u.test(line));
  if (end < 0) return null;
  return { lines: lines.slice(1, end).map((text, index) => ({ text, line: index + 2 })) };
}

// Accept the block mapping emitted by Atlas, including simple YAML comments.
// Unsupported or ambiguous declarations cannot establish compatibility.
export function skillVersion(content) {
  const header = parseFrontmatter(content);
  if (!header) return null;
  let metadata = false;
  let indent;
  let pin;
  for (const { text } of header.lines) {
    if (/^\s*(?:#.*)?$/u.test(text)) continue;
    if (/^\S/u.test(text)) {
      metadata = /^metadata:\s*(?:#.*)?$/u.test(text);
      indent = undefined;
      continue;
    }
    if (!metadata) continue;
    const depth = text.length - text.trimStart().length;
    indent ??= depth;
    if (depth !== indent) continue;
    const key = /^atlas-cli-version:[ \t]*(.*)$/u.exec(text.trimStart());
    if (!key) continue;
    if (pin !== undefined) return null;
    const match = /^(["']?)([\w.-]+)\1(?:[ \t]+#.*)?[ \t]*$/u.exec(key[1]);
    if (!match || !parseVersion(match[2])) return null;
    pin = match[2];
  }
  return pin ?? null;
}
