import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { runCli } from "../src/cli.js";
import { agentManagedBlock } from "../src/templates.js";
import { runStatus } from "../src/status.js";
import { createGitRepo } from "./helpers/git.js";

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
