# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.7.0] - 2026-12-29

### Added

- Interactive `atlas init` offers to initialize Git in a new project. It waits for confirmation before running `git init`.
- Setup, review, compact and propose now declare an exact CLI version. On mismatch, the agent offers to align the CLI or the skill and waits for approval. Doctor reports mismatched pins even in adopted customizations.
- The optional `atlas-propose` skill drafts a change in chat when a project decision affects the outcome. Add it to `managedSkills` to install it. The default skill selections stay the same.
- Doctor checks optional memory metadata and reports local context advisories. These checks do not change exit codes or rewrite project files.
- The package includes editor schemas for workspace configuration and managed file baselines.
- Doctor reports broken local Markdown links in the agent and memory indexes and the guides they link to. These advisories never change the exit code or trigger a repair.

### Changed

- Document moves are agent-only. Aliases guide new outputs. Documents under existing aliases no longer trigger repairs or CI failures, and the CLI leaves older skill files in place. The setup agent proposes moves for approval and verifies the updated links.
- New workspaces skip template aliases for existing paths. Upgrades keep configured aliases.
- The managed instruction block and setup verification guide ask agents to check the original request and accepted amendments against observed behavior, try a counterexample and identify gaps in coverage.
- The managed setup skill now starts with existing tests and can teach a new agent to repeat one local workflow. A new verification reference ships with setup. Project-specific skills remain outside Atlas repair and reset operations.
- The instruction block points to the memory index so agents can load relevant decisions on demand. Review the block and setup skill updates with `atlas doctor` when upgrading.

### Fixed

- First setup preserves existing project skill links. Configured workspaces skip onboarding. Setup reports changes without suggesting a blanket staging command.
- Doctor recognizes commented version pins, reports unreadable managed files, and preserves references belonging to customized skills with unknown or mismatched versions.
- The memory index can carry the project context alone. Status separates optional memory and vocabulary from the root instruction budget.
- The fallback compaction handoff requires approval, and formal reviews respect disabled result paths.
- Setup prompts and agent launches follow the configured skills directory. Workspaces that disable setup no longer offer a missing skill.

## [0.6.0] - 2026-12-07

### Added

- `atlas status`: a read-only dashboard of the workspace (identity, setup
  state, artifact paths and counts), with `--json`. It always exits 0.
- `paths.plans`, `research`, `decisions`, `adrs` and `results` accept `null`
  to disable them. Doctor neither requires nor creates a disabled path,
  `status` reports it as disabled, and an alias pointing at a disabled path is
  a config error.
- Optional `managedSkills` config array selecting which managed skills are
  installed, checked and recorded in the lockfile. Configs without it keep all
  three skills.
- `minimal` template: memory, vocabulary and the setup and compact skills
  only, with no planning or review directories and no `atlas-review`.
- `status --json` artifact entries include a `disabled` boolean.

### Changed

- The managed AGENTS.md block is written with blank lines inside its markers,
  and doctor compares block bodies, so Markdown formatters such as Prettier no
  longer cause `stale-managed-block`. Existing workspaces get one fixable
  `stale-managed-block` after upgrading; run `atlas doctor --fix`.
- The managed block tells agents to read the memory directory and vocabulary
  file before changing code, and not to create paths set to `null`.
- The packaged setup skill is Prettier-formatted, and the setup and compact
  skills refer to `atlas-review` only when the workspace enables it.

## [0.5.0] - 2026-07-07

### Added

- Workspace version stamping: `init` and `doctor --fix` record the package
  version as `atlasVersion` in `config.json`. A newer CLI reports an
  `atlas-version-behind` advisory; an older CLI hits an `atlas-version-ahead`
  manual conflict instead of silently reverting newer managed files
  (`--force` overrides).
- Managed-skill baselines in `atlas.lock.json` (machine-owned, written by
  `init` and `doctor --fix`; a missing lockfile is fixable drift).
- `doctor --adopt-skills` records current managed-skill contents as their
  baselines; `doctor --fix --reset-skills` overwrites customized skills with
  the packaged versions.
