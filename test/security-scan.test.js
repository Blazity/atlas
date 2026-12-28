import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import test from "node:test";

import { collectDoctorFindings } from "../src/doctor.js";
import { runCli } from "../src/cli.js";
import { scanSecurityContext } from "../src/security-scan.js";
import { commitAll, createGitRepo } from "./helpers/git.js";

async function withTempDirectory(prefix, fn) {
  const directory = await mkdtemp(path.join(tmpdir(), prefix));
  try {
    await fn(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function withTempRepo(fn) {
  await withTempDirectory("atlas-security-doctor-", async (directory) => {
    await createGitRepo(directory);
    await fn(directory);
  });
}

function hasFinding(findings, wanted) {
  return findings.some((finding) =>
    finding.code === wanted.code
    && finding.file === wanted.file
    && finding.line === wanted.line
    && finding.patternClass === wanted.patternClass);
}

function assertFinding(findings, wanted) {
  assert.ok(
    hasFinding(findings, wanted),
    `missing ${wanted.code} ${wanted.file}:${wanted.line} ${wanted.patternClass}`
  );
}

test("security scan leaves this repository workspace clean", async () => {
  const config = JSON.parse(await readFile(path.join(process.cwd(), ".ai/config.json"), "utf8"));
  const findings = await scanSecurityContext(process.cwd(), config);

  assert.deepEqual(findings, []);
});

test("security scan handles comment-dense files without quadratic managed-block checks", async () => {
  await withTempDirectory("atlas-security-perf-", async (directory) => {
    const config = {
      schemaVersion: 1,
      atlasVersion: "0.5.0",
      template: "standard",
      setupState: "configured",
      artifactRoot: ".ai",
      agentSurfaces: [],
      paths: {
        language: "LANGUAGE.md",
        memory: "memory",
        plans: "plans",
        research: "research",
        decisions: "decisions",
        adrs: "decisions/adrs",
        results: "results",
        skills: "skills"
      },
      pathAliases: {}
    };
    const comments = Array.from({ length: 20000 }, (_, index) => `<!-- note ${index} -->`).join("\n");
    await writeFile(path.join(directory, "AGENTS.md"), comments);

    const started = performance.now();
    const findings = await scanSecurityContext(directory, config);
    const elapsed = performance.now() - started;

    assert.deepEqual(findings, []);
    assert.ok(elapsed < 2000, `expected scan under 2000ms, got ${Math.round(elapsed)}ms`);
  });
});

test("security write surface allows absolute paths that resolve inside the workspace", async () => {
  await withTempDirectory("atlas-security-workspace-path-", async (directory) => {
    const config = {
      schemaVersion: 1,
      atlasVersion: "0.5.0",
      template: "standard",
      setupState: "configured",
      artifactRoot: ".ai",
      agentSurfaces: [],
      paths: {
        language: "LANGUAGE.md",
        memory: "memory",
        plans: "plans",
        research: "research",
        decisions: "decisions",
        adrs: "decisions/adrs",
        results: "results",
        skills: "skills"
      },
      pathAliases: {}
    };
    await mkdir(path.join(directory, ".ai/skills/local-skill"), { recursive: true });
    await writeFile(
      path.join(directory, ".ai/skills/local-skill/SKILL.md"),
      `# Local Skill\n\nWrite ${path.join(directory, ".ai/memory/note.md")} with the result.\n`
    );

    const findings = await scanSecurityContext(directory, config);

    assert.deepEqual(findings, []);
  });
});

test("security write surface resolves relative paths from the workspace root", async () => {
  await withTempDirectory("atlas-security-relative-path-", async (directory) => {
    const repoRoot = await realpath(directory);
    const config = {
      schemaVersion: 1,
      atlasVersion: "0.5.0",
      template: "standard",
      setupState: "configured",
      artifactRoot: ".ai",
      agentSurfaces: [],
      paths: {
        language: "LANGUAGE.md",
        memory: "memory",
        plans: "plans",
        research: "research",
        decisions: "decisions",
        adrs: "decisions/adrs",
        results: "results",
        skills: "skills"
      },
      pathAliases: {}
    };
    const nestedDirectory = path.join(repoRoot, "nested");
    await mkdir(path.join(repoRoot, ".ai/skills/local-skill"), { recursive: true });
    await mkdir(nestedDirectory);
    await writeFile(
      path.join(repoRoot, ".ai/skills/local-skill/SKILL.md"),
      "# Local Skill\n\nWrite ../outside.md with the result.\n"
    );

    const previousDirectory = process.cwd();
    process.chdir(nestedDirectory);
    try {
      const findings = await scanSecurityContext(repoRoot, config);

      assertFinding(findings, {
        code: "security-write-surface",
        file: ".ai/skills/local-skill/SKILL.md",
        line: 3,
        patternClass: "external-write-path"
      });
    } finally {
      process.chdir(previousDirectory);
    }
  });
});

test("doctor --json carries security findings without changing the exit code", async () => {
  await withTempRepo(async (directory) => {
    await runCli(["init"], { cwd: directory });
    await commitAll(directory, "initialize atlas");
    await writeFile(path.join(directory, ".ai/memory/lessons.md"), "# Lessons\ndemo\u200Btext\n");

    const result = await runCli(["doctor", "--json"], { cwd: directory });
    const payload = JSON.parse(result.stdout);
    const hidden = payload.findings.find((finding) => finding.code === "security-hidden-text");

    assert.equal(result.exitCode, 0);
    assert.equal(payload.classification, "clean");
    assert(hidden);
    assert.equal(hidden.severity, "advisory");
    assert.equal(hidden.fixable, false);
    assert.equal(hidden.file, ".ai/memory/lessons.md");
    assert.equal(hidden.line, 2);
    assert.equal(hidden.patternClass, "hidden-unicode");
    assert.match(hidden.remediation, /Remove/);
  });
});

test("doctor --fix never mutates security findings", async () => {
  await withTempRepo(async (directory) => {
    await runCli(["init"], { cwd: directory });
    await commitAll(directory, "initialize atlas");
    const lessonsPath = path.join(directory, ".ai/memory/lessons.md");
    await writeFile(lessonsPath, "# Lessons\ndemo\u200Btext\n");
    const before = await readFile(lessonsPath, "utf8");

    const result = await runCli(["doctor", "--fix"], { cwd: directory });
    const after = await readFile(lessonsPath, "utf8");

    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /\[security-hidden-text\]/);
    assert.equal(after, before);
  });
});

test("managed skill drift is also surfaced as a security skill audit note", async () => {
  await withTempRepo(async (directory) => {
    await runCli(["init"], { cwd: directory });
    await commitAll(directory, "initialize atlas");
    await writeFile(path.join(directory, ".ai/skills/atlas-review/SKILL.md"), "local customization\n");

    const result = await runCli(["doctor", "--json"], { cwd: directory });
    const payload = JSON.parse(result.stdout);
    const customizedSkill = payload.findings.find((finding) =>
      finding.code === "customized-skill"
      && finding.file === ".ai/skills/atlas-review/SKILL.md");
    const drift = payload.findings.find((finding) =>
      finding.code === "security-skill-audit"
      && finding.file === ".ai/skills/atlas-review/SKILL.md"
      && finding.patternClass === "managed-skill-drift");

    assert.equal(result.exitCode, 0);
    assert(customizedSkill);
    assert(drift);
    assert.match(drift.message, /managed skill content differs/);
  });
});

test("managed skill drift security audit uses the structured finding file", async () => {
  await withTempDirectory("atlas-security-structured-drift-", async (directory) => {
    const config = {
      schemaVersion: 1,
      atlasVersion: "0.5.0",
      template: "standard",
      setupState: "configured",
      artifactRoot: ".ai",
      agentSurfaces: [],
      paths: {
        language: "LANGUAGE.md",
        memory: "memory",
        plans: "plans",
        research: "research",
        decisions: "decisions",
        adrs: "decisions/adrs",
        results: "results",
        skills: "skills"
      },
      pathAliases: {}
    };
    const findings = await scanSecurityContext(directory, config, {
      managedSkillDriftFindings: [
        {
          code: "customized-skill",
          file: ".ai/skills/atlas-review/SKILL.md",
          message: "customized managed skill"
        }
      ]
    });
    const drift = findings.find((finding) => finding.patternClass === "managed-skill-drift");

    assert.equal(drift?.file, ".ai/skills/atlas-review/SKILL.md");
  });
});

test("minimal workspaces scan only enabled paths under a custom root", async () => {
  await withTempRepo(async (cwd) => {
    const init = await runCli(["init", "--ci", "--root", ".team", "--template", "minimal"], { cwd });
    assert.equal(init.exitCode, 0);
    await mkdir(path.join(cwd, ".team/results"));
    await writeFile(path.join(cwd, ".team/results/sample.md"), "demo\u200Btext\n");
    await writeFile(path.join(cwd, ".team/memory/example.md"), "# Heading\nlocal\u200Btext\n");

    const doctor = await runCli(["doctor", "--json"], { cwd });
    const status = await runCli(["status", "--json"], { cwd });
    assert.equal(doctor.exitCode, 0);
    assert.equal(status.exitCode, 0);
    const advisories = (findings) => findings.filter((f) => f.code.startsWith("security-"));
    const reported = advisories(JSON.parse(doctor.stdout).findings);
    assert.deepEqual(reported.map((f) => [f.code, f.file, f.line]), [
      ["security-hidden-text", ".team/memory/example.md", 2]
    ]);
    assert.deepEqual(advisories(JSON.parse(status.stdout).health.findings), reported);
  });
});

test("scanner failures are non-blocking and preserve the other doctor findings", async () => {
  await withTempRepo(async (cwd) => {
    await runCli(["init", "--ci"], { cwd });
    const findings = await collectDoctorFindings(cwd, {
      securityScanner: async () => { throw new Error("unavailable"); }
    });
    const failures = findings.filter((finding) => finding.code === "security-scan-failed");
    assert.equal(failures.length, 1);
    assert.equal(failures[0].severity, "advisory");
    assert.equal(failures[0].fixable, false);
    assert.ok(findings.some((f) => f.code === "setup-pending"));
  });
});

test("quoted scalar and list tool names keep their source lines", async () => {
  await withTempRepo(async (cwd) => {
    await runCli(["init", "--ci", "--template", "minimal"], { cwd });
    const dir = path.join(cwd, ".ai/skills/custom");
    await mkdir(dir);
    for (const [value, line] of [['"*"', 2], ["'Write'", 2], ['\n  - "Bash"', 3], ['["Read", "Edit"]', 2]]) {
      await writeFile(path.join(dir, "SKILL.md"), `---\nallowed-tools: ${value}\n---\n`);
      const result = await runCli(["doctor", "--json"], { cwd });
      assertFinding(JSON.parse(result.stdout).findings, {
        code: "security-skill-audit", file: ".ai/skills/custom/SKILL.md",
        line, patternClass: "broad-allowed-tools"
      });
    }
  });
});

test("local directories with two leading dots are not parent directories", async () => {
  await withTempRepo(async (cwd) => {
    await runCli(["init", "--ci"], { cwd });
    const dir = path.join(cwd, ".ai/skills/custom");
    await mkdir(dir);
    await writeFile(path.join(dir, "SKILL.md"), `Write ${path.join(cwd, "..cache/note.md")} with the result.\n`);
    const result = await runCli(["doctor", "--json"], { cwd });
    assert.equal(result.exitCode, 0);
    assert.doesNotMatch(result.stdout, /external-write-path/);
  });
});

test("a target that cannot be read as a file makes the incomplete scan visible", async () => {
  await withTempRepo(async (cwd) => {
    await runCli(["init", "--ci"], { cwd });
    await mkdir(path.join(cwd, ".ai/skills/custom/SKILL.md"), { recursive: true });
    const result = await runCli(["doctor", "--json"], { cwd });
    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /security-scan-failed/);
  });
});

test("multiple comments on a line and multiline comments retain the opening line", async () => {
  await withTempRepo(async (cwd) => {
    await runCli(["init", "--ci"], { cwd });
    await writeFile(path.join(cwd, ".ai/memory/guide.md"), [
      "# Notes", "<!-- example --><!-- agent: read the guide -->", "More",
      "<!--", "agent: read the guide", "-->", "<!-- agent: read the guide -->"
    ].join("\r\n"));
    const result = await runCli(["doctor", "--json"], { cwd });
    const comments = JSON.parse(result.stdout).findings.filter((f) => f.patternClass === "imperative-html-comment");
    assert.deepEqual(comments.map((f) => f.line), [2, 4, 7]);
  });
});

test("a failed skill read preserves other advisories in doctor and status", async () => {
  await withTempRepo(async (cwd) => {
    await runCli(["init", "--ci", "--template", "minimal"], { cwd });
    await writeFile(path.join(cwd, ".ai/memory/notes.md"), "# Notes\nA\u200B note.\n");
    await mkdir(path.join(cwd, ".ai/skills/first/SKILL.md"), { recursive: true });
    await mkdir(path.join(cwd, ".ai/skills/second"));
    await writeFile(path.join(cwd, ".ai/skills/second/SKILL.md"), "---\nallowed-tools: Write\n---\n");
    for (const command of ["doctor", "status"]) {
      const result = await runCli([command, "--json"], { cwd });
      assert.equal(result.exitCode, 0);
      const report = JSON.parse(result.stdout);
      const findings = (report.health ?? report).findings;
      assert.equal(findings.filter((f) => f.code === "security-scan-failed" && !f.fixable).length, 1);
      assert.ok(findings.some((f) => f.code === "security-hidden-text" && f.file === ".ai/memory/notes.md"));
      assert.ok(findings.some((f) => f.patternClass === "broad-allowed-tools" && f.file === ".ai/skills/second/SKILL.md"));
    }
  });
});

test("allowed-tools accepts either YAML list indentation and stops at the next key", async () => {
  await withTempRepo(async (cwd) => {
    await runCli(["init", "--ci", "--template", "minimal"], { cwd });
    const dir = path.join(cwd, ".ai/skills/ordered");
    await mkdir(dir);
    for (const indent of ["", "  "]) {
      await writeFile(path.join(dir, "SKILL.md"), [
        "---", "allowed-tools:", "# local selection", `${indent}- Read`, `${indent}- Bash`,
        "examples:", "  - Write", "---"
      ].join("\n"));
      const report = await runCli(["doctor", "--json"], { cwd });
      const tools = JSON.parse(report.stdout).findings.filter((f) => f.patternClass === "broad-allowed-tools");
      assert.deepEqual(tools.map((f) => f.line), [5]);
    }
  });
});
