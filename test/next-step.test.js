import assert from "node:assert/strict";
import test from "node:test";

import { agentManagedBlock, initNextStepText } from "../src/templates.js";

test("initNextStepText leads with a self-locating pasteable agent prompt", () => {
  const text = initNextStepText();
  assert.match(text, /paste this to your coding agent/i);
  assert.match(text, /Read \.ai\/skills\/atlas-setup\/SKILL\.md and follow it/);
  assert.match(text, /finish the Atlas setup/i);
  assert.match(text, /ask concrete missing-context questions/i);
  assert.match(text, /Claude Code: run \/atlas-setup \(or \/atlas:atlas-setup with the Atlas plugin\)/);
  assert.match(text, /atlas doctor --fix/);
  assert.doesNotMatch(text, /Claude users can install the `atlas` plugin/);
  assert.doesNotMatch(text, /If you start from the skill first/);
});

test("agentManagedBlock carries the documentation depersonalization rules", () => {
  const block = agentManagedBlock();
  assert.match(block, /## Atlas Documentation Rules/);
  assert.match(block, /needs, decisions, and reasons, never individuals or internal process/);
  assert.match(block, /not "<name> wanted memory"/);
  assert.match(block, /personal names, private schedules, internal-only references, and absolute local paths/);
});

test("agentManagedBlock tells agents to read memory and vocabulary and to respect disabled paths", () => {
  const block = agentManagedBlock();
  assert.match(block, /Before changing code, read the memory directory \(`paths\.memory`\) and the vocabulary file \(`paths\.language`\)/);
  assert.match(block, /A path set to `null` is disabled: do not create it\./);
});

test("initNextStepText derives every workspace path from the given root", () => {
  const text = initNextStepText(".workspace");
  assert.match(text, /Read \.workspace\/skills\/atlas-setup\/SKILL\.md and follow it/);
  assert.doesNotMatch(text, /\.ai\//);
  assert.match(text, /Claude Code: run \/atlas-setup \(or \/atlas:atlas-setup with the Atlas plugin\)/);
  assert.match(text, /atlas doctor --fix/);
  assert.match(text, /git add \.workspace .*\.atlas/);
});
