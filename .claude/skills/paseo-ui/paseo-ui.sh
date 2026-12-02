#!/usr/bin/env bash
# A Paseo daemon of this checkout's own, serving Paseo's web UI with this checkout's plugin
# installed. Its home is in the checkout's git directory, so each worktree gets its own and
# the user's Paseo is never touched. PASEO_UI_HOME picks another home, as the end-to-end tests do.
# The daemon runs the Paseo this repository pins, which devenv builds the first time, or the one on
# PATH outside devenv, or PASEO_UI_PASEO, as the end-to-end tests set once they've found it.
set -euo pipefail

root=$(git rev-parse --show-toplevel)
home=${PASEO_UI_HOME:-"$(git rev-parse --absolute-git-dir)/paseo-ui"}
plugin=$(jq -r .id "$root/paseo-plugin.json")

if [[ -n ${PASEO_UI_PASEO:-} ]]; then
  paseo=$PASEO_UI_PASEO
elif command -v devenv >/dev/null; then
  paseo="$(cd "$root" && devenv build outputs.paseo | jq -r '."outputs.paseo"')/bin/paseo"
else
  paseo=paseo
fi

# Without what Paseo tells its agents' commands of the agent and workspace they're in, which this
# daemon hasn't: run by another Paseo's agent, paseo would act for it here, sending a message as an
# agent's rather than a person's.
on_home() {
  env -u PASEO_AGENT_ID -u PASEO_WORKSPACE_ID "$paseo" "$@" --home "$home"
}

case "${1:-}" in
  start)
    if [[ ! -f $home/config.json ]]; then
      mkdir -p "$home"
      # An OS-chosen port, so the daemons of several worktrees don't collide.
      on_home daemon config set daemon.listen 127.0.0.1:0 --string >/dev/null
      on_home daemon config set daemon.relay.enabled false >/dev/null
      on_home daemon config set features.webUi.enabled true >/dev/null
      # Otherwise the first start downloads a speech model.
      on_home daemon config set features.dictation.enabled false >/dev/null
      on_home daemon config set pluginsEnabled true >/dev/null
    fi
    if [[ $(on_home daemon status --json | jq -r .localDaemon) != running ]]; then
      on_home daemon start >/dev/null
    fi
    if on_home plugin ls --json | jq -e --arg id "$plugin" 'any(.[]; .id == $id)' >/dev/null; then
      on_home plugin reload "$plugin" >/dev/null
    else
      on_home plugin add "$root" --id "$plugin" >/dev/null
    fi
    on_home daemon status --json | jq -r '"url: http://\(.listen)/", "server: \(.serverId)"'
    ;;
  stop)
    on_home daemon stop >/dev/null
    ;;
  paseo)
    shift
    on_home "$@"
    ;;
  which)
    echo "$paseo"
    ;;
  *)
    echo "usage: $0 start | stop | paseo <paseo command> | which" >&2
    exit 2
    ;;
esac
