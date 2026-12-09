#!/usr/bin/env bash
set -Eeuo pipefail
[[ $(id -un) == ubuntu ]]
[[ -s /home/ubuntu/.pm2/pm2.pid ]] && kill -0 "$(cat /home/ubuntu/.pm2/pm2.pid)"
export PM2_HOME=/home/ubuntu/.pm2
node=/var/www/Upforex/runtimes/node-v24.18.0/bin/node
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
private=$(mktemp -d /home/ubuntu/upforex-jenkins-check.XXXXXXXX)
chmod 700 "$private"
/usr/local/bin/pm2 jlist --silent > "$private/before.json"
release=$("$node" -e 'const fs=require("fs"),p=JSON.parse(fs.readFileSync(process.argv[1])).filter(p=>p.name==="Upforex-Portal");if(p.length!==1||p[0].pm2_env.status!=="online")process.exit(1);process.stdout.write(p[0].pm2_env.pm_cwd)' "$private/before.json")
[[ $release == /var/www/Upforex/releases/* ]]
"$node" "$here/release-helper.cjs" manifest "$release"
"$node" "$here/release-helper.cjs" health http://127.0.0.1:4000 "$release" > "$private/local-health.json"
"$node" "$here/release-helper.cjs" health https://www.upforex.com "$release" > "$private/public-health.json"
/usr/local/bin/pm2 jlist --silent > "$private/after.json"
"$node" -e 'const fs=require("fs"),a=require("assert/strict"),r=f=>JSON.parse(fs.readFileSync(f)).map(p=>({name:p.name,pid:p.pid,script:p.pm2_env.pm_exec_path}));a.deepEqual(r(process.argv[1]),r(process.argv[2]));console.log("PASS: no frontend/backend process was restarted.")' "$private/before.json" "$private/after.json"
echo "LIVE VERIFICATION PASSED. Reports: $private"
