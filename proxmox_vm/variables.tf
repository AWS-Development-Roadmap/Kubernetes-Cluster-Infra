variable "vm_id" {
  type = number
}

variable "name" {
  type = string
}

variable "cores" {
  type = number
}

variable "memory" {
  type = number
}

variable "disk_size" {
  type = number
}

variable "mac_address" {
  type    = string
  default = null
}

variable "node_name" {
  type = string
}

variable "template_vm_id" {
  type = number
}

variable "datastore_id" {
  type = string
}

variable "bridge" {
  type = string
}

variable "username" {
  type = string
}

variable "ssh_public_key" {
  type      = string
  sensitive = true
}

variable "user_data_file_id" {
  type = string
}

variable "ip_address" {
  type = string
}