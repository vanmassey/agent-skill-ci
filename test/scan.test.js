import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { run } from "../src/scan.js";

const valid = `---\nname: sample\ndescription: Help with a focused task.\n---\n# Instructions\n\nBe clear and useful.\n`;
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "agent-skill-ci-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test("accepts valid skill metadata", async (t) => {
  const root = await fixture(t);
  await fs.writeFile(path.join(root, "SKILL.md"), valid);
  const result = await run({ path: root, format: "json" });
  assert.equal(result.summary.files, 1);
  assert.equal(result.summary.errors, 0);
});

test("reports missing required metadata", async (t) => {
  const root = await fixture(t);
  await fs.writeFile(path.join(root, "SKILL.md"), "---\nname: sample\n---\nInstructions\n");
  const result = await run({ path: root });
  assert.ok(result.findings.some((finding) => finding.rule === "metadata.description" && finding.severity === "error"));
});

test("discovers nested skills and ignores dependency folders", async (t) => {
  const root = await fixture(t);
  await fs.mkdir(path.join(root, "nested"), { recursive: true });
  await fs.mkdir(path.join(root, "node_modules", "ignored"), { recursive: true });
  await fs.writeFile(path.join(root, "nested", "SKILL.md"), valid);
  await fs.writeFile(path.join(root, "node_modules", "ignored", "SKILL.md"), "not a skill");
  const result = await run({ path: root });
  assert.equal(result.summary.files, 1);
  assert.deepEqual(result.files, [path.join("nested", "SKILL.md")]);
});

test("returns a useful error for a missing path", async () => {
  const result = await run({ path: path.join(os.tmpdir(), "missing-agent-skill-ci-path") });
  assert.match(result.error, /path does not exist/);
});
