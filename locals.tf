locals {
  application_vms = {
    210 = {
      name        = "nextcloud-01"
      cores       = 4
      memory      = 8192
      disk_size   = 64
      mac_address = "BC:24:11:00:00:60"
    }
  }
}