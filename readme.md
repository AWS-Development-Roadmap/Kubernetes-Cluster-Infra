# Proxmox Debian Cloud-Init Template: Setup and Operations Guide

## 1. Purpose

This document describes a repeatable process for creating a Debian cloud-init template in Proxmox VE and using it to provision virtual machines with Terraform.

It covers:

- Preparing a Debian Generic Cloud image as a Proxmox VM.
- Configuring Cloud-Init and the QEMU guest agent.
- Preparing a reusable template.
- Understanding Cloud-Init's first-boot lifecycle.
- Managing SSH public-key authentication.
- Integrating Cloud-Init snippets with Terraform.
- Inspecting and troubleshooting Cloud-Init configuration.

The examples use placeholder values. Replace them with values appropriate to your Proxmox environment.

## 2. Architecture overview

The provisioning workflow has four main parts:

1. **Base image:** A Debian Generic Cloud image provides a minimal operating system with Cloud-Init installed.
2. **Proxmox template:** The image is imported into Proxmox, configured, cleaned, and converted into a reusable template.
3. **Terraform configuration:** Terraform renders per-VM Cloud-Init user-data, uploads it to Proxmox as a snippet, and references the uploaded snippet when creating each VM.
4. **Guest initialization:** On first boot, Cloud-Init configures the VM's hostname, account, SSH access, packages, and other settings.

```text
Terraform VM definitions
        |
        v
Render per-VM Cloud-Init YAML
        |
        v
Upload YAML as Proxmox snippet
        |
        v
Clone Proxmox Debian template
        |
        v
Attach Cloud-Init configuration
        |
        v
First boot: Cloud-Init initializes guest
        |
        +--> Hostname and network
        +--> Linux user and SSH public key
        +--> Packages and services
        |
        v
VM ready for administration
```

## 3. Prerequisites

Before starting, ensure that the following are available:

- A working Proxmox VE node.
- A storage target that supports VM disks.
- A Proxmox datastore configured to store snippets.
- A Debian Generic Cloud image compatible with the Proxmox environment.
- A Linux SSH key pair for administrative access.
- Terraform and a compatible Proxmox provider, if provisioning will be managed through Terraform.
- Network connectivity and a DHCP service, if using DHCP.

The Debian cloud image should include Cloud-Init. The QEMU guest agent must be installed inside the guest separately.

## 4. Cloud-Init fundamentals

Cloud-Init is an initialization service that configures a cloud image when it boots in a new instance. Proxmox provides configuration data to the VM through a Cloud-Init drive and can also reference custom user-data snippets.

### 4.1 Cloud-Init data types

| Data type | Purpose | Examples |
|---|---|---|
| User-data | Configures the operating system and user environment | Users, SSH keys, packages, commands |
| Network config | Configures network interfaces | DHCP, static IP configuration |
| Meta-data | Identifies the instance | Instance ID and hostname metadata |

### 4.2 First-boot lifecycle

A typical lifecycle is:

1. A VM is cloned from the prepared template.
2. Proxmox supplies the VM's Cloud-Init data.
3. The VM boots for the first time.
4. Cloud-Init reads the supplied configuration and performs initialization.
5. Cloud-Init records instance state so it can distinguish subsequent boots from initial provisioning.

Cloud-Init generally runs first-boot initialization once per instance. Changing user-data after initialization does not necessarily cause the new configuration to run automatically. For this reason, attach the intended user-data before the VM's first boot.

### 4.3 Proxmox-generated data and custom user-data

Proxmox can generate user-data and network data automatically. It can also attach a custom user-data snippet.

When a custom user-data file is supplied, do not assume it will be merged with every field in Proxmox's generated user-data. Treat the custom file as the user-data configuration that must contain all required user and initialization settings.

The command:

```bash
qm cloudinit dump <VMID> user
```

is useful for inspecting Proxmox-generated Cloud-Init user-data. It may not display the contents of a custom snippet attached to the VM.

Inspect the custom snippet itself on the Proxmox node, and inspect the delivered user-data from inside the guest when necessary.

## 5. Create the Debian template

### 5.1 Scope: procedure actually performed

