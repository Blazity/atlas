<p align="center">
  <a href="https://blazity.com/atlas">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/atlas-logo-dark.svg">
      <img alt="Atlas" src="assets/atlas-logo-light.svg" width="202">
    </picture>
  </a>
</p>

<h1 align="center">Atlas — repo-owned AI context for coding agents</h1>

<p align="center">
  One command gives every coding agent the same documentation structure, repo memory, and AGENTS.md —<br>
  and <code>atlas doctor</code> keeps that structure verified in CI with frozen exit codes.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@blazity-atlas/core"><img alt="npm version" src="https://img.shields.io/npm/v/%40blazity-atlas%2Fcore"></a>
  <a href="https://github.com/Blazity/atlas/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Blazity/atlas/actions/workflows/ci.yml/badge.svg"></a>
  <a href="package.json"><img alt="node >=20" src="https://img.shields.io/node/v/%40blazity-atlas%2Fcore"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/npm/l/%40blazity-atlas%2Fcore"></a>
</p>

---

Every coding agent forgets your repo between sessions, and every tool wants its own config file. You re-explain the architecture, the vocabulary, the "don't touch that" list — per agent, per session, forever.

Atlas (by [Blazity](https://blazity.com)) gives the repository one place for all of it: a unified documentation structure and plain-files workspace that Claude Code, Codex, Cursor, and anything that reads [AGENTS.md](https://agents.md) share — committed to git, reviewable in PRs, and checked for drift by a deterministic CLI.

- ⚡ **One command** — `npx @blazity-atlas/core init` scaffolds AGENTS.md, CLAUDE.md, and a complete `.ai/` workspace
- 🗂️ **One structure for everything** — plans, research, decisions, ADRs, memory, vocabulary, and review verdicts in predictable, config-defined locations
- 🤝 **Every agent, one context** — Claude Code, Cursor, Codex, Copilot, and Gemini CLI share the same repo-owned files
- 🧩 **Plays well with skills** — third-party and custom skills route their documentation output through `.ai/config.json` instead of inventing new folders
- 📦 **Existing workflows** keep their plans, specs and architecture decisions in place on first setup
- 🩺 **Machine-checked** — `atlas doctor` verifies the structure in CI with frozen exit codes; `--fix` repairs drift deterministically
- 📊 **One-screen status** — `atlas status` shows workspace health, artifact freshness, and context budgets; `--json` for scripting
- 🔒 **Local workspace checks** use plain files and send no telemetry. Update checks are opt-in.

## Feature showcase

A short demo of `atlas init`, the handoff prompt, and `atlas doctor`.

<div align="center">
  <video src="https://github.com/user-attachments/assets/691767f7-8fc9-46fb-8864-42798fb77819" width="600" controls></video>
</div>

## Quickstart

```bash
npm install --save-dev --save-exact @blazity-atlas/core
git status --short
```

Review and commit the dependency changes through your normal workflow. Start from a clean Git worktree. Noninteractive setup refuses pending writes while the installation changes are uncommitted. Choose your template on the first run. A later `init` keeps your configured template.

```bash
npx --no-install atlas init
```

For a new project, the commands above install the current published package and pin it locally. If you already have an Atlas skill, install its exact version instead. Unreleased skills require the matching checkout or a local package built from it.

Run `atlas init` to create the workspace and get a prompt for your coding agent. Configured projects skip onboarding. Review the changed paths before staging files. For an existing project that already has its own planning and review process, start with `atlas init --template minimal`.

The setup agent inspects the project and tries one local workflow. If an existing test covers it, the agent can point to that test. When a check needs special setup or several steps, the agent can write a [project verification skill](skills/atlas-setup/verification.md) and try it from a clean starting state. For example, an export check might compare the downloaded file with the rows selected on screen.

When you ask an agent to verify a change, the default instructions tell it to check the original requirements and accepted amendments against observed behavior. For an export of selected rows, try both a selected and an unselected row. Report whether each appears. If you only exercised the API, the browser download is still unverified.

The project owns the resulting skill. Atlas maintains the setup instructions separately. A clean `atlas doctor` verifies the workspace structure. It never runs those checks or certifies application behavior.

Link the check from `AGENTS.md` or the memory directory's `README.md`. Doctor checks simple relative Markdown links in both indexes and in the Markdown files they link to, one level deep. It reports a missing file as a `broken-context-link` advisory with the source line. Correct the link after confirming where the check moved. Doctor skips external URLs, symlinks, code examples and anchors. It does not interpret shell commands.

In a terminal, `init` runs interactively: it asks where the workspace should live (default `.ai`), previews every file before writing, and can launch a detected agent CLI (`claude`, `codex`, `cursor-agent`) with the handoff prompt.

## Safe to run on an existing repo

These are behaviors you can verify in two minutes, not promises:

- **Refuses dirty worktrees.** `init` and `doctor --fix` stop when you have uncommitted changes (and name the offending files); `--force` is the explicit override.
- **Preserves your content.** An existing `AGENTS.md` gets one fenced managed block appended; everything you wrote stays. Repairs never touch content outside managed blocks.
- **Idempotent.** A second `init` prints `Already up to date — nothing to write.`
- **Previewable.** `init --dry-run` shows planned scaffold actions without writing. Review the version stamp and lockfile after applying changes.
- **Plain files only.** Back up project memory before uninstalling. Remove only links that point to the Atlas workspace.

## One structure, everything in it

The scaffold is the boring part. The point is what collects in it as you work: plans, research, ADRs, vocabulary, memory, and review verdicts — in predictable locations agents resolve through `.ai/config.json`, instead of dissolving into chat history.

That routing is not Atlas-only. The managed block Atlas writes into `AGENTS.md` tells any agent — and any skill it runs, third-party or custom — to resolve artifact destinations through the config before writing. A planning skill's plan lands in the plans directory, a research skill's report in research, a review's verdict in results: one tree, no matter which tool wrote it.

This repository runs on Atlas. Its own workspace is the demo:

- [`.ai/LANGUAGE.md`](.ai/LANGUAGE.md) — vocabulary with an *Avoid* column that encodes real decisions ("Template ≠ Preset", the legacy name that is banned).
- [`.ai/memory/lessons.md`](.ai/memory/lessons.md) — earned lessons, e.g.: *"Bare managed-skill names collide in shared agent namespaces — Atlas's `review` collided with Claude Code's built-in PR-review skill in practice."*
- [`.ai/decisions/adrs/`](.ai/decisions/adrs) — ADRs that record rejected options, not just winners.
- [`.ai/results/`](.ai/results) — review verdicts from the `atlas-review` process gate.

### Existing workflows

If an agent already discovers project skills through a link, first setup preserves it and leaves that surface out of `agentSurfaces`. To connect Atlas later, first check which project skills would lose visibility and agree how to keep them available. Then opt in through the config and review the repair. Atlas continues to repair its managed links. A conflicting real directory or a conflicting link in a preset config without an installation lockfile requires a decision.

A new Atlas workspace skips template aliases for paths that already exist. For example, an existing `docs/adrs` directory stays in place. The [setup skill](skills/atlas-setup/SKILL.md) can link to that index or offer to replace overlapping parts of another workflow, such as Superpowers, with Atlas. The team decides what to switch and which records to keep.

Existing workspaces keep their `pathAliases`. Agents use them to route new outputs. Existing documents stay where they are, even during `atlas init` and `atlas doctor --fix --force`. A document under an alias no longer causes a CI failure. Teams that relied on automatic moves can ask the setup agent to propose specific source and destination paths. The agent moves approved files, updates links and checks the result.

Older setup and review skills also stay in place. Doctor flags possible overlap and can install missing Atlas skills under their current names.

## Checking project decisions

Plain Markdown needs no extra fields. To track a decision, add an Atlas comment immediately below its heading in a configured memory file.

```markdown
## Keep the health probe available
<!-- atlas: id=health-probe verified=2026-07-07 cites=src/health.js,test/health.test.js -->

Our deployment checks this path before routing traffic.
```

All fields are optional. Use repository-relative paths separated by commas without spaces. A retired entry can point to its replacement with `superseded-by=other-id`. Keep that id unique across the workspace.

Doctor reports missing citations, invalid dates, entries last verified more than 90 calendar days ago (UTC), duplicate ids, identical active text and broken or circular replacement links. These are local advisories. They never change the exit code, rewrite notes or send them elsewhere. In `atlas status --json`, see `health.findings` for these advisories. The `memoryFreshness` summary reports file counts and dates. A file's presence alone cannot establish that a decision still holds.

## Lean workspaces

The planning and review workflow is optional. `atlas init --template minimal` scaffolds only memory, vocabulary, the `AGENTS.md` block and the setup and compact skills; the plans, research, decisions, ADR and results paths are set to `null` in `.ai/config.json`, and `atlas-review` is not installed. Doctor treats a `null` path as disabled: it neither requires nor recreates it.

Any workspace can do the same selectively. Set individual paths to `null`, and list the skills to keep in `managedSkills` (for example `["atlas-setup", "atlas-compact"]`). When the field is absent, Atlas manages `atlas-setup`, `atlas-review` and `atlas-compact`.

### Optional change proposals

Use [`atlas-propose`](skills/atlas-propose/SKILL.md) when a decision changes how a feature should work. For example, should retrying an order after a timeout create a new order? The proposal names what must stay compatible, shows where the options differ and gives one check to settle the decision. It stays in chat unless you ask to save it to an enabled planning path. Routine work needs no proposal.

To install it locally, append `"atlas-propose"` to the existing `managedSkills` list in your workspace config. If the field is absent, set it to `["atlas-setup", "atlas-review", "atlas-compact", "atlas-propose"]` to preserve the defaults.

With the minimal template, keep just `["atlas-setup", "atlas-compact", "atlas-propose"]`. Save the config and commit it before running `atlas doctor --fix` in a clean worktree. Invoke `/atlas-propose` or ask your agent to read `atlas-propose/SKILL.md` under the configured skills directory. The Claude plugin also includes the skill for manual invocation. Removing a skill from the list stops Atlas from managing it. It leaves any installed files in place.

## Workspace status

`atlas status` is the read-only dashboard for the same workspace. It recomputes doctor health without applying fixes, inventories configured artifacts, reports memory freshness, compresses context-size risk to over-threshold files, and shows the newest review verdict. It always exits `0`; use `doctor` when you need a gate. `status --json` emits stable top-level keys: `initialized`, `identity`, `health`, `artifacts`, `memoryFreshness`, `contextBudgets`, and `lastReviewVerdict`. When `initialized` is `false`, the payload also includes `message` and `initCommand`. `health.classification` is one of `clean`, `fixable`, `manual`, or `not-initialized`.

Here is an example from the Atlas repository running 0.7.0.

```text
Atlas status

Identity:
  Template: library
  Workspace root: .ai
  Atlas version: 0.7.0 (CLI 0.7.0, current)
  Setup state: configured

Health:
  Classification: clean
  Findings: 0 manual, 0 fixable, 0 advisory

Artifacts:
  Plans: 4 files (2026-06-11 to 2026-07-21)
  Research: 1 file (2026-06-11)
  Decisions/ADRs: 5 files (2026-06-11 to 2026-12-01)
  Results: 1 file (2026-07-03)
  Memory: 4 files (2026-06-11 to 2026-12-29)
  Language: 1 file (2026-12-29)

Memory Freshness:
  Files: 4 files
  Date range: 2026-06-11 to 2026-12-29
  Last memory commit: 2026-12-29
  Entry metadata: counts-only

Context Budgets:
  No files over threshold.
  Root instructions: 1,884 chars
  On-demand memory and vocabulary: 7,456 chars

Last Review Verdict:
  conditional pass - .ai/results/2026-07-02-gate-atlas-core-0-4-0.md (2026-07-03)
```

## `doctor` in CI

```yaml
- name: Atlas structural gate
  run: npx --no-install atlas doctor   # after installing the locked project dependencies
```

The exit codes are a frozen contract:

| Exit | Meaning |
| --- | --- |
| `0` | Workspace clean — advisories never affect the exit code |
| `1` | Fixable drift — `atlas doctor --fix` repairs it deterministically |
| `2` | Manual conflicts that need a human |

Advisories (setup pending, empty memory, oversized context) inform and never fail a build. `doctor --json` emits the findings as structured data for scripting. Pin the version rather than `@latest`: managed skill files are byte-compared, so upgrading the package and running `doctor --fix` belong in the same change.

Atlas estimates the root instruction budget from `AGENTS.md` and `CLAUDE.md`. It reports on-demand memory and vocabulary separately in `status` and under `contextBudgets.onDemand` in JSON. Individual file limits still apply to memory, vocabulary, decisions and managed skills. These sizes are estimates. Atlas does not measure what an agent reads.

A useful memory index can stand alone. An untouched example plus blank topics still triggers `empty-memory`. For an oversized file, use `atlas doctor --handoff context-size`. The agent needs explicit approval before editing or moving content, even when the compact skill is disabled.

## Matching skills to the CLI

Each managed skill declares its exact `metadata.atlas-cli-version` in `SKILL.md`. The agent checks the local executable with `atlas --version` before starting. The workspace stamp records the last CLI that wrote the workspace and cannot establish which executable is running.

For example, if the installed CLI is older than the skill, the agent should offer two options and wait for approval.

1. Upgrade the project CLI to the skill’s exact version, including any prerelease suffix.
2. Keep the CLI and use the complete skill from that release, including its references. Preserve local changes. If that release did not ship the skill, explain that the downgrade is unavailable.

Reverse the choices for a newer CLI. Reload the selected skill and check the version again. Keep older CLIs from moving documents by checking the preview before any repair.

Doctor reports a different pin as `skill-version-mismatch`. A customized entry without a readable pin gets `skill-version-unknown`. Both are advisories. Normal repair keeps the customized entry and its companion files together. Identify the original release or reconcile the whole skill with the installed package before using it. Preserve local changes and the rule that only agents move approved documents. A reset overwrites customizations across all selected skills. Project-owned skills are separate.

## Updating

`atlas update` checks npm for a newer release and prints the pinned upgrade command. `doctor --check-updates` runs the same check as an advisory. Both require explicit invocation. A plain `atlas doctor` runs offline.

The workspace records how it was written, and `doctor` uses both records:

- `config.json` carries `atlasVersion`, the package version that last wrote the workspace. A newer CLI reports a `atlas-version-behind` advisory until you run `doctor --fix`; an older CLI hits an `atlas-version-ahead` manual conflict instead of silently reverting newer managed files (`--force` is the explicit override).
- `atlas.lock.json` records a content baseline for every managed skill file. A file that differs from the package but matches its baseline was never touched locally, so `--fix` updates it. A file that differs from both is a deliberate customization: `doctor` reports a `customized-skill` advisory and `--fix` leaves it alone. Keep the customization with `doctor --adopt-skills` (the advisory returns only when a later release changes that skill), or overwrite it with `doctor --fix --reset-skills`.

Workspaces scaffolded before the lockfile existed classify old skill content as customized once — run `doctor --fix --reset-skills` after upgrading if you never customized the managed skills.

### Editor schemas

The package includes [the configuration schema](schema/config.schema.json) and [the managed file schema](schema/atlas-lock.schema.json). Point your editor at the files in the installed package to match its version. The CLI also checks normalized paths and aliases pointing to disabled directories.

## Reviews that leave a verdict

For a formal review, `atlas-review` records a verdict and evidence in the configured results directory. With results disabled, the agent can provide informal feedback in chat. Recording a formal verdict requires a decision to enable a results path.

Claude Code users run `/atlas-review`. Any other agent gets the same behavior from one instruction: *"read `.ai/skills/atlas-review/SKILL.md`"*.

## Works with your agent

Atlas writes the [AGENTS.md](https://agents.md) standard as its entrypoint, so most agents need zero configuration:

| Agent | How it picks up Atlas |
| --- | --- |
| Claude Code | `CLAUDE.md` imports `AGENTS.md`; skills via `.claude/skills` symlink or the plugin |
| Codex | Reads `AGENTS.md` natively |
| Cursor | Reads `AGENTS.md` natively; `.cursor/skills` symlink provided |
| GitHub Copilot | Reads `AGENTS.md` in the coding agent and VS Code |
| Gemini CLI | One setting: `contextFileName: "AGENTS.md"` |
| Anything else | One instruction: "read AGENTS.md, resolve paths through .ai/config.json" |

Claude Code users can also install through the marketplace:

```text
/plugin marketplace add Blazity/atlas
/plugin install atlas@blazity
/atlas:atlas-setup
```

## Scope and non-goals

Atlas Core ships two kinds of gates today:

- **Structural gates** — `doctor`'s deterministic workspace checks with the frozen exit codes above.
- **Process gates** — `atlas-review`'s evidence-based verdicts, written into the workspace.

It does **not** run your tests, evals, or policy checks (execution gates are where the standard points next, not what Core does today), it is not an agent runtime, and it does not generate code.

## Privacy

The CLI sends no telemetry. Workspace checks run locally. Only an explicit update check contacts npm. Atlas has one runtime dependency ([@clack/prompts](https://www.npmjs.com/package/@clack/prompts) for the interactive terminal UI). Review project context for private information before committing it.

## Requirements

Node.js ≥ 20 and a Git repository. Interactive `atlas init` can initialize Git with your approval. For noninteractive setup, run `git init` first. Atlas supports macOS and Linux. Windows is untested.

## Built with Atlas

Developed on the Atlas standard by Blazity:

- [Atlas Eve Starter](https://github.com/Blazity/atlas-eve-starter) — starter monorepo for production-style agents
- [Next.js Migration Plugin](https://github.com/Blazity/nextjs-migration-plugin) — website → Next.js migrations with build gates and visual verification
- [AI Workflow](https://github.com/Blazity/ai-workflow) — issue → plan → implementation → reviewed PR agent workflows

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports with `atlas doctor` output are triage-ready thanks to the bracketed finding codes. Security reports go through [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © [Blazity](https://blazity.com)

---

<p align="center">
  <a href="https://blazity.com"><img src="https://github.com/Blazity.png" width="72" alt="Blazity"></a>
</p>
<p align="center">
  <sub>Atlas is built and maintained by <a href="https://blazity.com">Blazity</a> — the standard behind our own AI tooling. More at <a href="https://blazity.com/atlas">blazity.com/atlas</a>.</sub>
</p>
