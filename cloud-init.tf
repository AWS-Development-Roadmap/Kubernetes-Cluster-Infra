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