This section documents the workflow used to create the working Debian 13 template. The commands below are generalized with placeholders, but the sequence reflects the steps performed:

1. Create a Proxmox VM shell.
2. Import the Debian 13 Generic Cloud image and attach it as the boot disk.
3. Add a Cloud-Init drive and configure the serial console, network, and QEMU guest-agent option.
4. Create a custom Cloud-Init user-data snippet and attach it before the VM's first boot.
5. Boot the VM, wait for Cloud-Init to finish, and access Debian through the Proxmox console.
6. Clean the machine ID and Cloud-Init state from inside Debian.
7. Shut down the VM and convert it to a Proxmox template.

The template creation was confirmed when Proxmox successfully converted the VM disk into a template volume. That confirms template creation; it does **not** by itself prove that cloned VMs receive unique machine IDs, distinct DHCP leases, or working Terraform-provided SSH configuration. Those checks are listed separately in Section 9.

The following example uses:

- `<TEMPLATE_ID>`: numeric VM ID reserved for the template.
- `<TEMPLATE_NAME>`: descriptive template name.
- `<STORAGE>`: Proxmox storage target for VM disks.
- `<IMAGE_PATH>`: path to the downloaded Debian Generic Cloud image.
- `<SNIPPET_DATASTORE>`: Proxmox datastore that stores snippets.

### 5.2 Create the VM shell

```bash
qm create <TEMPLATE_ID> \
  --name <TEMPLATE_NAME> \
  --memory 2048 \
  --cores 2 \
  --cpu host \
  --net0 virtio,bridge=<BRIDGE> \
  --ostype l26 \
  --agent enabled=1
```

The `--agent enabled=1` option enables the guest-agent communication channel in the VM configuration. It does not install the QEMU guest-agent package inside Debian.

### 5.3 Import and attach the Debian image

Import the cloud image:

```bash
qm importdisk <TEMPLATE_ID> <IMAGE_PATH> <STORAGE>
```

Attach the imported disk and configure the Cloud-Init drive:

```bash
qm set <TEMPLATE_ID> --scsihw virtio-scsi-pci --scsi0 <STORAGE>:vm-<TEMPLATE_ID>-disk-0
qm set <TEMPLATE_ID> --ide2 <STORAGE>:cloudinit
qm set <TEMPLATE_ID> --boot order=scsi0
qm set <TEMPLATE_ID> --serial0 socket --vga serial0
```

Use the exact volume identifier reported by the import command if it differs from the example.

### 5.4 Prepare the Cloud-Init snippet

Create a YAML file in the Proxmox snippets directory. The directory must be available through a datastore configured to support snippets.

Example path:

```text
/var/lib/vz/snippets/debian-cloud-init-template.yaml
```

Example user-data:

```yaml
#cloud-config
users:
  - default
  - name: ${ADMIN_USERNAME}
    groups: [sudo]
    shell: /bin/bash
    sudo: ALL=(ALL) NOPASSWD:ALL
    lock_passwd: true
    ssh_authorized_keys:
      - ${ADMIN_PUBLIC_KEY}

package_update: true
packages:
  - qemu-guest-agent

runcmd:
  - systemctl enable --now qemu-guest-agent
```

Replace the placeholders with the intended account and public key, or generate this file through a configuration-management workflow.

This baseline configuration:

- Retains the image's default user.
- Creates an administrative Linux account.
- Adds the account to the `sudo` group.
- Configures public-key authentication.
- Installs the QEMU guest agent.
- Enables and starts the guest agent.

Only public SSH keys belong in Cloud-Init. Never place a private SSH key in user-data, Terraform configuration, source control, or the VM.

### 5.5 Attach Cloud-Init configuration before first boot

Configure the custom user-data snippet and network settings before starting the template VM:

```bash
qm set <TEMPLATE_ID> --cicustom "user=<SNIPPET_DATASTORE>:snippets/debian-cloud-init-template.yaml"
qm set <TEMPLATE_ID> --ipconfig0 ip=dhcp
qm set <TEMPLATE_ID> --nameserver <DNS_SERVER>
qm set <TEMPLATE_ID> --searchdomain <DNS_SEARCH_DOMAIN>
qm cloudinit update <TEMPLATE_ID>
```

