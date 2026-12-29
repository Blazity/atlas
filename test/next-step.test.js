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

test("managed guidance points to project knowledge and protects existing records", () => {
  const block = agentManagedBlock();
  for (const file of [".ai/config.json", ".ai/memory/README.md", ".ai/LANGUAGE.md"]) {
    assert.ok(block.includes(`](${file})`));
  }
  assert.match(block, /explicit approval/);
  assert.match(block, /disabled paths/);
  assert.match(block, /private discussions/);
  assert.match(block, /accepted amendments/);
});

test("initNextStepText derives every workspace path from the given root", () => {
  const text = initNextStepText(".workspace");
  assert.match(text, /Read \.workspace\/skills\/atlas-setup\/SKILL\.md and follow it/);
  assert.doesNotMatch(text, /\.ai\//);
  assert.match(text, /Claude Code: run \/atlas-setup \(or \/atlas:atlas-setup with the Atlas plugin\)/);
  assert.match(text, /atlas doctor --fix/);
  assert.doesNotMatch(text, /git add/);
});
