#!/usr/bin/env bash
# Build the private CD for one Windows guest on the libvirt NAT network.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
dir="$HOME/.local/share/dory-dev"
guest="$dir/guest"
mkdir -p "$guest"
address=$(ip -4 -o addr show virbr0 | awk '{split($4,a,"/");print a[1];exit}')
: "${address:?Missing virbr0 IPv4 address}"
if [[ ! -e "$dir/server.key" ]]; then
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
    -keyout "$dir/server.key" -out "$guest/server.crt" -days 730 \
    -subj /CN=dory-dev -addext "subjectAltName=IP:$address"
  openssl rand -hex 32 > "$guest/token"
  echo "$address" > "$guest/address"
fi
cp scripts/dev-{native,guest}.mjs "$guest/"
printf '%s\r\n' '@echo off' 'node "%~dp0dev-guest.mjs"' 'pause' > "$guest/dory.cmd"
printf '%s\r\n' '@echo off' 'winget install -e --id OpenJS.NodeJS.LTS' 'winget install -e --id GoLang.Go' 'winget install -e --id Git.Git' 'pause' > "$guest/setup.cmd"
xorriso -as mkisofs -J -R -V DORY_DEV -o "$dir/dory-guest.iso" "$guest"
virsh_system() { virsh -c qemu:///system "$@"; }
volume=dory-guest-$(date +%s).iso
virsh_system vol-create-as default "$volume" "$(stat -c %s "$dir/dory-guest.iso")" --format raw
virsh_system vol-upload --pool default "$volume" "$dir/dory-guest.iso"
virsh_system change-media dory-win11 sdc "$(virsh_system vol-path --pool default "$volume")" --update --config
