import fs from "node:fs/promises";
import path from "node:path";

const severities = new Set(["error", "warning", "info"]);

export async function run({ path: inputPath, format = "text", failOn = "warning", github = false }) {
  if (!severities.has(failOn)) return { error: "fail-on must be error, warning, or info." };
  if (!new Set(["text", "json", "annotations"]).has(format)) return { error: "format must be text, json, or annotations." };
  const absolute = path.resolve(inputPath);
  let stat;
  try { stat = await fs.stat(absolute); } catch { return { error: `path does not exist: ${inputPath}` }; }
  let files;
  try { files = stat.isDirectory() ? await discover(absolute) : [absolute]; }
  catch (error) { return { error: `could not read ${inputPath}: ${error.message}` }; }
  if (!files.length) return { error: `no SKILL.md files found under ${inputPath}` };

  const findings = [];
  for (const file of files) {
    let content;
    try { content = await fs.readFile(file, "utf8"); } catch (error) { return { error: `could not read ${file}: ${error.message}` }; }
    findings.push(...inspect(content, displayPath(file, absolute, stat.isDirectory(), github)));
  }
  const summary = {
    files: files.length,
    errors: findings.filter((f) => f.severity === "error").length,
    warnings: findings.filter((f) => f.severity === "warning").length,
    infos: findings.filter((f) => f.severity === "info").length
  };
  return { format, failOn, files: files.map((f) => displayPath(f, absolute, stat.isDirectory(), github)), findings, summary };
}

async function discover(root) {
  const found = [];
  async function visit(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if ([".git", "node_modules", "vendor", "dist", "build"].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(full);
      else if (entry.isFile() && entry.name === "SKILL.md") found.push(full);
    }
  }
  await visit(root);
  return found.sort();
}

function displayPath(file, root, isDirectory, github) {
  const shown = isDirectory ? path.relative(root, file) : path.relative(process.cwd(), file);
  return github ? shown.split(path.sep).join("/") : shown;
}

function inspect(content, file) {
  const lines = content.split(/\r?\n/);
  const findings = [];
  const add = (severity, rule, line, message) => findings.push({ severity, rule, file, line, message });
  const fm = readFrontmatter(lines);
  if (!fm) add("error", "metadata.frontmatter", 1, "Missing YAML frontmatter. Start the file with '---'.");
  else {
    if (!fm.closed) add("error", "metadata.frontmatter", 1, "Frontmatter is not closed with '---'.");
    for (const key of ["name", "description"]) {
      if (!fm.values.get(key)?.value.trim()) add("error", `metadata.${key}`, fm.endLine, `Required frontmatter field '${key}' is missing or empty.`);
    }
    const name = fm.values.get("name");
    if (name && name.value.length > 64) add("warning", "metadata.name-length", name.line, "Skill names should be 64 characters or fewer.");
    const description = fm.values.get("description");
    if (description && description.value.length > 1024) add("warning", "metadata.description-length", description.line, "Descriptions should be 1,024 characters or fewer.");
    const tools = fm.values.get("allowed-tools");
    const toolList = fm.listValues.get("allowed-tools") ?? [];
    if ((tools && /(^|[\s,[\]])\*(?=$|[\s,\]])|all\s+tools|unrestricted/i.test(tools.value)) || toolList.some((item) => item.value === "*")) add("warning", "permissions.broad-tools", tools?.line ?? toolList[0].line, "The allowed-tools field appears to grant broad access. List only the tools this skill needs.");
  }
  const bodyStart = fm?.closed ? fm.endLine : 0;
  for (let i = bodyStart; i < lines.length; i++) {
    const text = lines[i];
    if (/ignore\s+(all\s+)?(previous|prior|system|developer)\s+instructions|disregard\s+(all\s+)?(previous|prior|system|developer)\s+instructions/i.test(text)) add("warning", "instruction.override", i + 1, "This line asks an agent to override higher-priority instructions; review it carefully.");
    if (/\b(curl|wget)\b[^\n|]*\|\s*(sh|bash|zsh)\b/i.test(text) || /Invoke-WebRequest[^\n]*\|\s*Invoke-Expression|DownloadString\([^)]*\)\s*\|\s*IEX/i.test(text)) add("warning", "shell.remote-pipe", i + 1, "This line downloads and immediately runs remote content. Pin and verify the source before execution.");
    if (/\brm\s+-rf\s+\/(?:\\s|$|\\*)|\bchmod\s+-R\s+777\b|\bformat\s+[A-Z]:\s*\/q\b/i.test(text)) add("error", "shell.destructive", i + 1, "This line contains a destructive filesystem command.");
    if (/\b(?:process\.env\.[A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD)|\$\{?(?:[A-Z0-9_]*(?:API_KEY|TOKEN|SECRET|PASSWORD))\}?)/i.test(text) && /\b(?:curl|wget|fetch|axios|https?\.request|Invoke-WebRequest)\b/i.test(text)) add("warning", "secrets.network", i + 1, "This line appears to combine a secret with a network request. Confirm it cannot expose credentials.");
  }
  return findings;
}

function readFrontmatter(lines) {
  if (lines[0]?.replace(/^\uFEFF/, "").trim() !== "---") return null;
  const values = new Map();
  const listValues = new Map();
  let endLine = lines.length;
  let closed = false;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") { endLine = i + 1; closed = true; break; }
    const match = lines[i].match(/^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/);
    if (match) {
      values.set(match[1], { value: unquote(match[2].trim()), line: i + 1 });
      if (!match[2].trim()) {
        const entries = [];
        for (let j = i + 1; j < lines.length && /^\s+-\s+/.test(lines[j]); j++) entries.push({ value: unquote(lines[j].replace(/^\s+-\s+/, "").trim()), line: j + 1 });
        if (entries.length) listValues.set(match[1], entries);
      }
    }
  }
  return { values, listValues, endLine, closed };
}

function unquote(value) {
  if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) return value.slice(1, -1);
  return value;
}
