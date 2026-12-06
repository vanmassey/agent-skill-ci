# Agent Skill CI

[![CI](https://github.com/vanmassey/agent-skill-ci/actions/workflows/ci.yml/badge.svg)](https://github.com/vanmassey/agent-skill-ci/actions/workflows/ci.yml)

Lint agent skills before you rely on them. Agent Skill CI checks `SKILL.md` files for required metadata and instruction patterns that deserve a human review. It runs locally or as a GitHub Action and has no runtime dependencies.

## Quick start

Requires Node.js 20 or newer.

```sh
npx agent-skill-ci --path .
```

By default, a directory scan discovers files named `SKILL.md` recursively, including under `.agents`, `.claude`, and `.github`. Git metadata and common generated directories are skipped. To inspect one file directly:

```sh
npx agent-skill-ci --path .agents/skills/release/SKILL.md --format json
```

Exit status is `0` when no findings meet the failure threshold, `1` when the threshold is met, and `2` for invalid input or read errors. The default threshold is `warning`; use `--fail-on error` to make warnings advisory.

## GitHub Action

```yaml
name: Check agent skills
on: [pull_request]

jobs:
  skills:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: vanmassey/agent-skill-ci@v0.1.0
        with:
          path: .
          fail-on: warning
```

Findings appear as GitHub workflow annotations. The action runs directly on Node 20 and does not install packages.

## Checks

| Rule | Severity | What it looks for |
| --- | --- | --- |
| `metadata.frontmatter` | Error | Missing or unclosed YAML frontmatter |
| `metadata.name`, `metadata.description` | Error | Required fields missing or empty |
| `metadata.name-length`, `metadata.description-length` | Warning | Unusually long metadata |
| `permissions.broad-tools` | Warning | Wildcard or unrestricted `allowed-tools` value |
| `instruction.override` | Warning | Wording that asks an agent to ignore higher-priority instructions |
| `shell.remote-pipe` | Warning | Downloading and immediately executing remote content |
| `shell.destructive` | Error | A small set of clearly destructive shell commands |
| `secrets.network` | Warning | A likely secret reference and network request on the same line |

These are static heuristics. A finding is a prompt to review the line, not proof of malicious behavior; absence of findings is not a security guarantee. Rule coverage is intentionally narrow in this first version.

## CLI options

```text
agent-skill-ci [--path <file-or-directory>] [--format text|json|annotations] [--fail-on error|warning|info]
```

`--format annotations` is available for GitHub Actions command annotations. `--format json` emits machine-readable files, findings, and counts.

## Tests

Run the automated tests and example check with Node.js 20 or newer:

```sh
npm test
npm run check
```

## Development

```sh
npm start -- --path examples
npm run check
```

## License

MIT. See [LICENSE](LICENSE).
