import { lstat } from "node:fs/promises";
import path from "node:path";

import { normalizePath, resolveArtifactPath } from "./config.js";
import { compareVersions } from "./version.js";

const aliases = [
  { from: "docs/superpowers/plans", to: "docs/plans", target: "plans" },
  { from: "docs/superpowers/specs", to: "docs/specs", target: "research" }
];

function isLegacy(config) {
  return config.atlasVersion === undefined || compareVersions(config.atlasVersion, "0.4.0") < 0;
}

// A new alias makes future repairs move documents. Only opt in automatically
// when the directory is absent and no existing mapping covers it.
export async function occupiedAliases(repoRoot, config) {
  const occupied = new Set();
  if (!isLegacy(config)) return occupied;
  // An absent directory may be created by another action in this same repair.
  const workspacePaths = Object.keys(config.paths)
    .filter((key) => typeof config.paths[key] === "string")
    .map((key) => path.resolve(repoRoot, resolveArtifactPath(config, key)));
  for (const { from, to } of aliases) {
    if (!Object.hasOwn(config.pathAliases, from) || Object.hasOwn(config.pathAliases, to)) continue;
    const candidate = path.resolve(repoRoot, to);
    if (workspacePaths.some((dir) => dir === candidate || dir.startsWith(candidate + path.sep) || candidate.startsWith(dir + path.sep))) {
      occupied.add(to);
      continue;
    }
    try {
      await lstat(candidate);
      occupied.add(to);
    } catch (error) {
      if (error.code !== "ENOENT") occupied.add(to);
    }
  }
  return occupied;
}

function migrateAliases(config, occupied) {
  const pathAliases = { ...config.pathAliases };
  const conflicts = [];
  const changes = [];
  if (isLegacy(config)) {
    for (const { from, to, target } of aliases) {
      if (!Object.hasOwn(pathAliases, from)) continue;
      const overlaps = Object.keys(pathAliases).some((key) => {
        if (key === to) return false;
        const alias = path.posix.normalize(normalizePath(key));
        return alias === to || alias.startsWith(to + "/") || to.startsWith(alias + "/");
      });
      if (pathAliases[from] !== target || (Object.hasOwn(pathAliases, to) && pathAliases[to] !== target)
          || occupied.has(to) || overlaps) {
        conflicts.push({ from, oldDefault: `${from} -> ${target}`, newDefault: `${to} -> ${target}`, currentValue: pathAliases[from] });
        continue;
      }
      delete pathAliases[from];
      pathAliases[to] = target;
      changes.push(`${from} to ${to}`);
    }
  }
  return { config: { ...config, pathAliases }, changed: changes.length > 0, changes, conflicts };
}

export const configMigrations = [{ id: "pre-0.4-path-aliases", apply: migrateAliases }];

export function planConfigMigrations(config, occupied = new Set()) {
  const applied = [];
  const conflicts = [];
  for (const migration of configMigrations) {
    const result = migration.apply(config, occupied);
    config = result.config;
    if (result.changed) {
      applied.push({ id: migration.id, changes: result.changes });
    }
    conflicts.push(...result.conflicts);
  }
  return { config, applied, conflicts };
}
