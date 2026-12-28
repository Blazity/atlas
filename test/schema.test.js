import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createDefaultConfig, getTemplateNames, managedSkillNames, optionalArtifactPaths } from "../src/config.js";
import { lockfileContent, sha256 } from "../src/lockfile.js";

async function schema(name) {
  return JSON.parse(await readFile(new URL(`../schema/${name}.schema.json`, import.meta.url), "utf8"));
}

test("editor choices cover the CLI templates, selected skills and nullable paths", async () => {
  const { properties } = await schema("config");
  const config = createDefaultConfig();
  assert.deepEqual(properties.template.enum, getTemplateNames());
  assert.deepEqual(properties.agentSurfaces.items.enum, config.agentSurfaces);
  assert.deepEqual(properties.managedSkills.items.enum, managedSkillNames);
  assert.equal(properties.managedSkills.uniqueItems, true);
  assert.deepEqual(properties.paths.required.toSorted(), Object.keys(config.paths).sort());
  for (const [key, path] of Object.entries(properties.paths.properties)) {
    assert.equal(path.$ref, optionalArtifactPaths.includes(key) ? "#/$defs/optionalPath" : "#/$defs/path");
  }
});

test("the lockfile schema supports old single hashes and both hashes of an adopted file", async () => {
  const lock = await schema("atlas-lock");
  const entry = lock.properties.files.additionalProperties;
  const baseline = { sha256: sha256("custom"), packaged: sha256("default") };
  const file = JSON.parse(lockfileContent("0.6.0", { "file.md": baseline }));
  assert.deepEqual(lock.required.toSorted(), Object.keys(file).sort());
  assert.deepEqual(entry.required, ["sha256"]);
  for (const [key, digest] of Object.entries(file.files["file.md"])) {
    assert.equal(entry.properties[key].$ref, "#/$defs/hash");
    assert.match(digest, new RegExp(lock.$defs.hash.pattern, "u"));
  }
});
