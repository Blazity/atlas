import assert from "node:assert/strict";
import { mkdir, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { runCli } from "../src/cli.js";
import { createDefaultConfig } from "../src/config.js";
import { analyzeContextSizes } from "../src/context-size.js";
import { collectDoctorFindings } from "../src/doctor.js";
import { sha256 } from "../src/lockfile.js";
import { packageVersion } from "../src/version.js";
import { commitAll, temporaryRepo } from "./helpers/git.js";

async function doctor(cwd) {
  const result = await runCli(["doctor", "--json"], { cwd });
  return JSON.parse(result.stdout).findings;
}

for (const args of [["init", "--ci"], ["doctor", "--fix"]]) {
  test(`${args.join(" ")} preserves an existing project skills link on first setup and on rerun`, async (t) => {
    const cwd = await temporaryRepo(t);
    await mkdir(path.join(cwd, "team/check"), { recursive: true });
    await writeFile(path.join(cwd, "team/check/SKILL.md"), "Project check");
    await mkdir(path.join(cwd, ".claude"));
    const link = path.join(cwd, ".claude/skills");
    await symlink("../team", link);
    await commitAll(cwd);
    for (let i = 0; i < 2; i++) {
      const result = await runCli(args, { cwd });
      assert.equal(result.exitCode, 0, result.stdout);
      assert.equal(await readlink(link), "../team");
      assert.equal(await readFile(path.join(link, "check/SKILL.md"), "utf8"), "Project check");
      assert.equal(await readlink(path.join(cwd, ".agents/skills")), "../.ai/skills");
      assert.doesNotMatch(result.stdout, /git add|Claude Code: run/);
      if (i === 0) {
        assert.match(result.stdout, /\.claude\/skills.*agentSurfaces/);
        await commitAll(cwd);
      }
    }
  });
}

test("a configured project gets a repair summary without onboarding or staging unrelated files", async (t) => {
  const cwd = await temporaryRepo(t);
  const config = { ...createDefaultConfig(), agentSurfaces: ["agents"], setupState: "configured" };
  await mkdir(path.join(cwd, ".ai"));
  await writeFile(path.join(cwd, ".ai/config.json"), JSON.stringify(config));
  await writeFile(path.join(cwd, ".ai/unrelated.md"), "Local note");
  await commitAll(cwd);
  const result = await runCli(["init", "--ci"], { cwd });
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /atlas\.lock\.json/);
  assert.doesNotMatch(result.stdout, /git add|unrelated\.md|paste this|\.claude\/skills|\.cursor\/skills/);
  await commitAll(cwd);
  const repeat = await runCli(["init", "--ci"], { cwd });
  assert.doesNotMatch(repeat.stdout, /git add|paste this|finish the Atlas setup/);
});

test("blank topics do not count as memory, and a useful index alone does", async (t) => {
  const cwd = await temporaryRepo(t);
  await runCli(["init", "--ci"], { cwd });
  const dir = path.join(cwd, ".ai/memory");
  const blank = path.join(dir, "empty.md");
  await writeFile(blank, "  \n");
  assert.ok((await doctor(cwd)).some((f) => f.code === "empty-memory"));
  await rm(blank);
  await writeFile(path.join(dir, "README.md"), "# Index\n[Contract](../../AGENTS.md) explains the export format.");
  assert.ok(!(await doctor(cwd)).some((f) => f.code === "empty-memory"));
});

test("on-demand memory and vocabulary have individual budgets and a separate total", async (t) => {
  const cwd = await temporaryRepo(t);
  const config = createDefaultConfig();
  await mkdir(path.join(cwd, ".ai/memory"), { recursive: true });
  await writeFile(path.join(cwd, "AGENTS.md"), "Root");
  await writeFile(path.join(cwd, ".ai/LANGUAGE.md"), "Vocabulary");
  for (let i = 0; i < 4; i++) {
    await writeFile(path.join(cwd, ".ai/memory", i + ".md"), "a".repeat(8501));
  }
  const report = await analyzeContextSizes(cwd, config);
  assert.equal(report.aggregate.characterCount, 4);
  assert.equal(report.onDemand.characterCount, 34014);
  assert.equal(report.hasRisk, false);
  await writeFile(path.join(cwd, ".ai/memory/0.md"), "a".repeat(12001));
  assert.deepEqual((await analyzeContextSizes(cwd, config)).riskEntries.map((e) => e.relativePath), [".ai/memory/0.md"]);
});

test("the inline handoff requires approval when no compact skill is installed", async (t) => {
  const cwd = await temporaryRepo(t);
  await mkdir(path.join(cwd, ".ai"));
  await writeFile(path.join(cwd, ".ai/config.json"), JSON.stringify({ ...createDefaultConfig(), managedSkills: [] }));
  await writeFile(path.join(cwd, "AGENTS.md"), "a".repeat(9000));
  await commitAll(cwd);
  await runCli(["init", "--ci"], { cwd });
  const result = await runCli(["doctor", "--handoff", "context-size"], { cwd });
  assert.match(result.stdout, /explicit approval/i);
  assert.doesNotMatch(result.stdout, /atlas-compact/);
});

