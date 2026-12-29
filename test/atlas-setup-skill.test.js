import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { runCli } from "../src/cli.js";
import { createConfigForTemplate } from "../src/config.js";
import { commitAll, temporaryRepo } from "./helpers/git.js";

for (const root of [".ai", ".team"]) {
  test(`setup at ${root} installs the complete skill and links the configured project context`, async (t) => {
    const cwd = await temporaryRepo(t);
    const config = createConfigForTemplate("minimal", root);
    config.paths.skills = "tools";
    config.paths.memory = "notes (project)";
    config.paths.language = "terms.md";
    await mkdir(path.join(cwd, root));
    await writeFile(path.join(cwd, root, "config.json"), JSON.stringify(config));
    await commitAll(cwd);
    const result = await runCli(["init", "--ci", "--root", root], { cwd });
    assert.equal(result.exitCode, 0, result.stdout);
    const dir = path.join(cwd, root, "tools/atlas-setup");
    const entry = await readFile(path.join(dir, "SKILL.md"), "utf8");
    for (const file of ["SKILL.md", "customization.md", "verification.md"]) {
      const expected = await readFile(new URL(`../skills/atlas-setup/${file}`, import.meta.url), "utf8");
      assert.equal(await readFile(path.join(dir, file), "utf8"), expected);
      if (file !== "SKILL.md") assert.ok(entry.includes(`](${file})`));
    }
    const agents = await readFile(path.join(cwd, "AGENTS.md"), "utf8");
    for (const target of [`${root}/notes%20%28project%29/README.md`, `${root}/terms.md`, `${root}/config.json`]) {
      assert.ok(agents.includes(`](${target})`));
      await readFile(path.join(cwd, decodeURIComponent(target)));
    }
    assert.doesNotMatch(agents, /atlas-propose/);
  });
}

test("setup guidance preserves approvals and distinguishes a completed check from setup", async () => {
  const skill = await readFile(new URL("../skills/atlas-setup/SKILL.md", import.meta.url), "utf8");
  const customization = await readFile(new URL("../skills/atlas-setup/customization.md", import.meta.url), "utf8");
  assert.match(skill, /init --dry-run/);
  assert.match(skill, /Would move/);
  assert.match(skill, /explicit approval/);
  assert.match(skill, /setupState/);
  assert.match(skill, /unverified/i);
  assert.match(customization, /explicit approval/i);
  assert.match(customization, /preserve both/i);
  assert.match(customization, /verify.*newly enabled skill/i);
});
