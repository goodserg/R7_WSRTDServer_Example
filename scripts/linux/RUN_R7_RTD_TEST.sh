#!/usr/bin/env bash

set -u

PACKAGE_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
exec bash "$PACKAGE_ROOT/service/scripts/run-r7-rtd-test-linux.sh"

