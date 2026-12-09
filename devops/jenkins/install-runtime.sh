#!/usr/bin/env bash
set -Eeuo pipefail
[[ $(id -un) == ubuntu ]]
exec 8>"$HOME/.upforex-runtime-install.lock"
flock 8
parent=/var/www/Upforex/runtimes
target="$parent/node-v24.18.0"
if [[ -x $target/bin/node && -f $target/lib/node_modules/npm/bin/npm-cli.js ]]; then
 printf '%s  %s\n' '41a74efb34cbde5c7632cdac0cf8bd1a14d0b8d73dc1e82755014d9a9ce70f5c' "$target/bin/node" | sha256sum -c -
 [[ $("$target/bin/node" --version) == v24.18.0 ]]
 exit 0
fi
archive=''
while IFS= read -r file; do
 if printf '%s  %s\n' '783130984963db7ba9cbd01089eaf2c2efb055c7c1693c943174b967b3050cb8' "$file" | sha256sum -c - >/dev/null 2>&1; then archive=$file; break; fi
done < <(find /home/ubuntu -maxdepth 2 -type f -name node-v24.18.0-linux-x64.tar.gz -print)
if [[ -z $archive ]]; then
 mkdir -p "$HOME/.cache/upforex-runtime"
 archive="$HOME/.cache/upforex-runtime/node-v24.18.0-linux-x64.tar.gz"
 curl --proto '=https' --tlsv1.2 -fsSL --retry 2 --connect-timeout 15 --max-time 180 https://nodejs.org/download/release/v24.18.0/node-v24.18.0-linux-x64.tar.gz -o "$archive"
fi
printf '%s  %s\n' '783130984963db7ba9cbd01089eaf2c2efb055c7c1693c943174b967b3050cb8' "$archive" | sha256sum -c -
[[ -d $parent ]] || sudo -n install -d -o ubuntu -g ubuntu -m 755 "$parent"
[[ ! -e $target ]] || { echo 'Incomplete runtime exists; inspect it before retrying.'; exit 1; }
stage="$parent/.node-v24.18.0-install-$$"
mkdir -m 755 "$stage"
tar --no-same-owner -xzf "$archive" --strip-components=1 -C "$stage"
printf '%s  %s\n' '41a74efb34cbde5c7632cdac0cf8bd1a14d0b8d73dc1e82755014d9a9ce70f5c' "$stage/bin/node" | sha256sum -c -
[[ $("$stage/bin/node" --version) == v24.18.0 ]]
mv "$stage" "$target"
echo 'Dedicated frontend/build runtime ready: Node 24.18.0. System Node unchanged.'
