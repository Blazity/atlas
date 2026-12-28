import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { memoryEntries, memoryFindings } from "../src/memory.js";
import { runCli } from "../src/cli.js";
import { commitAll, createGitRepo } from "./helpers/git.js";

async function withTempRepo(fn) {
  const directory = await mkdtemp(path.join(tmpdir(), "atlas-memory-"));
  try {
    await createGitRepo(directory);
    await fn(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function initConfiguredWorkspace(directory) {
  const init = await runCli(["init"], { cwd: directory });
  assert.equal(init.exitCode, 0);
  const config = JSON.parse(await readFile(path.join(directory, ".ai/config.json"), "utf8"));
  config.setupState = "configured";
  await writeFile(path.join(directory, ".ai/config.json"), `${JSON.stringify(config, null, 2)}\n`);
  return config;
}

test("plain markdown memory stays healthy because metadata lifecycle checks are opt-in", async () => {
  await withTempRepo(async (directory) => {
    await initConfiguredWorkspace(directory);
    await writeFile(path.join(directory, ".ai/memory/lessons.md"), [
      "# Lessons",
      "",
      "## Repeated lesson",
      "",
      "The same plain lesson appears twice.",
      "",
      "## Repeated lesson again",
      "",
      "The same plain lesson appears twice.",
      ""
    ].join("\n"));

    const result = await runCli(["doctor", "--json"], { cwd: directory });
    const payload = JSON.parse(result.stdout);

    assert.equal(result.exitCode, 0);
    assert(!payload.findings.some((finding) => finding.code.includes("memory-entry")));
    assert(!payload.findings.some((finding) => finding.code === "stale-memory"));
    assert(!payload.findings.some((finding) => finding.code === "broken-citation"));
    assert(!payload.findings.some((finding) => finding.code === "dangling-supersede"));
  });
});

test("doctor reports memory lifecycle problems as advisories in JSON output", async () => {
  await withTempRepo(async (directory) => {
    await initConfiguredWorkspace(directory);
    await writeFile(path.join(directory, ".ai/memory/lessons.md"), [
      "# Lessons",
      "",
      "## Release check",
      "<!-- atlas: id=release-check verified=2000-01-01 cites=AGENTS.md scope=repo -->",
      "",
      "Release checks run from the repository before publishing.",
      "",
      "## Previous policy",
      "<!-- atlas: id=previous superseded-by=missing-entry -->",
      "Review the release manually.",
      "",
      "## Release check duplicate",
      "<!-- atlas: id=release-check-copy verified=2999-01-01 cites=missing.md scope=repo -->",
      "",
      "Release checks run from the repository before publishing.",
      ""
    ].join("\n"));

    const result = await runCli(["doctor", "--json"], { cwd: directory });
    const payload = JSON.parse(result.stdout);
    const byCode = new Map(payload.findings.map((finding) => [finding.code, finding]));

    assert.equal(result.exitCode, 0);
    for (const code of ["duplicate-memory-entry", "stale-memory", "broken-citation", "dangling-supersede"]) {
      assert.equal(byCode.get(code)?.severity, "advisory");
      assert.equal(byCode.get(code)?.fixable, false);
      assert.match(byCode.get(code)?.message ?? "", /memory/i);
    }
  });
});

test("doctor reports duplicate memory ids with both source locations", async () => {
  await withTempRepo(async (directory) => {
    await initConfiguredWorkspace(directory);
    await writeFile(path.join(directory, ".ai/memory/lessons.md"), [
      "# Lessons",
      "",
      "## First entry",
      "<!-- atlas: id=same-id verified=2999-01-01 scope=repo -->",
      "",
      "The first entry records one repository decision.",
      "",
      "## Second entry",
      "<!-- atlas: id=same-id verified=2999-01-01 scope=repo -->",
      "",
      "The second entry records unrelated deployment guidance.",
      ""
    ].join("\n"));

    const result = await runCli(["doctor", "--json"], { cwd: directory });
    const payload = JSON.parse(result.stdout);
    const finding = payload.findings.find((candidate) => candidate.code === "duplicate-memory-id");

    assert.equal(result.exitCode, 0);
    assert.equal(finding?.severity, "advisory");
    assert.match(finding?.message ?? "", /same-id/);
    assert.deepEqual(finding?.details, [".ai/memory/lessons.md:3", ".ai/memory/lessons.md:8"]);
  });
});

test("doctor reports malformed atlas metadata comments instead of ignoring them", async () => {
  await withTempRepo(async (directory) => {
    await initConfiguredWorkspace(directory);
    await writeFile(path.join(directory, ".ai/memory/lessons.md"), [
      "# Lessons",
      "",
      "## Broken metadata",
      "<!-- atlas: id=broken-metadata verified=2999-01-01 scope=repo",
      "",
      "The unclosed metadata line should not silently disable lifecycle checks.",
      ""
    ].join("\n"));

    const result = await runCli(["doctor", "--json"], { cwd: directory });
    const payload = JSON.parse(result.stdout);
    const finding = payload.findings.find((candidate) => candidate.code === "malformed-memory-metadata");

    assert.equal(result.exitCode, 0);
    assert.equal(finding?.severity, "advisory");
    assert.match(finding?.message ?? "", /Broken metadata/);
    assert.deepEqual(finding?.details, [".ai/memory/lessons.md:4"]);
  });
});

test("doctor reports malformed verified dates as memory metadata advisories", async () => {
  await withTempRepo(async (directory) => {
    await initConfiguredWorkspace(directory);
    await writeFile(path.join(directory, ".ai/memory/lessons.md"), [
      "# Lessons",
      "",
      "## Broken verified date",
      "<!-- atlas: id=broken-verified-date verified=notadate scope=repo -->",
      "",
      "Malformed verified dates should not silently bypass stale-memory checks.",
      ""
    ].join("\n"));

    const result = await runCli(["doctor", "--json"], { cwd: directory });
    const payload = JSON.parse(result.stdout);
    const finding = payload.findings.find((candidate) => candidate.code === "malformed-memory-metadata");

    assert.equal(result.exitCode, 0);
    assert.equal(finding?.severity, "advisory");
    assert.match(finding?.message ?? "", /verified date notadate/);
    assert.deepEqual(finding?.details, [".ai/memory/lessons.md:3"]);
  });
});

test("nested CRLF entries and custom roots keep their own evidence and survive repair", async () => {
  await withTempRepo(async (cwd) => {
    const init = await runCli(["init", "--ci", "--root", "shared", "--template", "minimal"], { cwd });
    assert.equal(init.exitCode, 0);
    const dir = path.join(cwd, "shared/memory/topics");
    await mkdir(dir);
    const file = path.join(dir, "routing.md");
    const content = [
      "## Original probe",
      "<!-- atlas: id=probe superseded-by=alias -->",
      "Keep the old path.",
      "### Probe alias",
      "<!-- atlas: id=alias verified=2000-02-29 cites=AGENTS.md,missing.js -->",
      "Use an alias for old deployments.",
      "```md",
      "## Example",
      "<!-- atlas: id=alias cites=example.js -->",
      "```"
    ].join("\r\n");
    await writeFile(file, content);
    await commitAll(cwd);
    const result = await runCli(["doctor", "--json"], { cwd });
    assert.equal(result.exitCode, 0);
    const findings = JSON.parse(result.stdout).findings;
    assert.deepEqual(findings.filter((f) => f.code === "broken-citation").map((f) => f.details), [
      ["shared/memory/topics/routing.md:4", "missing: missing.js"]
    ]);
    assert.ok(findings.some((f) => f.code === "stale-memory"));
    assert.doesNotMatch(result.stdout, /dangling-supersede|duplicate-memory-id|malformed-memory-metadata/);
    assert.equal((await runCli(["doctor", "--fix"], { cwd })).exitCode, 0);
    assert.equal(await readFile(file, "utf8"), content);
  });
});

test("doctor reports circular replacements and ignores superseded duplicate text", async () => {
  await withTempRepo(async (cwd) => {
    await initConfiguredWorkspace(cwd);
    await writeFile(path.join(cwd, ".ai/memory/policy.md"), [
      "## Original", "<!-- atlas: id=old superseded-by=new -->", "A historical constraint.",
      "## Updated", "<!-- atlas: id=new superseded-by=old -->", "A historical constraint."
    ].join("\n"));
    const result = await runCli(["doctor", "--json"], { cwd });
    assert.equal(result.exitCode, 0);
    const findings = JSON.parse(result.stdout).findings;
    assert.equal(findings.filter((f) => f.code === "circular-supersede").length, 1);
    assert.doesNotMatch(result.stdout, /duplicate-memory-entry/);
  });
});

test("the 90-day boundary uses calendar days and only applies to active decisions", async () => {
  const entries = memoryEntries("notes.md", [
    "## A", "<!-- atlas: id=a verified=2024-01-01 -->", "One policy.",
    "## B", "<!-- atlas: id=b verified=2020-01-01 superseded-by=a -->", "Earlier policy."
  ].join("\n"));
  assert.deepEqual(await memoryFindings(".", entries, Date.parse("2024-03-31T23:59:59Z")), []);
  const later = await memoryFindings(".", entries, Date.parse("2024-04-01T00:00:00Z"));
  assert.deepEqual(later.map((finding) => finding.code), ["stale-memory"]);
});

test("code examples do not create decisions or erase differences in the examples", async () => {
  const entries = memoryEntries("notes.md", [
    "## First", "<!-- atlas: id=a -->", "Run this command.", "~~~~",
    "## Example", "<!-- atlas: id=a -->", "~~~", "~~~~",
    "## Second", "<!-- atlas: id=b -->", "Run this command.", "~~~~", "different", "~~~~"
  ].join("\n"));
  assert.equal(entries.length, 2);
  assert.deepEqual(await memoryFindings(".", entries), []);
});

test("many independent decisions do not create duplicate advisories", async () => {
  const notes = Array.from({ length: 4000 }, (_, i) =>
    `## Decision ${i}\n<!-- atlas: id=entry-${i} -->\nUse setting ${i}.\n`
  ).join("\n");
  const entries = memoryEntries("large.md", notes);
  assert.equal(entries.length, 4000);
  assert.deepEqual(await memoryFindings(".", entries), []);
});

test("a vocabulary file stored in memory still gets one decision check", async () => {
  await withTempRepo(async (cwd) => {
    const config = await initConfiguredWorkspace(cwd);
    config.paths.language = "memory/terms.md";
    await writeFile(path.join(cwd, ".ai/config.json"), JSON.stringify(config));
    await writeFile(path.join(cwd, ".ai/memory/terms.md"), "## Name\n<!-- atlas: cites=absent.md -->\n");
    const result = await runCli(["doctor", "--json"], { cwd });
    const broken = JSON.parse(result.stdout).findings.filter((f) => f.code === "broken-citation");
    assert.equal(broken.length, 1);
    assert.deepEqual(broken[0].details, [".ai/memory/terms.md:1", "missing: absent.md"]);
  });
});

test("an empty metadata comment is valid and an unclosed one is malformed", async () => {
  const entries = memoryEntries("notes.md", "## First\n<!-- atlas: -->\n## Second\n<!-- atlas: id=bad");
  const findings = await memoryFindings(".", entries);
  assert.deepEqual(findings.map((f) => f.details), [["notes.md:4"]]);
});

test("citations reject filesystem roots before path normalization", async () => {
  const entries = memoryEntries("notes.md", "## Route\n<!-- atlas: cites=/,C:/ -->");
  const findings = await memoryFindings(".", entries);
  assert.deepEqual(findings.map((f) => f.details), [["notes.md:1", "missing: /", "missing: C:/"]]);
});

test("a fence inside an HTML comment cannot hide the next decision", async () => {
  const entries = memoryEntries("notes.md", [
    "<!-- example",
    "## Hidden heading",
    "```md",
    "-->",
    "## Visible decision",
    "<!-- atlas: id=active cites=missing.md -->",
    "Keep this contract.",
    "```",
    "<!-- literal opener",
    "```",
    "## Next decision",
    "<!-- atlas: id=next -->"
  ].join("\r\n"));
  assert.deepEqual(entries.map(({ id, line }) => [id, line]), [["active", 5], ["next", 11]]);
  const findings = await memoryFindings(".", entries);
  assert.deepEqual(findings.map(({ code, details }) => [code, details]), [
    ["broken-citation", ["notes.md:5", "missing: missing.md"]]
  ]);
});

test("a broken metadata comment containing a fence preserves later citation checks", async () => {
  const entries = memoryEntries("notes.md", [
    "## First",
    "<!-- atlas: id=first",
    "```",
    "## Hidden",
    "-->",
    "## Second",
    "<!-- atlas: id=second cites=missing.md -->"
  ].join("\n"));
  const findings = await memoryFindings(".", entries);
  assert.deepEqual(findings.map(({ code, details }) => [code, details]), [
    ["malformed-memory-metadata", ["notes.md:2"]],
    ["broken-citation", ["notes.md:6", "missing: missing.md"]]
  ]);
});
