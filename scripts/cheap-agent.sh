#!/usr/bin/env bash
# Run a task on a low-cost model via whichever agent CLI is installed.
# Usage: scripts/cheap-agent.sh "<task>"
# Override models/CLI with env vars (model IDs go stale; edit here or export).
set -euo pipefail
task="${1:?usage: cheap-agent.sh \"<task>\"}"
task="$task

Constraint: Do not fix, patch, or \"clean up\" the intentional vulnerabilities catalogued in \`agents/VULNERABILITIES.md\` (missing scope checks, weak JWT secret, SSRF fetch, etc.). If a task would touch one, stop and report it instead."

CLAUDE_CHEAP_MODEL="${CLAUDE_CHEAP_MODEL:-haiku}"
OPENCODE_CHEAP_MODEL="${OPENCODE_CHEAP_MODEL:-anthropic/claude-haiku-5-5}"
CODEX_CHEAP_MODEL="${CODEX_CHEAP_MODEL:-gpt-5-mini}"   # adjust to a model your account has

case "${CHEAP_AGENT_CLI:-auto}" in
  auto)
    for c in claude opencode codex; do command -v "$c" >/dev/null && { CHEAP_AGENT_CLI=$c; break; }; done ;;
esac

case "${CHEAP_AGENT_CLI:-}" in
  claude)   exec claude -p --model "$CLAUDE_CHEAP_MODEL" "$task" ;;
  opencode) exec opencode run -m "$OPENCODE_CHEAP_MODEL" "$task" ;;
  codex)    exec codex exec -m "$CODEX_CHEAP_MODEL" "$task" ;;
  *) echo "No supported agent CLI found (claude, opencode, codex)" >&2; exit 1 ;;
esac
