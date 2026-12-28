import { lstat, readFile } from "node:fs/promises";
import path from "node:path";

import { normalizePath, resolveArtifactPath } from "./config.js";

// Check ordinary local Markdown links in the two entry points and the guides
// they name. Stop there so linking a docs site never starts a repository crawl.
export async function brokenContextLinks(repoRoot, config) {
  const memory = resolveArtifactPath(config, "memory");
  const indexes = ["AGENTS.md", normalizePath(path.join(memory, "README.md"))];
  const guides = new Set();
  const checked = new Set();
  const missing = [];

  async function inspect(source, follow) {
    if (checked.has(source)) return;
    checked.add(source);
    if (await localKind(repoRoot, source) !== "file") return;

    let content;
    try {
      content = await readFile(path.join(repoRoot, source), "utf8");
    } catch {
      return;
    }

    for (const { target, line } of localLinks(source, content)) {
      const kind = await localKind(repoRoot, target);
      if (kind === "missing") {
        missing.push({ source, line, target });
      } else if (follow && kind === "file" && target.endsWith(".md")) {
        guides.add(target);
      }
    }
  }

  for (const index of indexes) await inspect(index, true);
  for (const guide of guides) await inspect(guide, false);
  return missing;
}

// Resolve each component without following links. An unreadable or external
// file gives us no reliable evidence that a reference is missing.
async function localKind(root, relative) {
  if (path.isAbsolute(relative) || relative === ".." || relative.startsWith("../")) return null;
  let current = root;
  let info;
  for (const part of relative.split("/")) {
    if (part === ".git" || part === "node_modules") return null;
    current = path.join(current, part);
    try {
      info = await lstat(current);
    } catch (error) {
      return error.code === "ENOENT" || error.code === "ENOTDIR" ? "missing" : null;
    }
    if (info.isSymbolicLink()) return null;
  }
  return info.isFile() ? "file" : null;
}

function* localLinks(source, content) {
  let fence;
  let inComment = false;
  const lines = content.split(/\r?\n/u);
  for (const [index, raw] of lines.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(raw)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && raw.trim() === marker) fence = null;
      continue;
    }
    if (inComment) {
      if (raw.includes("-->")) inComment = false;
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    if (/^(?: {4}|\t)/u.test(raw)) continue;
    const line = raw.replace(/`[^`]*`/gu, "").replace(/<!--.*?-->/gu, "");
    if (line.includes("<!--")) {
      inComment = true;
      continue;
    }
    for (const match of line.matchAll(/(?<![!\\])\[[^[\]]*\]\(([^\s()<>?#]+)(?:[?#][^\s()]*)?\)/gu)) {
      const href = match[1];
      if (/^(?:\/|[a-z][a-z\d+.-]*:)|[%\\{}]/iu.test(href)) continue;
      const target = path.posix.join(path.posix.dirname(source), href);
      yield { target, line: index + 1 };
    }
  }
}