The datastore name and snippet path must match the actual Proxmox configuration.

### 5.6 Boot and initialize the template VM

Start the VM:

```bash
qm start <TEMPLATE_ID>
```

Allow the VM to boot. In the procedure performed, the guest was accessed through the Proxmox console. Wait for Cloud-Init to complete inside Debian:

```bash
sudo cloud-init status --wait
```

Confirm the guest agent is running:

```bash
systemctl status qemu-guest-agent
```

### 5.7 Clean instance identity and Cloud-Init state

Before converting the VM to a template, prepare it so clones do not inherit the same machine identity or Cloud-Init instance cache.

Inside the guest, after initial setup has completed:

```bash
sudo sh -c 'truncate -s 0 /etc/machine-id'
sudo rm -f /var/lib/dbus/machine-id
sudo ln -s /etc/machine-id /var/lib/dbus/machine-id
sudo cloud-init clean --logs --seed
```

These operations:

- Empty `/etc/machine-id` so a new identity can be generated on a subsequent boot.
- Remove the existing D-Bus machine-ID file or link.
- Link the D-Bus machine-ID path to `/etc/machine-id`.
- Remove Cloud-Init's cached instance state, logs, and seed data.

Do not reboot the prepared template VM after this cleanup. Shut it down and convert it to a template.

> The machine-ID cleanup is intended to prevent cloned guests from inheriting the same machine identity. Validate the result by booting multiple clones and checking their machine IDs and DHCP leases. DHCP behavior can also depend on the guest's network stack and DHCP client configuration.

### 5.8 Shut down and convert to a template

Shut down the VM from the Proxmox host:

```bash
qm shutdown <TEMPLATE_ID>
```

After it has stopped, convert it to a template:

```bash
qm template <TEMPLATE_ID>
```

The template is now available for cloning.

## 6. SSH authentication model

SSH public-key authentication uses a key pair:

- **Private key:** Kept securely on the administrator's workstation. It proves possession of the key and must not be distributed to VMs.
- **Public key:** Installed on the target Linux account in `~/.ssh/authorized_keys`.

### 6.1 Authentication flow

1. The provisioning system supplies the public key in Cloud-Init user-data.
2. Cloud-Init creates or configures the Linux account.
3. Cloud-Init installs the public key in that account's `authorized_keys` file.
4. The administrator connects using the matching private key.
5. SSH verifies that the client possesses the private key corresponding to an authorized public key.

Example Windows PowerShell command:

```powershell
ssh -i "$env:USERPROFILE\.ssh\<PRIVATE_KEY_FILENAME>" <USERNAME>@<VM_IP>
```

Example Linux or macOS command:

```bash
ssh -i ~/.ssh/<PRIVATE_KEY_FILENAME> <USERNAME>@<VM_IP>
```

### 6.2 Should the public key be stored in the template?

There are two common approaches:

**Approach A — Configure an administrative key in the template**

The template's baseline user-data creates a standard administrative account and installs a public key. Every clone inherits that initial account configuration.

**Approach B — Supply account and key per VM through Terraform**

The template provides the operating-system baseline. Terraform supplies the username and public key in each VM's custom user-data. This allows different VMs to receive different keys or accounts.

For Terraform-managed environments, per-VM configuration is often more flexible. Ensure the custom user-data contains all required account and SSH settings because it may replace, rather than merge with, Proxmox-generated user-data.

## 7. Terraform integration (separate from the verified template build)

The template creation above was performed manually in Proxmox. Terraform integration was then discussed as the intended way to clone the template and provide per-VM configuration.

The HCL below documents that design pattern; it should not be read as evidence that a complete Terraform apply and clone-validation cycle was successfully completed.

A common Terraform implementation has four stages:

1. Render one Cloud-Init YAML document per VM.
2. Upload each document to Proxmox as a snippet.
3. Pass the uploaded snippet ID to the VM module.
4. Attach the snippet through the VM's initialization configuration.

The following examples illustrate this pattern.

### 7.1 Render per-VM Cloud-Init user-data

