#!/bin/sh
set -eu

action=$1
shift

usage() {
  printf 'Использование: ops/%s.sh [--editor] [--bot]\n' "$action"
  printf '%s\n' 'Укажите один или оба сервиса.'
}

editor=false
bot=false
while [ "$#" -gt 0 ]; do
  case "$1" in
    --editor) editor=true ;;
    --bot) bot=true ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'Неизвестный параметр: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

if [ "$editor" = false ] && [ "$bot" = false ]; then
  usage >&2
  exit 2
fi

cd "$(dirname "$0")/.."
set --
if [ "$editor" = true ]; then set -- "$@" editor; fi
if [ "$bot" = true ]; then
  if [ "$action" = start ] && [ ! -f .env ]; then
    printf '%s\n' 'Для бота создайте .env из .env.example и задайте DISCORD_TOKEN.' >&2
    exit 2
  fi
  set -- "$@" bot
fi
if [ "$action" = start ]; then set -- up -d --build --force-recreate "$@"; else set -- stop "$@"; fi
if [ "$editor" = true ]; then set -- --profile editor "$@"; fi
exec podman-compose "$@"
