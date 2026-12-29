import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { runCli } from "../src/cli.js";
import { createConfigForTemplate } from "../src/config.js";
import { packageVersion } from "../src/version.js";
import { commitAll, createGitRepo } from "./helpers/git.js";

async function project(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), "atlas-adoption-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await createGitRepo(cwd);
  return cwd;
}

for (const version of ["0.3.0", undefined]) {
  test(`an upgrade from ${version ?? "an unstamped config"} keeps the project's aliases`, async (t) => {
    const cwd = await project(t);
    const config = createConfigForTemplate("standard", ".team");
    config.atlasVersion = version;
    config.pathAliases = {
      "docs/superpowers/plans": "plans",
      "docs/superpowers/specs": "research",
      "handbook/decisions": "decisions/adrs"
    };
    const file = path.join(cwd, ".team/config.json");
    await mkdir(path.dirname(file));
    await writeFile(file, JSON.stringify(config));
    const decision = path.join(cwd, "handbook/decisions/001.md");
    await mkdir(path.dirname(decision), { recursive: true });
    await writeFile(decision, "Keep the original ADR.");
    await commitAll(cwd);
    const init = await runCli(["init", "--ci", "--root", ".team"], { cwd });
    assert.equal(init.exitCode, 0);
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { ...config, atlasVersion: packageVersion });
    await commitAll(cwd);
    assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")).pathAliases, config.pathAliases);
    assert.equal(await readFile(decision, "utf8"), "Keep the original ADR.");
    await assert.rejects(readFile(path.join(cwd, ".team/decisions/adrs/001.md")), { code: "ENOENT" });
  });
}

test("initial setup and subsequent repair leave existing plans, specs and ADRs in place", async (t) => {
  const cwd = await project(t);
  const documents = ["docs/superpowers/plans", "docs/superpowers/specs", "docs/adrs", "docs/plans", "docs/specs", "docs/api"];
  for (const dir of documents) {
    await mkdir(path.join(cwd, dir), { recursive: true });
    await writeFile(path.join(cwd, dir, "contract.md"), dir);
  }
  await commitAll(cwd);
  const args = ["init", "--ci", "--template", "library"];
  const preview = await runCli([...args, "--dry-run"], { cwd });
  assert.equal(preview.exitCode, 0);
  assert.doesNotMatch(preview.stdout, /Would move/i);
  assert.equal((await runCli(args, { cwd })).exitCode, 0);
  await commitAll(cwd);
  assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
  assert.equal((await runCli(args, { cwd })).exitCode, 0);
  for (const dir of documents) {
    assert.equal(await readFile(path.join(cwd, dir, "contract.md"), "utf8"), dir);
  }
  const skill = await readFile(path.join(cwd, ".ai/skills/atlas-setup/SKILL.md"), "utf8");
  assert.match(skill, /Superpowers/);
  assert.match(skill, /ADR/);
});

test("first repair leaves an existing ADR directory outside the managed aliases", async (t) => {
  const cwd = await project(t);
  await mkdir(path.join(cwd, "docs/adrs"), { recursive: true });
  await writeFile(path.join(cwd, "docs/adrs/0001.md"), "Keep this decision.");
  await commitAll(cwd);
  assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
  const config = JSON.parse(await readFile(path.join(cwd, ".ai/config.json"), "utf8"));
  assert.equal(config.pathAliases["docs/adrs"], undefined);
  assert.equal(config.pathAliases["docs/plans"], "plans");
  assert.equal(await readFile(path.join(cwd, "docs/adrs/0001.md"), "utf8"), "Keep this decision.");
});

test("a workspace under docs never aliases its own planning paths", async (t) => {
  const cwd = await project(t);
  assert.equal((await runCli(["init", "--ci", "--root", "docs"], { cwd })).exitCode, 0);
  const config = JSON.parse(await readFile(path.join(cwd, "docs/config.json"), "utf8"));
  assert.deepEqual(config.pathAliases, {});
  assert.equal((await runCli(["doctor"], { cwd })).exitCode, 0);
});

for (const args of [["init", "--ci"], ["doctor", "--fix"], ["doctor", "--fix", "--force", "--reset-skills"]]) {
  test(`${args.join(" ")} preserves documents under configured aliases during a real repair`, async (t) => {
    const cwd = await project(t);
    const config = createConfigForTemplate("standard", ".team");
    config.pathAliases = {
      "docs/superpowers/plans": "plans",
      "docs/superpowers/specs": "research",
      "handbook/decisions": "decisions/adrs"
    };
    await mkdir(path.join(cwd, ".team"));
    const configPath = path.join(cwd, ".team/config.json");
    await writeFile(configPath, JSON.stringify(config));
    await commitAll(cwd);
    assert.equal((await runCli(["init", "--ci", "--root", ".team"], { cwd })).exitCode, 0);
    for (const dir of Object.keys(config.pathAliases)) {
      await mkdir(path.join(cwd, dir, "nested"), { recursive: true });
      await writeFile(path.join(cwd, dir, "nested/record.md"), dir);
    }
    const missing = path.join(cwd, ".team/skills/atlas-compact/SKILL.md");
    await rm(missing);
    await commitAll(cwd);
    const preview = await runCli(["init", "--dry-run"], { cwd });
    assert.equal(preview.exitCode, 0);
    assert.doesNotMatch(preview.stdout, /Would move/i);
    const repaired = await runCli(args, { cwd });
    assert.equal(repaired.exitCode, 0, repaired.stdout + repaired.stderr);
    assert.match(await readFile(missing, "utf8"), /name: atlas-compact/);
    for (const [dir, target] of Object.entries(config.pathAliases)) {
      assert.equal(await readFile(path.join(cwd, dir, "nested/record.md"), "utf8"), dir);
      await assert.rejects(readFile(path.join(cwd, ".team", target, "nested/record.md")), { code: "ENOENT" });
    }
    assert.deepEqual(JSON.parse(await readFile(configPath, "utf8")).pathAliases, config.pathAliases);
    assert.equal((await runCli(["doctor"], { cwd })).exitCode, 0);
  });
}