```hcl
locals {
  cloud_init_config = {
    for vm_id, vm in local.vms : vm_id => templatefile(
      "${path.module}/cloud-init/debian.yaml.tftpl",
      {
        hostname       = vm.name
        username       = var.default_username
        ssh_public_key = local.ssh_public_key
      }
    )
  }
}
```

The `templatefile` function substitutes the variables into the YAML template for each VM.

### 7.2 Cloud-Init YAML template

Example `cloud-init/debian.yaml.tftpl`:

```yaml
#cloud-config

hostname: ${hostname}
fqdn: ${hostname}.local
manage_etc_hosts: true

users:
  - name: ${username}
    groups: [sudo]
    shell: /bin/bash
    sudo: ALL=(ALL) NOPASSWD:ALL
    ssh_authorized_keys:
      - ${ssh_public_key}
    lock_passwd: true

package_update: true
package_upgrade: true

packages:
  - qemu-guest-agent

runcmd:
  - systemctl enable --now qemu-guest-agent
```

The public key is injected as data. The corresponding private key remains on the administrator's workstation.

### 7.3 Upload rendered files as Proxmox snippets

```hcl
resource "proxmox_virtual_environment_file" "cloud_init" {
  for_each = local.cloud_init_config

  content_type = "snippets"
  datastore_id = "local"
  node_name    = var.proxmox_node

  source_raw {
    data      = each.value
    file_name = "cloud-init-${each.key}.yaml"
  }
}
```

The datastore used for snippets must support the `snippets` content type.

### 7.4 Pass the snippet ID to the VM module

```hcl
module "proxmox_vm" {
  source   = "./proxmox_vm"
  for_each = local.vms

  vm_id = tonumber(each.key)
  name  = each.value.name

  # Other VM sizing and networking inputs omitted.

  user_data_file_id = proxmox_virtual_environment_file.cloud_init[each.key].id
}
```

The map key ensures that each VM receives the snippet rendered for that same VM.

### 7.5 Attach the snippet in the VM resource

Inside the VM module:

```hcl
initialization {
  datastore_id = var.datastore_id

  ip_config {
    ipv4 {
      address = "dhcp"
    }
  }

  dns {
    servers = [var.dns_server]
    domain  = var.dns_search_domain
  }

  user_data_file_id = var.user_data_file_id
}
```

The `user_data_file_id` reference is the connection between the uploaded Cloud-Init snippet and the VM being provisioned.

**Important distinction:** the manually created template had its own custom Cloud-Init snippet attached during its initial boot. The Terraform design supplies a per-VM user-data file when creating a VM. Confirm the effective user-data on a test clone before relying on the per-VM configuration. Do not assume that Proxmox merges custom user-data with its generated user-data or with the template's original snippet.

## 8. Inspecting and troubleshooting Cloud-Init

Replace `<VMID>` with the target VM ID.

### 8.1 From the Proxmox host

Show the VM configuration:

```bash
qm config <VMID>
```

Inspect Proxmox-generated Cloud-Init data:

```bash
qm cloudinit dump <VMID> user
qm cloudinit dump <VMID> network
qm cloudinit dump <VMID> meta
```

Refresh the Cloud-Init drive after changing Proxmox Cloud-Init settings:

```bash
qm cloudinit update <VMID>
```

Inspect a custom snippet directly on the Proxmox node:

```bash
cat /var/lib/vz/snippets/<SNIPPET_FILENAME>
```

The actual path depends on the datastore configuration.

### 8.2 From inside the Debian guest

Check Cloud-Init status:

```bash
sudo cloud-init status --long
```

Inspect the user-data delivered to the guest:

```bash
sudo cat /var/lib/cloud/instance/user-data.txt
```

Inspect the network configuration, if present:

```bash
sudo cat /var/lib/cloud/instance/network-config
```

Check the authorized keys for a user:

```bash
sudo cat /home/<USERNAME>/.ssh/authorized_keys
```

Check the guest agent:

```bash
systemctl status qemu-guest-agent
```

Check the machine ID:

```bash
cat /etc/machine-id
```

Review Cloud-Init logs:

```bash
sudo less /var/log/cloud-init.log
sudo less /var/log/cloud-init-output.log
```

### 8.3 Common symptoms

