#!/usr/bin/env bash
set -Eeuo pipefail
[[ $(id -un) == jenkins ]]
[[ $PWD == /var/lib/jenkins/workspace/Upforex-Frontend-CI/ci-runs/* ]]
[[ $(basename "$PWD") =~ ^[0-9]+$ ]]
echo 'Verifying the exact versioned public CMS seed and all declared translations with loopback-only networking. No backend is modified, proxied or replaced. Live CMS/sitemap checks run separately before/after switching.'
npm run verify:seo -- --require-complete
node "$UPFOREX_CI_TOOLS/cleanup-audit-html.cjs" "$PWD" seo
npm run verify:ssr-i18n -- --require-complete
node "$UPFOREX_CI_TOOLS/cleanup-audit-html.cjs" "$PWD" ssr-i18n
node "$UPFOREX_CI_TOOLS/cleanup-build.cjs" "$PWD"
node "$UPFOREX_CI_TOOLS/package-release.cjs"
