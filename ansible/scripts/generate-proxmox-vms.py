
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

PROXMOX_URL = os.getenv(
    "PROXMOX_URL",
    "https://192.168.0.200:8006"
)

PROXMOX_TOKEN_ID = os.getenv("PROXMOX_TOKEN_ID")
PROXMOX_TOKEN_SECRET = os.getenv("PROXMOX_TOKEN_SECRET")

HOMEPAGE_URL = "https://192.168.0.200:8006"

BESZEL_URL = os.getenv(
    "BESZEL_URL",
    "https://beszel.serverden.online"
)

# Output directory
OUTPUT_DIR = (
    Path(__file__).resolve().parent.parent
    / "roles"
    / "management"
    / "templates"
    / "files"
)

PROXMOX_OUTPUT_FILE = OUTPUT_DIR / "proxmox-vms.yaml.j2"
BESZEL_OUTPUT_FILE = OUTPUT_DIR / "beszel-systems.yaml.j2"

# --------------------------------------------------
# Beszel Systems
# --------------------------------------------------

BESZEL_SYSTEMS = [
    {"name": "Immich", "icon": "immich.png"},
    {"name": "Jellyfin", "icon": "jellyfin.png"},
    {"name": "Mattermost", "icon": "mattermost.png"},
    {"name": "Media Automation", "icon": "mdi-server"},
    {"name": "N8N", "icon": "n8n.png"},
    {"name": "Nextcloud", "icon": "nextcloud.png"},
    {"name": "Ollama", "icon": "ollama.png"},
    {"name": "Proxmox", "icon": "proxmox.png"},
    {"name": "Vaultwarden", "icon": "vaultwarden.png"},
]

BESZEL_FIELDS = [
    "cpu",
    "memory",
    "disk",
    "network",
]

# --------------------------------------------------
# Proxmox API
# --------------------------------------------------

def get_proxmox_session():

    if not PROXMOX_TOKEN_ID or not PROXMOX_TOKEN_SECRET:
        sys.exit(
            "ERROR: Proxmox API token environment variables are missing."
        )

    urllib3.disable_warnings(
        urllib3.exceptions.InsecureRequestWarning
    )

    session = requests.Session()
    session.verify = False

    session.headers.update({
        "Authorization": (
            f"PVEAPIToken={PROXMOX_TOKEN_ID}={PROXMOX_TOKEN_SECRET}"
        )
    })

    return session


def get_nodes(session):

    response = session.get(
        f"{PROXMOX_URL}/api2/json/nodes",
        timeout=15
    )

    response.raise_for_status()

    return response.json()["data"]


def discover_vms(session):

    discovered = []

    for node in get_nodes(session):

        node_name = node["node"]

        # ------------------------------------------
        # Discover QEMU VMs
        # ------------------------------------------

        response = session.get(
            f"{PROXMOX_URL}/api2/json/nodes/{node_name}/qemu",
            timeout=15
        )

        response.raise_for_status()

        for vm in response.json()["data"]:

            # Skip Proxmox templates
            if vm.get("template", 0) == 1:
                continue

            discovered.append({
                "name": vm.get("name") or f"VM {vm['vmid']}",
                "vmid": vm["vmid"],
                "node": node_name,
                "type": "qemu",
                "status": vm.get("status", "unknown"),
            })

        # ------------------------------------------
        # Discover LXC containers
        # ------------------------------------------

        response = session.get(
            f"{PROXMOX_URL}/api2/json/nodes/{node_name}/lxc",
            timeout=15
        )

        response.raise_for_status()

        for container in response.json()["data"]:

            discovered.append({
                "name": (
                    container.get("name")
                    or f"LXC {container['vmid']}"
                ),
                "vmid": container["vmid"],
                "node": node_name,
                "type": "lxc",
                "status": container.get("status", "unknown"),
            })

    return sorted(
        discovered,
        key=lambda guest: guest["vmid"]
    )


# --------------------------------------------------
# Homepage Icon Selection
# --------------------------------------------------

