locals {
  ssh_public_key = trimspace(file(pathexpand(var.ssh_public_key_path)))

  vms = {
    "301" = {
      name      = "management-01"
      cores     = 8
      memory    = 8096
      disk_size = 64
      ip_address = "192.168.0.150/24"
    }
  }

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