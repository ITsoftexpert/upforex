#!/usr/bin/env bash
set -Eeuo pipefail
umask 022
[[ $(id -un) == jenkins ]]
[[ $PWD == /var/lib/jenkins/workspace/Upforex-Frontend-CI/ci-runs/* ]]
[[ $(basename "$PWD") =~ ^[0-9]+$ ]]
node --version
npm --version
node scripts/check-runtime.cjs
node "$UPFOREX_CI_TOOLS/restore-approved-snapshot.cjs"
npm ci --include=dev --prefer-offline --no-fund
free_kib=$(df -Pk . | awk 'NR==2 {print $4}')
(( free_kib >= 786432 )) || { echo 'STOP: less than 768 MiB remains after install. Live release unchanged.'; exit 1; }
node --test tests/runtime-compatibility.test.cjs tests/frontend-runtime-inspection.test.cjs "$UPFOREX_CI_TOOLS/verify-public-sitemap.test.cjs"
npm run build:ssr
node "$UPFOREX_CI_TOOLS/cleanup-build.cjs" "$PWD" --angular-only
echo 'BUILD COMPLETE. Strict pinned-source checks run next in a loopback-only unit; production CMS access remains unchanged.'
