#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
[[ ${EXPECTED_SOURCE_COMMIT:-} =~ ^[a-f0-9]{40}$ ]] || { echo "Expected source commit is required."; exit 1; }
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
[[ $(id -un) == ubuntu && $(uname -s) == Linux && $(uname -m) == x86_64 ]] || { echo 'STOP: expected the Upforex Ubuntu x86_64 server.'; exit 1; }
[[ $(hostname -I) == *172.31.19.3* ]] || { echo 'STOP: unexpected server private IP.'; exit 1; }
sudo -n true
exec 9>/home/ubuntu/.upforex-frontend-deploy.lock
flock -n 9 || { echo 'STOP: another frontend deployment is running.'; exit 1; }
[[ -f /home/ubuntu/.pm2/pm2.pid ]] && kill -0 "$(cat /home/ubuntu/.pm2/pm2.pid)" || { echo 'STOP: existing ubuntu PM2 daemon is not running.'; exit 1; }
export PM2_HOME=/home/ubuntu/.pm2
pm2_bin=$(command -v pm2 || true)
[[ -n $pm2_bin ]] || pm2_bin=/usr/local/bin/pm2
[[ -x $pm2_bin ]] || { echo 'STOP: existing PM2 CLI not found.'; exit 1; }
system_node=$(command -v node)
cd "$here"
sha256sum -c SHA256SUMS
available=$(df -Pk /var/www/Upforex | awk 'NR==2 {print $4}')
(( available >= 786432 )) || { echo 'STOP: need at least 768 MiB free before extracting; no live files were changed.'; exit 1; }
parent=/var/www/Upforex/releases
[[ -d $parent ]] || sudo install -d -o ubuntu -g ubuntu -m 755 "$parent"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
release="$parent/${EXPECTED_SOURCE_COMMIT:0:12}-$stamp"
mkdir -m 755 "$release"
ops="/home/ubuntu/upforex-release-operations/ci-$stamp"
mkdir -p -m 700 "$ops"
chmod 700 /home/ubuntu/upforex-release-operations "$ops"
runtime=/var/www/Upforex/runtimes/node-v24.18.0/bin/node
[[ $("$runtime" --version) == v24.18.0 ]]
tar --no-same-owner -xzf upforex-frontend-release.tar.gz -C "$release"
"$runtime" "$here/release-helper.cjs" manifest "$release"
"$pm2_bin" jlist --silent > "$ops/before.json"
"$runtime" "$here/release-helper.cjs" snapshot "$ops/before.json" "$ops" "$release" "$runtime" "$system_node"
cp "$here/release-helper.cjs" "$ops/release-helper.cjs"
"$runtime" "$here/release-helper.cjs" dedup "$release" "$ops/old.config.json"
"$runtime" "$here/release-helper.cjs" manifest "$release"
if [[ -f $PM2_HOME/dump.pm2 ]]; then cp -p "$PM2_HOME/dump.pm2" "$ops/dump-before.pm2"; fi
cat > "$ops/rollback.sh" <<EOF
#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export PM2_HOME=/home/ubuntu/.pm2
[[ \$(id -un) == ubuntu ]]
"$pm2_bin" delete Upforex-Portal > "$ops/manual-rollback.log" 2>&1 || true
"$pm2_bin" start "$ops/old.config.json" --only Upforex-Portal >> "$ops/manual-rollback.log" 2>&1
for attempt in {1..30}; do
  if curl -fsS --max-time 5 http://127.0.0.1:4000/ -o /dev/null; then
    "$pm2_bin" save >> "$ops/manual-rollback.log" 2>&1
    echo 'Previous frontend restored; backend was not restarted.'
    exit 0
  fi
  sleep 1
