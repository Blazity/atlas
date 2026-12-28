---
name: atlas-propose
description: Draft a proposal when a change needs a decision about scope, architecture, compatibility, data or side effects. Use only on request.
disable-model-invocation: true
---

# Propose a change

Skip the proposal for routine, unambiguous work. Reuse the existing issue or request and its accepted amendments. Inspect the relevant contract, code and tests before asking a question. Flag missing sources and separate assumptions from established constraints.

Keep the draft short.

1. State the observable outcome and what must keep working.
2. Show the smallest example where two plausible choices behave differently. For example, would retrying a timed-out order create another order or return the first one?
3. Recommend a choice and explain its cost. Ask only about an unresolved decision that would change the work.
4. Give one check that would settle the question, with a specific input and expected result.

Keep the draft in chat unless asked to save it. For a saved proposal, read `.ai/config.json` or follow the `.atlas` pointer. Resolve `paths.plans` through the configured root and aliases. If plans are disabled or no workspace is configured, keep the draft in chat. Omit private details. A proposal grants no permission to implement or publish.
