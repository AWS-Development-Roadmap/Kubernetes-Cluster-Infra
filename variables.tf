variable "proxmox_endpoint" {
  type = string
}

variable "proxmox_api_token" {
  type      = string
  sensitive = true
}

variable "proxmox_node" {
  type    = string
  default = "pve"
}

variable "datastore_id" {
  type    = string
  default = "big-4tb"
}

variable "network_bridge" {
  type    = string
  default = "vmbr0"
}

variable "cluster_name" {
  type    = string
  default = "serverden"
}

variable "cluster_endpoint" {
  type    = string
  default = "https://192.168.0.117:6443"
}

variable "talos_version" {
  type    = string
  default = "v1.14.0"
}

variable "control_plane_ip" {
  type    = string
  default = "192.168.0.117"
}

variable "network_interface" {
  type    = string
  default = "eth0"
}

variable "network_gateway" {
  type    = string
  default = "192.168.0.1"
}

variable "network_mtu" {
  type    = number
  default = 1500
}

variable "debian_template_id" {
  description = "Proxmox VM ID of the Debian cloud-init template"
  type        = number
  default     = 9000
}

variable "default_username" {
  description = "Default Linux user created by Cloud-init"
  type        = string
  default     = "nurhaque"
}

variable "ssh_public_key_path" {
  description = "Path to the SSH public key used by Cloud-init"
  type        = string
  default     = "~/.ssh/homelab_ed25519.pub"
}