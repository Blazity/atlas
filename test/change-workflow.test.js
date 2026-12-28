import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { runCli } from "../src/cli.js";
import { createConfigForTemplate, getTemplateNames } from "../src/config.js";
import { analyzeContextSizes } from "../src/context-size.js";
import { commitAll, createGitRepo } from "./helpers/git.js";

async function workspace(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), "atlas-change-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await createGitRepo(cwd);
  return cwd;
}

const check = "Check every original requirement against observed behavior, including a counterexample. State any unverified scope.";
const proposal = "atlas-propose/SKILL.md";

for (const template of getTemplateNames()) {
  test(`${template} verifies the request without installing a proposal workflow`, async (t) => {
    const cwd = await workspace(t);
    const init = await runCli(["init", "--ci", "--template", template], { cwd });
    assert.equal(init.exitCode, 0);
    const instructions = await readFile(path.join(cwd, "AGENTS.md"), "utf8");
    assert.ok(instructions.includes(check));
    assert.doesNotMatch(instructions, /atlas-propose/);
    const skills = await readdir(path.join(cwd, ".ai/skills"));
    assert.deepEqual(skills.sort(), template === "minimal"
      ? ["atlas-compact", "atlas-setup"]
      : ["atlas-compact", "atlas-review", "atlas-setup"]);
    const lock = JSON.parse(await readFile(path.join(cwd, ".ai/atlas.lock.json"), "utf8"));
    assert.equal(lock.files[`.ai/skills/${proposal}`], undefined);
  });
}

test("a proposal skill can be selected without enabling planning, review or setup", async (t) => {
  const cwd = await workspace(t);
  const config = createConfigForTemplate("minimal", ".team");
  config.managedSkills = ["atlas-propose"];
  config.paths.skills = "tools";
  await mkdir(path.join(cwd, ".team"));
  await writeFile(path.join(cwd, ".team/config.json"), JSON.stringify(config));
  await commitAll(cwd);
  const init = await runCli(["init", "--ci", "--root", ".team"], { cwd });
  assert.equal(init.exitCode, 0, init.stdout + init.stderr);
  assert.doesNotMatch(init.stdout, /paste this to your coding agent/);
  const relative = `.team/tools/${proposal}`;
  const packaged = await readFile(new URL("../skills/atlas-propose/SKILL.md", import.meta.url), "utf8");
  assert.match(packaged, /^---\nname: atlas-propose\n/);
  assert.match(packaged, /^disable-model-invocation: true$/m);
  assert.equal(await readFile(path.join(cwd, relative), "utf8"), packaged);
  assert.deepEqual(await readdir(path.join(cwd, ".team/tools")), ["atlas-propose"]);
  const entries = await readdir(path.join(cwd, ".team"));
  for (const dir of ["plans", "research", "decisions", "results"]) {
    assert.ok(!entries.includes(dir));
  }

  const lock = JSON.parse(await readFile(path.join(cwd, ".team/atlas.lock.json"), "utf8"));
  assert.deepEqual(Object.keys(lock.files), [relative]);
  const report = await analyzeContextSizes(cwd, config);
  const skills = report.entries.filter((item) => item.category === "managed-skill");
  assert.deepEqual(skills.map((item) => item.relativePath), [relative]);
  assert.equal(skills[0].promptLoaded, false);

  const local = packaged + "\nProject convention.\n";
  await writeFile(path.join(cwd, relative), local);
  await commitAll(cwd);
  const repair = await runCli(["doctor", "--fix"], { cwd });
  assert.equal(repair.exitCode, 0);
  assert.match(repair.stdout, /customized-skill/);
  assert.equal(await readFile(path.join(cwd, relative), "utf8"), local);
  await rm(path.join(cwd, relative));
  await commitAll(cwd);
  assert.equal((await runCli(["doctor"], { cwd })).exitCode, 1);
  assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
  assert.equal(await readFile(path.join(cwd, relative), "utf8"), packaged);
});

test("existing instructions gain the requirement check once and preserve project text", async (t) => {
  const cwd = await workspace(t);
  const file = path.join(cwd, "AGENTS.md");
  const existing = "# Project\n\nRead the shipping contract.\n";
  await writeFile(file, existing);
  await commitAll(cwd);
  assert.equal((await runCli(["init", "--ci"], { cwd })).exitCode, 0);
  const first = await readFile(file, "utf8");
  assert.ok(first.startsWith(existing));
  assert.equal(first.split(check).length, 2);
  await commitAll(cwd);
  assert.equal((await runCli(["init", "--ci"], { cwd })).exitCode, 0);
  assert.equal(await readFile(file, "utf8"), first);
});

test("opting in and out on an existing workspace preserves the installed skill and local edits", async (t) => {
  const cwd = await workspace(t);
  assert.equal((await runCli(["init", "--ci"], { cwd })).exitCode, 0);
  const configPath = path.join(cwd, ".ai/config.json");
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const file = path.join(cwd, ".ai/skills", proposal);
  config.managedSkills = ["atlas-setup", "atlas-review", "atlas-compact", "atlas-propose"];
  await writeFile(configPath, JSON.stringify(config));
  await commitAll(cwd);

  const before = await runCli(["doctor"], { cwd });
  assert.equal(before.exitCode, 1);
  assert.match(before.stdout, /missing-proposal-skill/);
  assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
  const original = await readFile(file, "utf8");
  assert.match(original, /name: atlas-propose/);
  assert.equal((await runCli(["doctor"], { cwd })).exitCode, 0);

  const custom = original + "\nCheck the project contract.\n";
  await writeFile(file, custom);
  await commitAll(cwd);
  const adopt = await runCli(["doctor", "--adopt-skills"], { cwd });
  assert.equal(adopt.exitCode, 0);
  assert.match(adopt.stdout, /atlas-propose\/SKILL\.md/);
  assert.doesNotMatch((await runCli(["doctor"], { cwd })).stdout, /customized-skill/);

  delete config.managedSkills;
  await writeFile(configPath, JSON.stringify(config));
  await commitAll(cwd);
  assert.equal((await runCli(["doctor", "--fix", "--reset-skills"], { cwd })).exitCode, 0);
  assert.equal(await readFile(file, "utf8"), custom);
  const lock = JSON.parse(await readFile(path.join(cwd, ".ai/atlas.lock.json"), "utf8"));
  assert.equal(lock.files[`.ai/skills/${proposal}`], undefined);
});

test("checking the original request is independent of managed skills", async (t) => {
  const cwd = await workspace(t);
  const config = createConfigForTemplate("minimal");
  config.managedSkills = [];
  await mkdir(path.join(cwd, ".ai"));
  await writeFile(path.join(cwd, ".ai/config.json"), JSON.stringify(config));
  await commitAll(cwd);
  assert.equal((await runCli(["init", "--ci"], { cwd })).exitCode, 0);
  assert.ok((await readFile(path.join(cwd, "AGENTS.md"), "utf8")).includes(check));
  const lock = JSON.parse(await readFile(path.join(cwd, ".ai/atlas.lock.json"), "utf8"));
  assert.deepEqual(lock.files, {});
});