- `atlas update` checks npm for a newer release and prints the pinned
  upgrade command; `doctor --check-updates` reports the same check as an
  advisory. These are the only commands that touch the network, and only
  when explicitly invoked.

### Changed

- Managed skill files that differ from both the packaged version and their
  recorded baseline are now `customized-skill` advisories (exit 0) instead of
  fixable drift, and `doctor --fix` leaves them alone (ADR-0004). Workspaces
  scaffolded before the lockfile existed classify old skill content as
  customized once — run `doctor --fix --reset-skills` after upgrading if the
  managed skills were never customized.

## [0.4.0] - 2026-07-06

### Added

- Context-size advisories in `doctor`: AI-facing files (`AGENTS.md`,
  `CLAUDE.md`, vocabulary, memory, decisions, managed skills) are measured
  against heuristic character budgets with usage bars, approximate token
  counts, and remediation hints. Advisory-only — exit codes are unchanged
  and `--fix` never mutates semantic content.
- `atlas doctor --handoff context-size` prints a safe agent prompt for
  context cleanup (exit 0 whenever the prompt or no-op notice prints);
  interactive `doctor` runs offer to print it or launch a detected agent.
- `atlas-compact`, the third managed skill: turns the context-size report
  into a propose-then-apply cleanup loop with a before/after `doctor` run.
- `doctor --json` includes per-finding `details` lines when present.
- `atlas --version` / `-v`; help output now documents every flag and the
  frozen exit-code contract.
- `atlas doctor --json` emits findings as structured data for CI and scripting.
- `init --here` for deliberate nested workspaces; without it, init refuses
  repository subdirectories and names the repository root.
- Dirty-worktree refusals list the offending paths and say when only
  untracked files are present.
- `doctor` in a repository without a workspace prints a single
  "run atlas init" pointer instead of a finding wall (exit code unchanged).
- `skill-link-collision` findings carry a concrete remediation hint.
- `stale-managed-block` finding code distinguishes an edited managed block
  from a missing one.
- Language and memory scaffolds ship one marked example entry each; init
  output ends with a commit nudge and both Claude Code invocations.
- CI workflow running the test suite and the dogfooded local `doctor`,
  issue forms, PR template, CONTRIBUTING.md, SECURITY.md.
- npm keywords, benefit-first package and plugin descriptions,
  `blazity-atlas` bin alias, homepage and bugs metadata.

### Changed

- Errors print before usage; bare `atlas` shows help with exit 0; the
  interactive init path validates flags like the non-interactive path.
- Default path aliases use neutral docs folders (`docs/plans`, `docs/specs`,
  `docs/adrs`).
- `atlas-setup` skill prefers a locally installed CLI before the network
  fallback and requires a cold-context first-value proof. This is a managed
  skill edit: after upgrading, `atlas doctor` reports fixable drift once —
  run `atlas doctor --fix`.
- README rewritten developer-first: real terminal output, comparison table,
  scope and non-goals, FAQ, privacy statement.
- Removed the artificial spinner delay in interactive init.

## [0.3.0] - 2026-06-12

### Added

- Review skill shipped as second managed skill (`atlas-review`:
  Intake/Plan/Review/Gate/Postmortem with verdict artifacts).
- Seven-phase setup skill.
- Workspace-root question with `--root` flag and `.atlas` pointer discovery.
- Advisory doctor severity with `setupState` sentinel.
- `--yes`/`--force` split.
- Agent launcher (`claude`/`codex`/`cursor-agent`).

### Changed

- Managed skills renamed to `atlas-setup`/`atlas-review` with automatic
  legacy migration.
- `.gitkeep` handling for empty artifact directories.

## [0.2.1] - 2026-06-09

### Changed

- README onboarding simplification; no functional changes.

## [0.2.0] - 2026-06-08

### Changed

- Package consolidated into Blazity/atlas as `@blazity-atlas/core`
  (formerly `@blazity-atlas/ai-harness`).

### Added

- Deterministic templates: standard, library, app, monorepo, agency.
- Claude Code plugin + marketplace path.
