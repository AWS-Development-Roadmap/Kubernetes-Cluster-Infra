resource "proxmox_virtual_environment_download_file" "debian_image" {
  content_type = "import"
  datastore_id = "local"
  node_name    = var.proxmox_node

  url       = "https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2"
  file_name = "debian-13-genericcloud-amd64.qcow2"
}