import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { runCli } from "../src/cli.js";
import { commitAll, createGitRepo } from "./helpers/git.js";

async function workspace(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), "atlas-links-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await createGitRepo(cwd);
  const init = await runCli(["init", "--template", "minimal", "--root", ".team"], { cwd });
  assert.equal(init.exitCode, 0);
  return cwd;
}

async function brokenLinks(cwd) {
  const result = await runCli(["doctor", "--json"], { cwd });
  assert.equal(result.exitCode, 0);
  return JSON.parse(result.stdout).findings.filter((finding) => finding.code === "broken-context-link");
}

test("doctor follows a guide from the agent index and reports the exact broken reference without changing it", async (t) => {
  const cwd = await workspace(t);
  const index = path.join(cwd, "AGENTS.md");
  const guide = path.join(cwd, "guides/forms.md");
  const target = path.join(cwd, "actions.js");
  await mkdir(path.dirname(guide));
  await writeFile(index, `[Forms](guides/forms.md#actions)\n${await readFile(index, "utf8")}`);
  const body = "# Forms\n\nUse the [action](../actions.js) in the form.\n";
  await writeFile(guide, body);
  await writeFile(target, "export const save = () => true;\n");
  assert.deepEqual(await brokenLinks(cwd), []);

  await rename(target, path.join(cwd, "save.js"));
  await commitAll(cwd);
  const links = await brokenLinks(cwd);
  assert.equal(links.length, 1);
  assert.equal(links[0].severity, "advisory");
  assert.equal(links[0].fixable, false);
  assert.match(links[0].message, /guides\/forms\.md:3.*actions\.js/);
  const fix = await runCli(["doctor", "--fix"], { cwd });
  assert.equal(fix.exitCode, 0);
  assert.equal(await readFile(guide, "utf8"), body);
  await writeFile(guide, body.replace("actions.js", "save.js"));
  assert.deepEqual(await brokenLinks(cwd), []);
  await rm(guide);
  assert.match((await brokenLinks(cwd))[0].message, /AGENTS\.md:1.*guides\/forms\.md/);
});

test("doctor checks a project skill linked by the custom memory index once, including its runner", async (t) => {
  const cwd = await workspace(t);
  const skill = path.join(cwd, ".team/skills/verify-export");
  await mkdir(skill);
  await writeFile(path.join(cwd, ".team/memory/README.md"), "[Export](../skills/verify-export/SKILL.md)\n");
  const index = path.join(cwd, "AGENTS.md");
  await writeFile(index, `[Export](.team/skills/verify-export/SKILL.md)\n${await readFile(index, "utf8")}`);
  await writeFile(path.join(skill, "SKILL.md"), "# Export\r\n\r\nRun the [check](check.mjs).\r\n");
  const links = await brokenLinks(cwd);
  assert.equal(links.length, 1);
  assert.match(links[0].message, /verify-export\/SKILL\.md:3.*check\.mjs/);
  await writeFile(path.join(skill, "check.mjs"), "throw new Error('must never be run');\n");
  assert.deepEqual(await brokenLinks(cwd), []);
});

test("doctor skips remote URLs, examples, out-of-tree paths and symlinks, and stops after one guide", async (t) => {
  const cwd = await workspace(t);
  const index = path.join(cwd, "AGENTS.md");
  await writeFile(path.join(cwd, "start.md"), "[Nested](nested.md)\n");
  await writeFile(path.join(cwd, "nested.md"), "[No further traversal](missing.md)\n");
  await symlink("nested.md", path.join(cwd, "linked.md"));
  await symlink("missing-folder", path.join(cwd, "alias"));
  const lines = [
    "[Start](start.md) [Other](linked.md) [Alias](alias/example.md)",
    "[Docs](https://example.com/doc.md) [Same page](#anchor) [Absolute](/example.md) [Outside](../file.md)",
    "Example: `[Guide](missing.md)`",
    "```md", "[Example](missing.md)", "```",
    "~~~", "[Example](missing.md)", "~~~",
    "<!-- [Example](missing.md) -->",
    "<!--", "[Comment](hidden.md)", "-->",
    "![Illustration](diagram.png) \\[Escaped](missing.md)",
    await readFile(index, "utf8")
  ];
  await writeFile(index, lines.join("\n"));
  assert.deepEqual(await brokenLinks(cwd), []);
});

test("visible links on each side of a multiline comment keep their line numbers", async (t) => {
  const cwd = await workspace(t);
  const index = path.join(cwd, ".team/memory/README.md");
  await writeFile(index, [
    "[First](one.md) <!-- [Hidden](hidden.md)",
    "```",
    "    --> [Second](two.md) <!-- another --> [Third](three.md)",
    "<!-- hidden --> [Fourth](four.md) <!-- still hidden",
    "[Hidden](hidden.md) -->"
  ].join("\r\n"));
  const links = await brokenLinks(cwd);
  assert.equal(links.length, 4);
  for (const [index, [line, name]] of [[1, "one.md"], [3, "two.md"], [3, "three.md"], [4, "four.md"]].entries()) {
    assert.ok(links[index].message.includes(`README.md:${line}`));
    assert.ok(links[index].message.includes(name));
  }
});

test("code spans use matching backtick runs and cannot hide adjacent links", async (t) => {
  const cwd = await workspace(t);
  await writeFile(path.join(cwd, ".team/memory/README.md"), [
    "Example: ``Use `[One](one.md)` here`` [Visible](first.md)",
    "Example: ``` [Two](two.md) `` [Three](three.md) ```",
    "Example: `<!--` [Visible](second.md) ``[Four](four.md)``",
    "Unmatched ` ticks [Visible](third.md)",
    "```[Five](five.md)``` [Visible](fourth.md)",
    "[`Public API`](fifth.md)"
  ].join("\n"));
  const links = await brokenLinks(cwd);
  assert.equal(links.length, 5);
  assert.match(links[0].message, /README\.md:1.*first\.md/);
  assert.match(links[1].message, /README\.md:3.*second\.md/);
  assert.match(links[2].message, /README\.md:4.*third\.md/);
  assert.match(links[3].message, /README\.md:5.*fourth\.md/);
  assert.match(links[4].message, /README\.md:6.*fifth\.md/);
});

test("escaped backticks are literal outside code and cannot escape its closing delimiter", async (t) => {
  const cwd = await workspace(t);
  const escape = "\\";
  const tick = "`";
  const lines = [
    escape + tick + "[Visible](guide.md)" + escape + tick,
    escape.repeat(2) + tick + "[Example](ignored.md)" + tick,
    tick + "[Example](ignored.md)" + escape + tick + " [Visible](after.md)",
    escape + tick + tick + "[Example](ignored.md)" + tick + " [Visible](last.md)"
  ];
  await writeFile(path.join(cwd, ".team/memory/README.md"), lines.join("\n\n"));
  const links = await brokenLinks(cwd);
  assert.equal(links.length, 3);
  assert.match(links[0].message, /README\.md:1.*guide\.md/);
  assert.match(links[1].message, /README\.md:5.*after\.md/);
  assert.match(links[2].message, /README\.md:7.*last\.md/);
});
