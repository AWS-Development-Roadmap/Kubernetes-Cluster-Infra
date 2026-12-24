locals {
  ssh_public_key = trimspace(file(pathexpand(var.ssh_public_key_path)))

  vms = {
    "301" = {
      name      = "docker-01"
      cores     = 4
      memory    = 4096
      disk_size = 64
    }

    "302" = {
      name      = "monitoring-01"
      cores     = 2
      memory    = 4096
      disk_size = 64
    }

    "303" = {
      name      = "database-01"
      cores     = 4
      memory    = 8192
      disk_size = 100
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