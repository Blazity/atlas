import { stat } from "node:fs/promises";
import path from "node:path";

import { normalizePath } from "./config.js";
import { repoPath } from "./repo.js";

const day = 24 * 60 * 60 * 1000;

function advisory(code, message, ...details) {
  return { code, message, details, severity: "advisory", fixable: false };
}

// A heading owns only its own section. A nested heading can carry independent
// metadata, and examples inside fenced code never describe real decisions.
export function memoryEntries(file, content) {
  const lines = content.split(/\r?\n/u);
  const entries = [];
  let fence;
  let entry;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence) && line.trim() === marker) fence = null;
    }
    const heading = !fence && /^ {0,3}#{1,6}\s+(.+)/u.exec(line);
    if (!heading) {
      if (entry) entry.body.push(line);
      continue;
    }
    entry = null;
    const comment = lines[index + 1] ?? "";
    if (!/^\s*<!--\s*atlas:/u.test(comment)) continue;

    const raw = /^\s*<!--\s*atlas:\s*(.*?)\s*-->\s*$/u.exec(comment)?.[1];
    const fields = new Map();
    let malformed = raw === undefined;
    for (const token of raw?.match(/\S+/gu) ?? []) {
      const match = /^([a-z][a-z0-9-]*)=(.+)$/u.exec(token);
      if (!match || fields.has(match[1])) {
        malformed = true;
        break;
      }
      fields.set(match[1], match[2]);
    }
    entry = {
      heading: heading[1].trim(), file, line: index + 1, malformed,
      id: fields.get("id"), verified: fields.get("verified"),
      cites: fields.get("cites")?.split(",") ?? [],
      successor: fields.get("superseded-by"), body: []
    };
    entries.push(entry);
    index += 1; // The metadata line belongs to the heading.
  }
  return entries;
}

function verificationDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

async function missingCitation(root, cite) {
  if (!cite || path.win32.isAbsolute(cite)) return true;
  const relative = path.posix.normalize(normalizePath(cite));
  if (relative === ".." || relative.startsWith("../")) return true;
  try {
    await stat(repoPath(root, relative));
    return false;
  } catch (error) {
    return error.code === "ENOENT" || error.code === "ENOTDIR";
  }
}

function location(entry) {
  return `${entry.file}:${entry.line}`;
}

export async function memoryFindings(root, entries, now = Date.now()) {
  const findings = [];
  const byId = new Map();
  const byBody = new Map();
  for (const entry of entries) {
    if (entry.malformed) {
      findings.push(advisory("malformed-memory-metadata",
        `Check the Atlas comment below memory heading "${entry.heading}".`, `${entry.file}:${entry.line + 1}`));
      continue;
    }
    const label = entry.id ?? entry.heading;
    if (entry.id) {
      const previous = byId.get(entry.id);
      if (previous) {
        findings.push(advisory("duplicate-memory-id", `Give each memory entry its own id. Found ${entry.id} twice.`,
          location(previous), location(entry)));
      } else {
        byId.set(entry.id, entry);
      }
    }
    if (entry.verified !== undefined) {
      const verified = verificationDate(entry.verified);
      if (verified === null) {
        findings.push(advisory("malformed-memory-metadata",
          `Invalid verified date ${entry.verified} for memory entry ${label}. Use YYYY-MM-DD.`, location(entry)));
      } else if (!entry.successor && Math.floor((now - verified) / day) > 90) {
        findings.push(advisory("stale-memory", `Recheck memory entry ${label}, last verified ${entry.verified}.`, location(entry)));
      }
    }
    const missing = [];
    for (const cite of entry.cites) {
      if (await missingCitation(root, cite)) missing.push(`missing: ${cite}`);
    }
    if (missing.length) {
      findings.push(advisory("broken-citation", `Check the repository paths cited by memory entry ${label}.`,
        location(entry), ...missing));
    }

    // Only compare active text. Similar wording can describe different rules.
    const body = entry.body.join("\n").trim();
    if (body && !entry.successor) {
      const previous = byBody.get(body);
      if (previous) {
        findings.push(advisory("duplicate-memory-entry", "Review repeated memory text.",
          location(previous), location(entry)));
      } else {
        byBody.set(body, entry);
      }
    }
  }

  return [...findings, ...replacementFindings(entries, byId)];
}

function replacementFindings(entries, byId) {
  const findings = [];
  const visited = new Set();
  for (const entry of entries) {
    if (!entry.successor || entry.malformed) continue;
    if (!byId.has(entry.successor)) {
      findings.push(advisory("dangling-supersede",
        `The replacement for memory entry ${entry.id ?? entry.heading} refers to unknown id ${entry.successor}.`, location(entry)));
      continue;
    }
    const chain = new Set();
    let current = entry;
    while (current && !visited.has(current)) {
      visited.add(current);
      chain.add(current);
      current = byId.get(current.successor);
    }
    if (chain.has(current)) {
      findings.push(advisory("circular-supersede", "Memory replacement links form a cycle.", location(current)));
    }
  }
  return findings;
}