done
echo 'Rollback started but frontend health check failed; inspect the private rollback log.'
exit 1
EOF
chmod 700 "$ops/rollback.sh"
candidate_pid=''
switched=0
committed=0
cleanup(){
  code=$?
  trap - EXIT INT TERM HUP
  if [[ -n $candidate_pid ]] && kill -0 "$candidate_pid" 2>/dev/null; then kill "$candidate_pid" 2>/dev/null || true; fi
  if (( switched == 1 && committed == 0 )); then
    echo 'Current release did not pass; restoring the previous frontend.'
    bash "$ops/rollback.sh" || echo "ROLLBACK NEEDS ATTENTION: $ops/manual-rollback.log"
  fi
  if (( code != 0 )); then echo "STOPPED. Private deployment logs: $ops"; fi
  exit "$code"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
"$runtime" "$here/release-helper.cjs" seed-cache "$release" "$ops/old.config.json"
test_port=$("$runtime" "$here/release-helper.cjs" port)
"$runtime" "$here/release-helper.cjs" candidate "$ops/new.config.json" "$ops/candidate.pid" "$ops/candidate.log" "$test_port"
candidate_pid=$(cat "$ops/candidate.pid")
ready=0
for attempt in {1..45}; do
  kill -0 "$candidate_pid" 2>/dev/null || break
  if curl -fsS --max-time 3 "http://127.0.0.1:$test_port/" -o /dev/null 2>/dev/null; then ready=1; break; fi
  sleep 1
done
(( ready == 1 )) || { echo "Candidate did not start; existing live frontend is unchanged. See $ops/candidate.log"; exit 1; }
echo 'Checking candidate SSR in all 11 languages, canonical, hreflang, exact assets and fonts...'
"$runtime" "$here/release-helper.cjs" health "http://127.0.0.1:$test_port" "$release" > "$ops/candidate-health.json"
kill "$candidate_pid"
for attempt in {1..10}; do kill -0 "$candidate_pid" 2>/dev/null || break; sleep 1; done
if kill -0 "$candidate_pid" 2>/dev/null; then echo 'STOP: candidate did not exit; live frontend was not changed.'; exit 1; fi
candidate_pid=''
"$pm2_bin" jlist --silent > "$ops/before-switch.json"
"$runtime" "$here/release-helper.cjs" guard "$ops/before-switch.json" "$ops"
echo 'Candidate passed. Switching only Upforex-Portal to the verified current build...'
switched=1
"$pm2_bin" delete Upforex-Portal > "$ops/switch.log" 2>&1
"$pm2_bin" start "$ops/new.config.json" --only Upforex-Portal >> "$ops/switch.log" 2>&1
ready=0
for attempt in {1..45}; do
 if curl -fsS --max-time 3 http://127.0.0.1:4000/ -o /dev/null 2>/dev/null; then ready=1; break; fi
 sleep 1
done
(( ready == 1 )) || { echo 'New frontend failed to start on port 4000.'; exit 1; }
"$runtime" "$here/release-helper.cjs" health http://127.0.0.1:4000 "$release" > "$ops/live-health.json"
"$pm2_bin" jlist --silent > "$ops/after.json"
"$runtime" "$here/release-helper.cjs" guard "$ops/after.json" "$ops" "$release" "$runtime"
"$pm2_bin" save >> "$ops/switch.log" 2>&1
committed=1
printf '\nLocal current frontend is healthy and saved in PM2. Checking public HTTPS...\n'
echo "Release: $release"
echo "Backend/other PM2 process PIDs and paths are unchanged."
echo "Rollback command: bash $ops/rollback.sh"
echo "Private logs/reports: $ops"
if "$runtime" "$here/release-helper.cjs" health https://www.upforex.com "$release" > "$ops/public-health.json" 2> "$ops/public-health-error.log"; then
 echo "DEPLOYED AND VERIFIED: frontend $EXPECTED_SOURCE_COMMIT, Node 24.18.0, port 4000."
 echo 'Local and public checks passed: 22 SSR pages in 11 languages, canonical/hreflang, exact JS/CSS and font bytes.'
else
 echo 'LOCAL DEPLOYMENT PASSED, BUT PUBLIC VERIFICATION IS PENDING.'
 echo "Public details: $ops/public-health-error.log"
 echo 'The healthy new release is running. Do not rebuild or delete dist; check Cloudflare/nginx/cache with the report.'
 exit 2
fi
