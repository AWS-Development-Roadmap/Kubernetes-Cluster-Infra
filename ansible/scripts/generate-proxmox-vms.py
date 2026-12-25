
#!/usr/bin/env python3

import os
import sys
import requests
import urllib3
import yaml
from pathlib import Path

# --------------------------------------------------
# Configuration
# --------------------------------------------------

PROXMOX_URL = os.getenv("PROXMOX_URL", "https://192.168.0.200:8006")
PROXMOX_TOKEN_ID = os.getenv("PROXMOX_TOKEN_ID")
PROXMOX_TOKEN_SECRET = os.getenv("PROXMOX_TOKEN_SECRET")

OUTPUT_FILE = (
    Path(__file__).resolve().parent.parent
    / "ansible"
    / "roles"
    / "management"
    / "templates"
    / "files"
    / "proxmox-vms.yaml.j2"
)

# Homepage uses the Proxmox node and VMID to display stats.
HOMEPAGE_URL = "https://192.168.0.200:8006"

# --------------------------------------------------
# Proxmox API
# --------------------------------------------------

def get_proxmox_session():
    if not PROXMOX_TOKEN_ID or not PROXMOX_TOKEN_SECRET:
        sys.exit("ERROR: Proxmox API token environment variables are missing.")

    urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

    session = requests.Session()
    session.verify = False
    session.headers.update({
        "Authorization": (
            f"PVEAPIToken={PROXMOX_TOKEN_ID}={PROXMOX_TOKEN_SECRET}"
        )
    })

    return session


def get_nodes(session):
    response = session.get(f"{PROXMOX_URL}/api2/json/nodes")
    response.raise_for_status()
    return response.json()["data"]


def discover_vms(session):
    discovered = []

    for node in get_nodes(session):
        node_name = node["node"]

        response = session.get(
            f"{PROXMOX_URL}/api2/json/nodes/{node_name}/qemu"
        )
        response.raise_for_status()

        for vm in response.json()["data"]:
            # Only include running VMs.
            if vm.get("status") != "running":
                continue

            discovered.append({
                "name": vm.get("name") or f"VM {vm['vmid']}",
                "vmid": vm["vmid"],
                "node": node_name,
            })

    return sorted(discovered, key=lambda vm: vm["vmid"])


# --------------------------------------------------
# Homepage YAML generation
# --------------------------------------------------

def generate_yaml(vms):
    entries = []

    for vm in vms:
        name = vm["name"].replace('"', '\\"')

        entries.append({
            f"{name}": {
                "icon": "proxmox.png",
                "href": HOMEPAGE_URL,
                "description": f"Proxmox VM - VMID {vm['vmid']}",
                "proxmoxNode": vm["node"],
                "proxmoxVMID": vm["vmid"],
                "showStats": True,
            }
        })

    return yaml.safe_dump(
        entries,
        sort_keys=False,
        allow_unicode=True,
        default_flow_style=False,
    )


def main():
    session = get_proxmox_session()

    print("Discovering Proxmox VMs...")

    vms = discover_vms(session)

    print(f"Found {len(vms)} running VMs.")

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)

    generated = generate_yaml(vms)

    current = OUTPUT_FILE.read_text() if OUTPUT_FILE.exists() else None

    if current == generated:
        print("No changes detected.")
        return

    OUTPUT_FILE.write_text(generated)

    print(f"Updated: {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
