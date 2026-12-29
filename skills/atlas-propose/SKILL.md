---
name: atlas-propose
description: Draft a proposal when a change needs a decision about scope, architecture, compatibility, data or side effects. Use only on request.
disable-model-invocation: true
metadata:
  atlas-cli-version: "0.7.0-dev.0"
---

# Propose a change

## CLI version

Match `@blazity-atlas/core@0.7.0-dev.0` exactly, including prerelease suffixes. Check local `atlas --version` (Atlas Core: `node bin/atlas.js --version`). Reuse that executable.

Mismatch? Stop before writes. Show both versions. Offer to upgrade the CLI or downgrade this skill to match. Reverse for a newer CLI. Offer the pinned CLI if missing. Explain unavailable options. Wait for approval.

Keep local edits and all companion files together. Never relabel a pin, force repair or allow CLI document moves, even after downgrade. Reload the selected skill and recheck the version.

## Draft

Skip the proposal for routine, unambiguous work. Reuse the existing issue or request and its accepted amendments. Inspect the relevant contract, code and tests before asking a question. Flag missing sources and separate assumptions from established constraints.

Keep the draft short.

1. State the observable outcome and what must keep working.
2. Show the smallest example where two plausible choices behave differently. For example, would retrying a timed-out order create another order or return the first one?
3. Recommend a choice and explain its cost. Ask only about an unresolved decision that would change the work.
4. Give one check that would settle the question, with a specific input and expected result.

Keep the draft in chat unless asked to save it. For a saved proposal, read `.ai/config.json` or follow the `.atlas` pointer. Resolve `paths.plans` through the configured root and aliases. If plans are disabled or no workspace is configured, keep the draft in chat. Omit private details. A proposal grants no permission to implement or publish.
