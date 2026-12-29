import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { runCli } from "../src/cli.js";
import { createDefaultConfig, managedSkillNames } from "../src/config.js";
import { packageVersion } from "../src/version.js";
import { commitAll, temporaryRepo } from "./helpers/git.js";

async function workspace(t) {
  const cwd = await temporaryRepo(t);
  const config = { ...createDefaultConfig(), managedSkills: managedSkillNames };
  config.paths.skills = "tools";
  await mkdir(path.join(cwd, ".ai"));
  await writeFile(path.join(cwd, ".ai/config.json"), JSON.stringify(config));
  await commitAll(cwd);
  assert.equal((await runCli(["init", "--ci"], { cwd })).exitCode, 0);
  return cwd;
}

test("all managed skills require the exact CLI and offer both mismatch choices before use", async (t) => {
  const cwd = await workspace(t);
  const version = (await runCli(["--version"], { cwd })).stdout.trim();
  assert.equal(version, packageVersion);
  for (const name of managedSkillNames) {
    const source = await readFile(new URL(`../skills/${name}/SKILL.md`, import.meta.url), "utf8");
    const installed = await readFile(path.join(cwd, ".ai/tools", name, "SKILL.md"), "utf8");
    assert.equal(installed, source);
    assert.ok(source.split("\n---\n")[0].includes(`  atlas-cli-version: "${version}"`), name);
    const preface = source.split("\n## ")[1];
    assert.ok(preface.includes(`@blazity-atlas/core@${version}`), name);
    assert.match(preface, /--version/);
    assert.match(preface, /upgrade the CLI/i);
    assert.match(preface, /downgrade this skill/i);
    assert.match(preface, /wait for approval/i);
    assert.doesNotMatch(source, /@latest/);
  }
});

test("doctor reports a mismatched pin even for an adopted customization without changing it", async (t) => {
  const cwd = await workspace(t);
  const file = path.join(cwd, ".ai/tools/atlas-propose/SKILL.md");
  for (const required of ["0.1.0", "99.0.0", "1.0.0-beta.2"]) {
    const content = `---\nname: atlas-propose\nmetadata:\n  atlas-cli-version: "${required}"\n---\nLocal instructions.\n`;
    await writeFile(file, content);
    await commitAll(cwd);
    assert.equal((await runCli(["doctor", "--adopt-skills"], { cwd })).exitCode, 0);
    const report = await runCli(["doctor", "--json"], { cwd });
    const mismatches = JSON.parse(report.stdout).findings.filter((f) => f.code === "skill-version-mismatch");
    assert.equal(mismatches.length, 1);
    assert.equal(mismatches[0].file, ".ai/tools/atlas-propose/SKILL.md");
    assert.ok(mismatches[0].message.includes(required));
    assert.ok(mismatches[0].message.includes(packageVersion));
    assert.equal(mismatches[0].fixable, false);
    assert.equal(report.exitCode, 0);
    assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
    assert.equal(await readFile(file, "utf8"), content);
  }
});

test("the checker ignores pins in examples and project-owned skills", async (t) => {
  const cwd = await workspace(t);
  const local = path.join(cwd, ".ai/tools/verify-checkout");
  await mkdir(local);
  const example = '---\nname: verify-checkout\nmetadata:\n  atlas-cli-version: "1.2.3"\n---\n';
  await writeFile(path.join(local, "SKILL.md"), example);
  const file = path.join(cwd, ".ai/tools/atlas-setup/SKILL.md");
  await writeFile(file, (await readFile(file, "utf8")) + "\n" + example);
  await writeFile(path.join(cwd, ".ai/tools/atlas-review/SKILL.md"), example.replace("metadata:", "other:"));
  const report = await runCli(["doctor", "--json"], { cwd });
  assert.equal(report.exitCode, 0);
  assert.doesNotMatch(report.stdout, /skill-version-mismatch/);
  assert.match(report.stdout, /customized-skill/);
});

test("adopted pins with YAML comments and CRLF remain visible", async (t) => {
  const cwd = await workspace(t);
  const file = path.join(cwd, ".ai/tools/atlas-propose/SKILL.md");
  for (const value of ['"0.6.0"', "'0.6.0'", "0.6.0"]) {
    await writeFile(file, ["---", "metadata: # release", "  # pinned", "  atlas-cli-version: " + value + " # preserve", "---", "Local"].join("\r\n"));
    await commitAll(cwd);
    await runCli(["doctor", "--adopt-skills"], { cwd });
    const result = await runCli(["doctor", "--json"], { cwd });
    const mismatches = JSON.parse(result.stdout).findings.filter((f) => f.code === "skill-version-mismatch");
    assert.equal(mismatches.length, 1);
    assert.ok(mismatches[0].message.includes("0.6.0"));
  }
});