test("a customized unversioned setup keeps its companion files until reconciled", async (t) => {
  const cwd = await temporaryRepo(t);
  await runCli(["init", "--ci"], { cwd });
  const dir = ".ai/skills/atlas-setup";
  const entry = path.join(cwd, dir, "SKILL.md");
  const ref = path.join(cwd, dir, "customization.md");
  const absent = path.join(cwd, dir, "verification.md");
  const local = "---\nname: atlas-setup\n---\nLocal workflow.\n";
  await writeFile(entry, local);
  await writeFile(ref, "Old reference");
  await rm(absent);
  const lockPath = path.join(cwd, ".ai/atlas.lock.json");
  const lock = JSON.parse(await readFile(lockPath, "utf8"));
  lock.atlasVersion = "0.6.0";
  lock.files[dir + "/SKILL.md"] = { sha256: sha256(local), packaged: sha256("Old entry") };
  lock.files[dir + "/customization.md"] = { sha256: sha256("Old reference"), packaged: sha256("Old reference") };
  delete lock.files[dir + "/verification.md"];
  await writeFile(lockPath, JSON.stringify(lock));
  await commitAll(cwd);
  const findings = await doctor(cwd);
  assert.ok(findings.some((f) => f.code === "skill-version-unknown" && f.message.includes(packageVersion)));
  assert.ok(!findings.some((f) => f.patternClass === "managed-skill-drift"));
  const init = await runCli(["init", "--ci"], { cwd });
  assert.equal(init.exitCode, 0);
  assert.doesNotMatch(init.stdout, /paste this/);
  assert.match(init.stdout, /skill-version-unknown/);
  assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
  assert.equal(await readFile(entry, "utf8"), local);
  assert.equal(await readFile(ref, "utf8"), "Old reference");
  await assert.rejects(readFile(absent), { code: "ENOENT" });
  await commitAll(cwd);
  const reset = await runCli(["doctor", "--fix", "--reset-skills"], { cwd });
  assert.equal(reset.exitCode, 0);
  assert.match(await readFile(absent, "utf8"), /repeatable/);
});

test("first setup keeps dangling links, including when forced", async (t) => {
  const cwd = await temporaryRepo(t);
  await mkdir(path.join(cwd, ".cursor"));
  const file = path.join(cwd, ".cursor/skills");
  await symlink("../other-skills", file);
  const init = await runCli(["init", "--force", "--ci"], { cwd });
  assert.equal(init.exitCode, 0);
  assert.equal(await readlink(file), "../other-skills");
  const config = JSON.parse(await readFile(path.join(cwd, ".ai/config.json"), "utf8"));
  assert.deepEqual(config.agentSurfaces, ["claude", "agents"]);
});

test("a preset config without installation metadata does not claim another skill link", async (t) => {
  const cwd = await temporaryRepo(t);
  await mkdir(path.join(cwd, ".agents"));
  await mkdir(path.join(cwd, ".ai"));
  await writeFile(path.join(cwd, ".ai/config.json"), JSON.stringify(createDefaultConfig()));
  await symlink("../project", path.join(cwd, ".agents/skills"));
  const fix = await runCli(["doctor", "--fix", "--force"], { cwd });
  assert.equal(fix.exitCode, 2);
  assert.equal(await readlink(path.join(cwd, ".agents/skills")), "../project");
});

test("an unreadable managed entry blocks repair without hiding unrelated findings", async (t) => {
  const cwd = await temporaryRepo(t);
  await runCli(["init", "--ci"], { cwd });
  await rm(path.join(cwd, "CLAUDE.md"));
  await rm(path.join(cwd, ".ai/atlas.lock.json"));
  const findings = await collectDoctorFindings(cwd, {
    readManagedSkill: async (file, encoding) => {
      if (file.endsWith("/atlas-setup/SKILL.md")) throw new Error("unavailable");
      return readFile(file, encoding);
    }
  });
  assert.ok(findings.some((f) => f.code === "unreadable-managed-skill" && f.severity === "manual"));
  assert.ok(findings.some((f) => f.code === "missing-claude-shim"));
});

test("the handoff does not delegate to an incompatible compact skill", async (t) => {
  const cwd = await temporaryRepo(t);
  await runCli(["init", "--ci"], { cwd });
  const file = path.join(cwd, ".ai/skills/atlas-compact/SKILL.md");
  await writeFile(file, (await readFile(file, "utf8")).replace(packageVersion, "0.5.0"));
  await writeFile(path.join(cwd, ".ai/memory/notes.md"), "x".repeat(14000));
  const result = await runCli(["doctor", "--handoff", "context-size"], { cwd });
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /explicit approval/i);
  assert.doesNotMatch(result.stdout, /invoke it with this report/);
});
