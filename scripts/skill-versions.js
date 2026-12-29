import { readFileSync, writeFileSync } from "node:fs";

import { managedSkillNames } from "../src/config.js";
import { packageVersion, parseVersion } from "../src/version.js";

if (!parseVersion(packageVersion)) throw new Error("Atlas requires an exact package version.");
const check = process.argv.includes("--check");
const versionBlock = [
  "## CLI version",
  "",
  `Use only \`@blazity-atlas/core@${packageVersion}\`. Run the project's local \`atlas --version\` (in Atlas Core, \`node bin/atlas.js --version\`). Require an exact match, including any prerelease suffix. Reuse the same executable throughout.`,
  "",
  "On mismatch, stop before writes. Show both versions. Offer to upgrade the CLI to this pin or downgrade this skill to the installed CLI’s release. Reverse the choices for a newer CLI. If the CLI is missing, offer to install the exact package above. Wait for approval.",
  "",
  "Preserve local edits. Use the complete skill from the matching package or plugin, including its references. Explain any unavailable option. Never relabel a skill, force a repair or use the CLI to move documents. Reload the skill and verify the match before resuming.",
  ""
].join("\n");

function sync(file, render) {
  const url = new URL(`../${file}`, import.meta.url);
  const original = readFileSync(url, "utf8");
  const expected = render(original);
  if (expected === original) return;
  if (check) {
    console.error(`${file} must match Atlas ${packageVersion}. Run npm run sync:skills.`);
    process.exitCode = 1;
  } else {
    writeFileSync(url, expected);
  }
}

for (const name of managedSkillNames) {
  sync(`skills/${name}/SKILL.md`, (source) => {
    const pin = /^  atlas-cli-version: "[^"]+"$/m;
    const block = /^## CLI version\n[\s\S]*?(?=^## )/m;
    if (!pin.test(source) || !block.test(source)) throw new Error(`Missing version fields in ${name}`);
    return source.replace(pin, `  atlas-cli-version: "${packageVersion}"`).replace(block, versionBlock + "\n");
  });
}

sync(".claude-plugin/plugin.json", (source) => {
  const plugin = JSON.parse(source);
  if (plugin.version === packageVersion) return source;
  if (typeof plugin.version !== "string") throw new Error("Missing Atlas plugin version.");
  const updated = source.replace(/"version"\s*:\s*"[^"]+"/, `"version": "${packageVersion}"`);
  if (JSON.parse(updated).version !== packageVersion) throw new Error("Could not update Atlas plugin version.");
  return updated;
});
