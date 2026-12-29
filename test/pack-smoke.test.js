import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import { packageVersion } from "../src/version.js";
import { commitAll, createGitRepo } from "./helpers/git.js";

const execFileAsync = promisify(execFile);

test("packed CLI initializes and doctors a temp repo", async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), "atlas-pack-"));
  const repo = workspace;
  let tarball = null;
  try {
    const { stdout } = await execFileAsync("npm", ["pack", "--json"], { cwd: process.cwd() });
    const [{ filename }] = JSON.parse(stdout);
    tarball = path.join(process.cwd(), filename);

    await createGitRepo(repo);
    await writeFile(path.join(workspace, ".gitignore"), "node_modules/\n");
    await writeFile(path.join(workspace, "package.json"), JSON.stringify({ name: "atlas-example", private: true }));
    await commitAll(repo);
    await execFileAsync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--save-dev", "--save-exact", tarball], { cwd: repo });
    const run = (...args) => execFileAsync("npx", ["--no-install", "atlas", ...args], { cwd: repo });
    await assert.rejects(run("init", "--ci"), (error) => error.code === 2 && /dirty git worktree/.test(error.stderr));
    await assert.rejects(readFile(path.join(repo, ".ai/config.json")), { code: "ENOENT" });
    await commitAll(repo);
    const init = await run("init", "--ci");
    const doctor = await run("doctor");
    const skill = await readFile(path.join(repo, ".ai/skills/atlas-setup/SKILL.md"), "utf8");
    const customization = await readFile(path.join(repo, ".ai/skills/atlas-setup/customization.md"), "utf8");
    const reviewSkill = await readFile(path.join(repo, ".ai/skills/atlas-review/SKILL.md"), "utf8");
    const compactSkill = await readFile(path.join(repo, ".ai/skills/atlas-compact/SKILL.md"), "utf8");

    assert.match(init.stdout, /Atlas init/);
    assert.match(await readFile(path.join(repo, "AGENTS.md"), "utf8"), /Check every original requirement against observed behavior/);
    assert.match(doctor.stdout, /No issues found/);
    assert.match(skill, /name: atlas-setup/);
    const version = await run("--version");
    assert.equal(version.stdout.trim(), packageVersion);
    for (const installed of [skill, reviewSkill, compactSkill]) {
      assert.ok(installed.includes(`atlas-cli-version: "${packageVersion}"`));
      assert.ok(installed.includes(`@blazity-atlas/core@${packageVersion}`));
    }
    assert.doesNotMatch(skill, /@latest/);
    assert.match(skill, /customization\.md/);
    assert.equal(customization, await readFile(new URL("../skills/atlas-setup/customization.md", import.meta.url), "utf8"));
    const verification = await readFile(path.join(repo, ".ai/skills/atlas-setup/verification.md"), "utf8");
    assert.match(skill, /verification\.md/);
    assert.match(verification, /verify-<capability>/);
    assert.match(reviewSkill, /name: atlas-review/);
    assert.match(compactSkill, /name: atlas-compact/);
  } finally {
    if (tarball) {
      await rm(tarball, { force: true });
    }
    await rm(workspace, { recursive: true, force: true });
  }
});

test("package publishes scoped package publicly by default", async () => {
  const packageJson = JSON.parse(await readFile(path.join(process.cwd(), "package.json"), "utf8"));

  assert.equal(packageJson.name, "@blazity-atlas/core");
  assert.equal(packageJson.publishConfig?.access, "public");
});

test("Claude plugin manifest exposes the managed skills directory", async () => {
  const packageJson = JSON.parse(await readFile(path.join(process.cwd(), "package.json"), "utf8"));
  const pluginJson = JSON.parse(await readFile(path.join(process.cwd(), ".claude-plugin/plugin.json"), "utf8"));

  assert.equal(pluginJson.name, "atlas");
  assert.equal(pluginJson.displayName, "Atlas");
  assert.equal(pluginJson.version, packageJson.version);
  assert.equal(pluginJson.skills, "./skills/");
  assert.equal(pluginJson.hooks, undefined);
  assert.equal(pluginJson.commands, undefined);
  assert.equal(pluginJson.mcpServers, undefined);
});

test("package includes standalone managed skills but excludes Claude plugin metadata", async () => {
  let tarball = null;
  try {
    const { stdout } = await execFileAsync("npm", ["pack", "--dry-run", "--json"], { cwd: process.cwd() });
    const [pack] = JSON.parse(stdout);
    const files = pack.files.map((file) => file.path);

    assert(files.includes("schema/config.schema.json"));
    assert(files.includes("schema/atlas-lock.schema.json"));
    assert(files.includes("skills/atlas-setup/SKILL.md"));
    assert(files.includes("skills/atlas-setup/customization.md"));
    assert(files.includes("skills/atlas-setup/verification.md"));
    assert(files.includes("skills/atlas-review/SKILL.md"));
    assert(files.includes("skills/atlas-compact/SKILL.md"));
    assert(files.includes("skills/atlas-propose/SKILL.md"));
    assert(!files.includes(".claude-plugin/plugin.json"));
  } finally {
    if (tarball) {
      await rm(tarball, { force: true });
    }
  }
});
