import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { runCli } from "../src/cli.js";
import { createConfigForTemplate } from "../src/config.js";
import { agentManagedBlock } from "../src/templates.js";
import { runStatus } from "../src/status.js";
import { commitAll, createGitRepo } from "./helpers/git.js";

async function withTempRepo(fn) {
  const directory = await mkdtemp(path.join(tmpdir(), "atlas-minimal-"));
  try {
    await createGitRepo(directory);
    await fn(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

test("init --template minimal creates no planning directories and no atlas-review skill", async () => {
  await withTempRepo(async (directory) => {
    const init = await runCli(["init", "--template", "minimal"], { cwd: directory });
    const doctor = await runCli(["doctor"], { cwd: directory });

    assert.equal(init.exitCode, 0);
    for (const dir of ["plans", "research", "decisions", "results"]) {
      assert.equal(await exists(path.join(directory, ".ai", dir)), false, `${dir} should not exist`);
    }
    assert.equal(await exists(path.join(directory, ".ai/memory/README.md")), true);
    assert.equal(await exists(path.join(directory, ".ai/skills/atlas-setup/SKILL.md")), true);
    assert.equal(await exists(path.join(directory, ".ai/skills/atlas-compact/SKILL.md")), true);
    assert.equal(await exists(path.join(directory, ".ai/skills/atlas-review/SKILL.md")), false);

    const lockfile = JSON.parse(await readFile(path.join(directory, ".ai/atlas.lock.json"), "utf8"));
    assert.equal(Object.keys(lockfile.files).some((file) => file.includes("atlas-review")), false);

    assert.equal(doctor.exitCode, 0);
    assert.match(doctor.stdout, /No issues found\./);
  });
});

test("repair restores setup guidance and leaves the project's verification skill and index intact", async () => {
  await withTempRepo(async (directory) => {
    const cwd = directory;
    const root = ".project";
    const init = await runCli(["init", "--template", "minimal", "--root", root], { cwd });
    assert.equal(init.exitCode, 0);
    const guidance = path.join(cwd, root, "skills/atlas-setup/verification.md");
    const packaged = await readFile(new URL("../skills/atlas-setup/verification.md", import.meta.url), "utf8");
    assert.equal(await readFile(guidance, "utf8"), packaged);

    const local = ".project/skills/verify-export/SKILL.md";
    const recipe = "# Verify the export\n\nCompare the saved output with the preview.\n";
    await mkdir(path.dirname(path.join(cwd, local)));
    await writeFile(path.join(cwd, local), recipe);
    const agents = path.join(cwd, "AGENTS.md");
    const index = `${await readFile(agents, "utf8")}\n[Verify export](${local})\n`;
    await writeFile(agents, index);
    await rm(guidance);
    await commitAll(cwd);

    const before = await runCli(["doctor"], { cwd });
    assert.equal(before.exitCode, 1);
    assert.match(before.stdout, /missing-verification-instructions/);
    const repair = await runCli(["doctor", "--fix", "--reset-skills"], { cwd });
    assert.equal(repair.exitCode, 0);
    assert.equal(await readFile(guidance, "utf8"), packaged);
    assert.equal(await readFile(path.join(cwd, local), "utf8"), recipe);
    assert.equal(await readFile(agents, "utf8"), index);
    const lock = JSON.parse(await readFile(path.join(cwd, root, "atlas.lock.json"), "utf8"));
    assert.ok(lock.files[".project/skills/atlas-setup/verification.md"]);
    assert.equal(lock.files[local], undefined);
    assert.equal(await exists(path.join(cwd, root, "plans")), false);
  });
});

test("doctor accepts a managed block that a Markdown formatter re-spaced or that uses the old compact form", async () => {
  await withTempRepo(async (directory) => {
    await runCli(["init", "--template", "minimal"], { cwd: directory });
    const agentsPath = path.join(directory, "AGENTS.md");
    const body = agentManagedBlock(".ai");
    const compact = `# Project AI Instructions\n\n<!-- BEGIN ATLAS: artifact-paths -->\n${body}\n<!-- END ATLAS: artifact-paths -->\n`;
    await writeFile(agentsPath, compact);

    const doctor = await runCli(["doctor"], { cwd: directory });

    assert.equal(doctor.exitCode, 0);
    assert.doesNotMatch(doctor.stdout, /stale-managed-block/);
  });
});

test("status reports disabled artifact types in a minimal workspace", async () => {
  await withTempRepo(async (directory) => {
    await runCli(["init", "--template", "minimal"], { cwd: directory });

    const text = await runStatus({ cwd: directory });
    const json = JSON.parse((await runStatus({ cwd: directory, json: true })).stdout);

    assert.match(text.stdout, /Plans: disabled/);
    assert.match(text.stdout, /Results: disabled/);
    assert.equal(json.artifacts.plans.disabled, true);
    assert.equal(json.artifacts.memory.disabled, false);
    assert.equal(json.lastReviewVerdict, null);
  });
});

test("init and doctor point to the selected setup skill at its configured location", async () => {
  await withTempRepo(async (cwd) => {
    const config = createConfigForTemplate("minimal");
    config.paths.skills = "tools";
    await mkdir(path.join(cwd, ".ai"));
    await writeFile(path.join(cwd, ".ai/config.json"), JSON.stringify(config));
    await commitAll(cwd);

    const init = await runCli(["init"], { cwd });
    const doctor = await runCli(["doctor"], { cwd });
    assert.equal(init.exitCode, 0);
    assert.equal(doctor.exitCode, 0);
    assert.match(init.stdout, /Read \.ai\/tools\/atlas-setup\/SKILL\.md/);
    assert.match(doctor.stdout, /setup-pending.*\.ai\/tools\/atlas-setup\/SKILL\.md/);
    assert.ok(await exists(path.join(cwd, ".ai/tools/atlas-setup/verification.md")));
  });
});

test("workspaces without setup never point agents at missing setup files", async () => {
  await withTempRepo(async (cwd) => {
    const config = createConfigForTemplate("minimal");
    config.managedSkills = ["atlas-compact"];
    await mkdir(path.join(cwd, ".ai"));
    await writeFile(path.join(cwd, ".ai/config.json"), JSON.stringify(config));
    await commitAll(cwd);

    const init = await runCli(["init"], { cwd });
    const doctor = await runCli(["doctor"], { cwd });
    assert.equal(init.exitCode, 0);
    assert.equal(doctor.exitCode, 0);
    assert.doesNotMatch(init.stdout + doctor.stdout, /atlas-setup|paste this to your coding agent/);
    assert.equal(await exists(path.join(cwd, ".ai/skills/atlas-setup")), false);
    assert.ok(await exists(path.join(cwd, ".ai/skills/atlas-compact/SKILL.md")));
  });
});