def get_vm_icon(name):

    name = name.lower().replace("_", "-")

    service_icons = {
        "nextcloud": "nextcloud",
        "vaultwarden": "vaultwarden",
        "immich": "immich",
        "n8n": "n8n",
        "jellyfin": "jellyfin",
        "mattermost": "mattermost",
        "homepage": "homepage",
        "portainer": "portainer",
        "semaphore": "semaphore",
        "uptime-kuma": "uptime-kuma",
        "docker": "docker",
        "proxmox": "proxmox",
        "home-assistant": "home-assistant",
    }

    for service, icon in service_icons.items():
        if service in name:
            return f"{icon}.png"

    if "ubuntu" in name:
        return "ubuntu-linux.png"

    elif "debian" in name:
        return "debian-linux.png"

    elif "windows" in name:
        return "windows-11.png"

    return "linux.png"


# --------------------------------------------------
# Proxmox YAML Generation
# --------------------------------------------------

def generate_proxmox_yaml(vms):

    entries = []

    for vm in vms:

        name = vm["name"]
        guest_type = "VM" if vm["type"] == "qemu" else "LXC"

        entries.append({
            name: {
                "icon": get_vm_icon(name),

                "href": (
                    f"{HOMEPAGE_URL}/#v1:0:="
                    f"{vm['type']}%2F{vm['vmid']}:4:::::::"
                ),

                "description": (
                    f"{guest_type} - VMID {vm['vmid']} "
                    f"({vm['status']})"
                ),

                "proxmoxNode": vm["node"],
                "proxmoxVMID": vm["vmid"],
                "proxmoxType": vm["type"],

                "showStats": True,
            }
        })

    generated = yaml.safe_dump(
        entries,
        sort_keys=False,
        allow_unicode=True,
        default_flow_style=False,
    )

    # Eight spaces places VM/LXC cards inside Infrastructure.
    return "".join(
        "        " + line if line.strip() else line
        for line in generated.splitlines(keepends=True)
    )


# --------------------------------------------------
# Beszel YAML Generation
# --------------------------------------------------

def generate_beszel_yaml():

    entries = []

    for system in BESZEL_SYSTEMS:

        name = system["name"]

        entries.append({
            name: {
                "icon": system["icon"],
                "href": f"{BESZEL_URL}/",
                "description": "Beszel system monitoring",

                "widget": {
                    "type": "beszel",
                    "url": BESZEL_URL,

                    "username": "__BESZEL_USERNAME__",
                    "password": "__BESZEL_PASSWORD__",

                    "systemId": name,
                    "version": 2,
                    "fields": list(BESZEL_FIELDS),
                }
            }
        })

    generated = yaml.safe_dump(
        entries,
        sort_keys=False,
        allow_unicode=True,
        default_flow_style=False,
    )

    generated = generated.replace(
        "__BESZEL_USERNAME__",
        "'{% raw %}{{HOMEPAGE_VAR_BESZEL_USERNAME}}{% endraw %}'"
    )

    generated = generated.replace(
        "__BESZEL_PASSWORD__",
        "'{% raw %}{{HOMEPAGE_VAR_BESZEL_PASSWORD}}{% endraw %}'"
    )

    return "".join(
        "        " + line if line.strip() else line
        for line in generated.splitlines(keepends=True)
    ) + "\n"


# --------------------------------------------------
# File Writing
# --------------------------------------------------

def write_if_changed(output_file, generated):

    current = (
        output_file.read_text()
        if output_file.exists()
        else None
    )

    if current == generated:
        print(f"No changes detected: {output_file.name}")
        return

    output_file.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    output_file.write_text(generated)

    print(f"Updated: {output_file}")


# --------------------------------------------------
# Main
# --------------------------------------------------

def main():

    session = get_proxmox_session()

    print("Discovering Proxmox guests...")

    guests = discover_vms(session)

    qemu_count = sum(
        guest["type"] == "qemu"
        for guest in guests
    )

    lxc_count = sum(
        guest["type"] == "lxc"
        for guest in guests
    )

    print(f"Found {qemu_count} QEMU VMs.")
    print(f"Found {lxc_count} LXC containers.")
    print(f"Total Proxmox guests: {len(guests)}")

    # Generate Proxmox cards
    proxmox_yaml = generate_proxmox_yaml(guests)

    write_if_changed(
        PROXMOX_OUTPUT_FILE,
        proxmox_yaml
    )

    # Generate Beszel cards
    print(f"Generating {len(BESZEL_SYSTEMS)} Beszel cards...")

    beszel_yaml = generate_beszel_yaml()

    write_if_changed(
        BESZEL_OUTPUT_FILE,
        beszel_yaml
    )

    print("Homepage configuration generation complete.")


if __name__ == "__main__":
    main()
