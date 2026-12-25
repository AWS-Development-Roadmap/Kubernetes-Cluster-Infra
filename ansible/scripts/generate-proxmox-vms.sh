#!/usr/bin/env bash
set -euo pipefail

VAULT_PASSWORD_FILE=$(mktemp)
VAULT_FILE=$(mktemp)

trap 'rm -f "$VAULT_PASSWORD_FILE" "$VAULT_FILE"' EXIT
chmod 600 "$VAULT_PASSWORD_FILE" "$VAULT_FILE"

printf '%s' "$ANSIBLE_VAULT_PASSWORD" > "$VAULT_PASSWORD_FILE"
unset ANSIBLE_VAULT_PASSWORD

ansible-vault view \
  ansible/inventory/group_vars/all/homepage-vault.yml \
  --vault-password-file "$VAULT_PASSWORD_FILE" \
  > "$VAULT_FILE"

export PROXMOX_TOKEN_ID="$(
  python3 -c 'import yaml,sys; print(yaml.safe_load(open(sys.argv[1]))["homepage_proxmox_token_id"])' "$VAULT_FILE"
)"

export PROXMOX_TOKEN_SECRET="$(
  python3 -c 'import yaml,sys; print(yaml.safe_load(open(sys.argv[1]))["homepage_proxmox_token_secret"])' "$VAULT_FILE"
)"

echo "::add-mask::$PROXMOX_TOKEN_ID"
echo "::add-mask::$PROXMOX_TOKEN_SECRET"

python3 ansible/scripts/generate-proxmox-vms.py