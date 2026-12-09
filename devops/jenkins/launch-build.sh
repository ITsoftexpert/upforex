#!/usr/bin/env bash
set -Eeuo pipefail
[[ $(id -un) == jenkins ]]
ci=$(realpath -- "$1")
[[ $ci == /var/lib/jenkins/workspace/Upforex-Frontend-CI/ci-runs/* ]]
number=$(basename "$ci")
[[ $number =~ ^[0-9]+$ ]]
[[ $ci == /var/lib/jenkins/workspace/Upforex-Frontend-CI/ci-runs/$number ]]
[[ -f $ci/package-lock.json ]]
"/var/lib/jenkins/upforex-ci-tools/v7/memory-preflight.sh"
available=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
free_kib=$(df -Pk "$ci" | awk 'NR==2 {print $4}')
(( available >= 2097152 )) || { echo 'STOP: at least 2048 MiB available RAM is required; live services were not changed.'; exit 1; }
(( free_kib >= 1310720 )) || { echo 'STOP: at least 1280 MiB disk space is required after checkout; live services were not changed.'; exit 1; }
[[ -f /sys/fs/cgroup/cgroup.controllers ]]
runtime=/var/www/Upforex/runtimes/node-v24.18.0
[[ $("$runtime/bin/node" --version) == v24.18.0 ]]
echo 'Build limits: 1792 MiB RAM, no swap, one CPU, one Angular worker. Live services are outside this unit.'
sudo -n /usr/bin/systemd-run --quiet --collect --wait --pipe \
 --unit="upforex-ci-$number" --uid=jenkins --gid=jenkins \
 --property=MemoryMax=1792M --property=MemoryHigh=1792M --property=MemorySwapMax=0 \
 --property=CPUQuota=100% --property=TasksMax=256 --property=OOMPolicy=kill --property=OOMScoreAdjust=1000 \
 --property=RuntimeMaxSec=1500 --property=KillMode=control-group --property=Nice=10 \
 --property=NoNewPrivileges=yes --property=PrivateTmp=yes --property=ProtectSystem=strict \
 --property="ReadWritePaths=$ci /var/lib/jenkins/.npm" --property="WorkingDirectory=$ci" \
 --setenv=HOME=/var/lib/jenkins --setenv="PATH=$runtime/bin:/usr/local/bin:/usr/bin:/bin" \
 --setenv=NG_BUILD_MAX_WORKERS=1 --setenv="NODE_OPTIONS=--max-old-space-size=1024 --max-semi-space-size=16" \
 --setenv=UPFOREX_CI_TOOLS=/var/lib/jenkins/upforex-ci-tools/v7 \
 /bin/bash /var/lib/jenkins/upforex-ci-tools/v7/run-build.sh

echo 'Running strict initial-HTML checks in a separate loopback-only network namespace against the approved versioned release content.'
sudo -n /usr/bin/systemd-run --quiet --collect --wait --pipe \
 --unit="upforex-ci-$number-verify" --uid=jenkins --gid=jenkins \
 --property=MemoryMax=1792M --property=MemoryHigh=1792M --property=MemorySwapMax=0 \
 --property=CPUQuota=100% --property=TasksMax=256 --property=OOMPolicy=kill --property=OOMScoreAdjust=1000 \
 --property=RuntimeMaxSec=2100 --property=KillMode=control-group --property=Nice=10 \
 --property=NoNewPrivileges=yes --property=PrivateTmp=yes --property=PrivateNetwork=yes --property=ProtectSystem=strict \
 --property="ReadWritePaths=$ci" --property="WorkingDirectory=$ci" \
 --setenv=HOME=/var/lib/jenkins --setenv="PATH=$runtime/bin:/usr/local/bin:/usr/bin:/bin" \
 --setenv=NG_BUILD_MAX_WORKERS=1 --setenv="NODE_OPTIONS=--max-old-space-size=1024 --max-semi-space-size=16" \
 --setenv=UPFOREX_CI_TOOLS=/var/lib/jenkins/upforex-ci-tools/v7 \
 /bin/bash /var/lib/jenkins/upforex-ci-tools/v7/run-verify.sh
