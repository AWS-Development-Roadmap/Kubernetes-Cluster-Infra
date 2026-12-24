module "proxmox_vm" {
  source            = "./proxmox_vm"
  for_each          = local.vms
  vm_id             = tonumber(each.key)
  name              = each.value.name
  cores             = each.value.cores
  memory            = each.value.memory
  disk_size         = each.value.disk_size
  mac_address       = try(each.value.mac_address, null)

  node_name         = var.proxmox_node
  template_vm_id    = var.debian_template_id
  datastore_id      = var.datastore_id
  bridge            = var.network_bridge

  username          = var.default_username
  ssh_public_key    = local.ssh_public_key
  user_data_file_id = proxmox_virtual_environment_file.cloud_init[each.key].id
}