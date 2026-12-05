#!/bin/sh
set -eu
exec "$(dirname "$0")/compose-service.sh" start "$@"
