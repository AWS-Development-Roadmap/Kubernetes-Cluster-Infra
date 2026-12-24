terraform {
  required_version = ">= 1.11.0"

  required_providers {
    proxmox = {
      source  = "bpg/proxmox"
      version = "0.114.0"
    }

    local = {
      source  = "hashicorp/local"
      version = "2.5.3"
    }
  }
}