---
name: atlas-propose
description: Draft a proposal when a change needs a decision about scope, architecture, compatibility, data or side effects. Use only on request.
disable-model-invocation: true
metadata:
  atlas-cli-version: "0.7.0-dev.0"
---

# Propose a change

## CLI version

Use only `@blazity-atlas/core@0.7.0-dev.0`. Run the project's local `atlas --version` (in Atlas Core, `node bin/atlas.js --version`). Require an exact match, including any prerelease suffix. Reuse the same executable throughout.

On mismatch, stop before writes. Show both versions. Offer to upgrade the CLI to this pin or downgrade this skill to the installed CLI’s release. Reverse the choices for a newer CLI. If the CLI is missing, offer to install the exact package above. Wait for approval.

Preserve local edits. Use the complete skill from the matching package or plugin, including its references. Explain any unavailable option. Never relabel a skill, force a repair or use the CLI to move documents. Reload the skill and verify the match before resuming.

## Draft

Skip the proposal for routine, unambiguous work. Reuse the existing issue or request and its accepted amendments. Inspect the relevant contract, code and tests before asking a question. Flag missing sources and separate assumptions from established constraints.

Keep the draft short.

1. State the observable outcome and what must keep working.
2. Show the smallest example where two plausible choices behave differently. For example, would retrying a timed-out order create another order or return the first one?
3. Recommend a choice and explain its cost. Ask only about an unresolved decision that would change the work.
4. Give one check that would settle the question, with a specific input and expected result.

Keep the draft in chat unless asked to save it. For a saved proposal, read `.ai/config.json` or follow the `.atlas` pointer. Resolve `paths.plans` through the configured root and aliases. If plans are disabled or no workspace is configured, keep the draft in chat. Omit private details. A proposal grants no permission to implement or publish.