| Symptom | What to investigate |
|---|---|
| SSH public key is absent from the uploaded snippet | Terraform variable values, `local.ssh_public_key`, and `templatefile` inputs |
| Key is in the snippet but absent in the guest | Whether the correct snippet is attached, whether it was attached before first boot, and Cloud-Init logs |
| `qm cloudinit dump <VMID> user` does not show the custom key | The command may show Proxmox-generated user-data rather than the custom snippet |
| `Permission denied (publickey)` | Username, guest `authorized_keys`, private/public key pairing, and SSH server configuration |
| Connection timeout or reset | VM address, network reachability, firewall, and SSH service; this is distinct from a key mismatch |
| Guest-agent information unavailable | Confirm the package is installed and the service is running inside Debian, as well as the Proxmox agent option |

## 9. Validation status and checklist

**Completed:** the Debian template VM was configured, initialized, cleaned, shut down, and successfully converted into a Proxmox template.

**Not yet established by the work documented here:** the behavior of multiple fresh clones, unique machine IDs and DHCP leases, and the complete Terraform-driven per-VM Cloud-Init and SSH workflow. The following are follow-up validation steps, not steps claimed as already completed.

- [ ] Clone at least two VMs from the template.
- [ ] Assign each clone a distinct hostname and per-VM Cloud-Init configuration.
- [ ] Boot both clones and confirm Cloud-Init completes successfully.
- [ ] Confirm each clone has a distinct machine ID.
- [ ] Confirm each clone receives the expected DHCP configuration and a distinct lease where the DHCP environment supports it.
- [ ] Confirm the expected public key is installed in each target account.
- [ ] Confirm SSH works using the matching private key.
- [ ] Confirm the QEMU guest agent is running and Proxmox can communicate with it.
- [ ] Confirm the Terraform plan and apply use the intended template and the correct per-VM snippet IDs.

Keep existing workloads separate from template validation. Use dedicated test VM IDs and names until the new template and provisioning workflow have been verified.

## 10. Operational reference

| Task | Command |
|---|---|
| Show VM configuration | `qm config <VMID>` |
| Inspect user-data generated by Proxmox | `qm cloudinit dump <VMID> user` |
| Inspect network data generated by Proxmox | `qm cloudinit dump <VMID> network` |
| Inspect metadata generated by Proxmox | `qm cloudinit dump <VMID> meta` |
| Refresh Cloud-Init drive | `qm cloudinit update <VMID>` |
| Check Cloud-Init inside Debian | `sudo cloud-init status --long` |
| Inspect delivered user-data | `sudo cat /var/lib/cloud/instance/user-data.txt` |
| Inspect authorized SSH keys | `sudo cat /home/<USERNAME>/.ssh/authorized_keys` |
| Check QEMU guest agent | `systemctl status qemu-guest-agent` |
| Check machine ID | `cat /etc/machine-id` |
| Convert a stopped VM to a template | `qm template <TEMPLATE_ID>` |

## 11. Security and maintenance considerations

- Never place private SSH keys in Cloud-Init user-data, Terraform variables, source control, or VM images.
- Restrict access to Terraform state and plan files because rendered user-data may contain public keys and other configuration details.
- Use a dedicated administrative account and follow the organization's sudo and SSH policies.
- Keep the Debian cloud image and template updated through a controlled rebuild process.
- Review package upgrades and initialization commands before using them in production.
- Keep the template powered off after identity cleanup and before cloning.
- Rebuild the template when making baseline operating-system changes rather than modifying a template while it is in active use.
- Test changes with disposable clones before applying them to important workloads.

---

## Summary

The verified work covered creation of the Debian 13 Cloud-Init template: importing the Generic Cloud image, configuring the VM and custom user-data, completing its first boot, cleaning machine identity and Cloud-Init state, and converting the stopped VM into a template.

Terraform per-VM snippet generation and attachment are documented separately as the intended provisioning design. The remaining validation is to clone the template, confirm unique guest identities and expected DHCP behavior, and verify that Terraform-supplied user-data installs the intended account and SSH public key.

Keep private SSH keys on the administrator's workstation. Only the matching public key should be placed in Cloud-Init user-data.
