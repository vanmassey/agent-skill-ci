#!/usr/bin/env node
import { run } from "./scan.js";

const args = process.argv.slice(2);
const input = (name, fallback) => {
  const envName = `INPUT_${name.toUpperCase().replaceAll("-", "_")}`;
  const at = args.indexOf(`--${name}`);
  if (at !== -1) return args[at + 1] ?? "";
  return process.env[envName] ?? fallback;
};

if (args.includes("--help") || args.includes("-h")) {
  console.log("Agent Skill CI\n\nUsage: agent-skill-ci [--path <file-or-directory>] [--format text|json|annotations] [--fail-on error|warning|info]\n\nScans a SKILL.md file or recursively discovers SKILL.md files in a directory.");
  process.exit(0);
}

const allowed = ["--path", "--format", "--fail-on"];
const unknown = args.find((arg) => arg.startsWith("--") && !allowed.includes(arg));
if (unknown) { console.error(`Unknown option: ${unknown}`); process.exit(2); }

const result = await run({ path: input("path", "."), format: input("format", process.env.GITHUB_ACTIONS === "true" ? "annotations" : "text"), failOn: input("fail-on", "warning"), github: process.env.GITHUB_ACTIONS === "true" });
if (result.error) { console.error(`agent-skill-ci: ${result.error}`); process.exit(2); }

if (result.format === "json") {
  console.log(JSON.stringify({ files: result.files, findings: result.findings, summary: result.summary }, null, 2));
} else if (result.format === "annotations") {
  for (const f of result.findings) {
    const level = f.severity === "error" ? "error" : f.severity === "warning" ? "warning" : "notice";
    const props = [`file=${escapeProperty(f.file)}`, `line=${f.line}`, `title=${escapeProperty(f.rule)}`].join(",");
    console.log(`::${level} ${props}::${escapeData(f.message)}`);
  }
  console.log(`Agent Skill CI: ${result.summary.files} file(s), ${result.summary.errors} error(s), ${result.summary.warnings} warning(s), ${result.summary.infos} note(s).`);
} else {
  for (const f of result.findings) console.log(`${f.file}:${f.line}: ${f.severity} ${f.rule} ${f.message}`);
  console.log(`\nScanned ${result.summary.files} file(s): ${result.summary.errors} error(s), ${result.summary.warnings} warning(s), ${result.summary.infos} note(s).`);
}

const rank = { error: 3, warning: 2, info: 1 };
const threshold = rank[result.failOn];
if (!threshold) { console.error("--fail-on must be error, warning, or info."); process.exit(2); }
if (result.findings.some((f) => rank[f.severity] >= threshold)) process.exit(1);

function escapeProperty(value) { return String(value).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A").replaceAll(":", "%3A").replaceAll(",", "%2C"); }
function escapeData(value) { return String(value).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A"); }
