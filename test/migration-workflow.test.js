import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { runCli } from "../src/cli.js";
import { configMigrations } from "../src/migrations.js";
import { packageVersion } from "../src/version.js";
import { commitAll, createGitRepo } from "./helpers/git.js";

async function legacyWorkspace(t, customize = () => {}) {
  const cwd = await mkdtemp(path.join(tmpdir(), "atlas-alias-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await createGitRepo(cwd);
  const init = await runCli(["init", "--ci", "--root", ".team"], { cwd });
  assert.equal(init.exitCode, 0);
  const file = path.join(cwd, ".team/config.json");
  const config = JSON.parse(await readFile(file, "utf8"));
  config.atlasVersion = "0.3.0";
  config.pathAliases = { "docs/superpowers/plans": "plans", "docs/superpowers/specs": "research" };
  config.managedSkills = ["atlas-setup"];
  config.paths.results = null;
  config.extension = { feature: true };
  customize(config);
  const original = JSON.stringify(config, null, 2) + "\n";
  await writeFile(file, original);
  await commitAll(cwd);
  return { cwd, file, original, config };
}

test("a dry run previews old alias changes and repair is idempotent under a custom root", async (t) => {
  const { cwd, file, original, config } = await legacyWorkspace(t);
  const before = await runCli(["doctor", "--json"], { cwd });
  assert.equal(before.exitCode, 1);
  const finding = JSON.parse(before.stdout).findings.find((f) => f.code === "config-migration-available");
  assert.equal(finding.fixable, true);
  assert.match(finding.message, /docs\/plans/);
  const preview = await runCli(["init", "--dry-run"], { cwd });
  assert.match(preview.stdout, /Would update\s+\.team\/config\.json/);
  assert.equal(await readFile(file, "utf8"), original);
  assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
  const after = await readFile(file, "utf8");
  assert.deepEqual(JSON.parse(after), {
    ...config, atlasVersion: packageVersion, pathAliases: { "docs/plans": "plans", "docs/specs": "research" }
  });
  assert.equal((await runCli(["doctor"], { cwd })).exitCode, 0);
  await runCli(["doctor", "--fix"], { cwd });
  assert.equal(await readFile(file, "utf8"), after);
});

test("doctor refuses to apply a migration in a dirty worktree", async (t) => {
  const { cwd, file, original } = await legacyWorkspace(t);
  await writeFile(path.join(cwd, "draft.md"), "in progress");
  const repair = await runCli(["doctor", "--fix"], { cwd });
  assert.equal(repair.exitCode, 2);
  assert.match(repair.stderr, /dirty/);
  assert.equal(await readFile(file, "utf8"), original);
});

test("an existing docs folder cannot become a new source of moves during a config upgrade", async (t) => {
  const { cwd, file } = await legacyWorkspace(t);
  const docs = path.join(cwd, "docs/plans");
  await mkdir(docs, { recursive: true });
  const doc = path.join(docs, "existing.md");
  await writeFile(doc, "owned by another tool");
  await commitAll(cwd);
  const before = await runCli(["doctor", "--json"], { cwd });
  const conflict = JSON.parse(before.stdout).findings.find((f) => f.code === "config-migration-conflict");
  assert.equal(conflict.severity, "advisory");
  assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
  const config = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(config.pathAliases, { "docs/superpowers/plans": "plans", "docs/specs": "research" });
  assert.equal((await runCli(["doctor"], { cwd })).exitCode, 0);
  assert.equal(await readFile(doc, "utf8"), "owned by another tool");
});

test("repair leaves both sides of a conflicting custom mapping intact", async (t) => {
  const { cwd, file, config } = await legacyWorkspace(t, (original) => {
    original.pathAliases["docs/superpowers/specs"] = "references";
    original.pathAliases["docs/plans"] = "handbook";
  });
  const result = await runCli(["doctor", "--fix"], { cwd });
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /config-migration-conflict/);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).pathAliases, config.pathAliases);
});

test("key order alone does not trigger a configuration write", async (t) => {
  const { cwd, file, original } = await legacyWorkspace(t, (config) => { config.atlasVersion = packageVersion; });
  configMigrations.unshift({
    id: "reorder-only",
    apply(config) {
      return { config: Object.fromEntries(Object.entries(config).reverse()), changed: false, conflicts: [] };
    }
  });
  t.after(() => configMigrations.shift());
  const check = await runCli(["doctor"], { cwd });
  assert.equal(check.exitCode, 0);
  assert.doesNotMatch(check.stdout, /config-migration-available/);
  assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
  assert.equal(await readFile(file, "utf8"), original);
});

test("repair never aliases a directory it is about to create for the workspace", async (t) => {
  const { cwd, file } = await legacyWorkspace(t, (config) => {
    config.artifactRoot = "docs";
    config.pathAliases = { "docs/superpowers/plans": "plans" };
  });
  const result = await runCli(["doctor", "--fix"], { cwd });
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /config-migration-conflict/);
  const updated = JSON.parse(await readFile(file, "utf8"));
  assert.equal(updated.pathAliases["docs/plans"], undefined);
  assert.equal(updated.pathAliases["docs/superpowers/plans"], "plans");
  await writeFile(path.join(cwd, "docs/plans/feature.md"), "Keep this plan.");
  const recheck = await runCli(["doctor"], { cwd });
  assert.doesNotMatch(recheck.stdout, /alias-target-collision|misplaced-alias-file/);
});
