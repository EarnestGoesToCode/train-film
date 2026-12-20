#!/bin/sh
# Starts the boss in a terminal on your Claude subscription, never on an API key.
cd "$(dirname "$0")" || exit 1
unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_BASE_URL
if ! claude auth status 2>/dev/null | grep -q '"authMethod": *"claude.ai"'; then
  echo "Claude Code is not signed in with your Claude subscription. Run this once, then try again:"
  echo "  claude auth login --claudeai"
  exit 1
fi
exec claude "$@"
