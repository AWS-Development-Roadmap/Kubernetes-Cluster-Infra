output "debian_vms" {
  value = {
    for id, vm in module.proxmox_vm : id => {
      vm_id          = vm.vm_id
      name           = vm.name
      ipv4_addresses = vm.ipv4_addresses
    }
  }
}