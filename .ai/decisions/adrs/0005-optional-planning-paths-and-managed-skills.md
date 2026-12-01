---
status: accepted
date: 2026-12-01
---

# Planning paths and managed skills become optional per workspace

Every workspace had to carry the plans, research, decisions, ADR and results directories and all three managed skills. Doctor reported a missing directory or skill as fixable drift (exit 1), and the config rejected anything but a non-empty string for those paths. Repositories that want Atlas only as a structural layer (one AGENTS.md, repo memory, vocabulary, doctor in CI) could not drop the planning and review workflow without failing CI. App templates that forks copy are the main case: the workflow directories and the five-mode review gate are process the template should not impose.

The managed AGENTS.md block also had two problems. It was written without blank lines inside its markers, so Markdown formatters such as Prettier added them and doctor then reported `stale-managed-block`. And it only routed writes: nothing told agents to read the memory and vocabulary the setup skill collects.

Decision:

1. **Optional planning paths.** `paths.plans`, `research`, `decisions`, `adrs` and `results` accept `null`, which disables the path. Doctor neither requires nor creates a disabled path, `status` reports it as disabled, and the context-size scan skips it. `memory`, `language` and `skills` stay required. A path alias that targets a disabled path is a config error. Resolving a disabled path throws, so callers cannot silently recreate it.
2. **Selectable managed skills.** An optional `managedSkills` array (drawn from `atlas-setup`, `atlas-review`, `atlas-compact`) selects which skills doctor installs, checks and records in the lockfile. A config without the field keeps all three, so existing workspaces are unchanged.
3. **`minimal` template.** Disables all five planning paths, uses no `docs/*` aliases, and installs only `atlas-setup` and `atlas-compact`.
4. **Formatter-stable managed block.** The block is written with a blank line after `BEGIN` and before `END`, and doctor compares block bodies, so blocks with or without those blank lines are both current. The block now tells agents to read the memory directory and vocabulary file before changing code, and that a `null` path must not be created.

## Considered Options

- **Remove the planning directories from every template.** Simplest for lean users, but breaks the workflow existing workspaces rely on. Rejected; the default stays unchanged.
- **Omit optional keys instead of `null`.** Indistinguishable from an incomplete or hand-broken config. Rejected in favour of an explicit `null`.
- **Make the review skill opt-in for every template.** Changes behaviour for existing users without a migration. Deferred; `managedSkills` makes it possible per workspace now.

## Consequences

- Workspaces that disable paths or skills pass doctor with exit 0 and are not refilled by `doctor --fix`.
- The managed block text changed, so existing workspaces see one fixable `stale-managed-block` after upgrading; `doctor --fix` resolves it. Blocks reformatted by Prettier afterwards stay clean.
- The packaged setup skill is now formatted the way Prettier would format it, so formatting a workspace no longer reports it as customized.
- `status --json` artifact entries gain a `disabled` boolean.
