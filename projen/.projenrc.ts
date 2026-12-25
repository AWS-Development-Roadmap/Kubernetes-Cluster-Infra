import { github, javascript, typescript } from "projen";
import * as fs from "fs";
import * as path from "path";

const project = new typescript.TypeScriptProject({
  name: "proxmox-github-actions",
  packageManager: javascript.NodePackageManager.NPM,
  projenrcTs: true,

  github: true,

  buildWorkflow: false,
  release: false,
  releaseToNpm: false,

  githubOptions: {
    pullRequestLint: false,
  },
});

/**
 * Terraform variables passed from GitHub Actions secrets.
 */
const terraformVariables = [
  '-var="proxmox_api_token=${{ secrets.PROXMOX_API_TOKEN }}"',
  '-var="proxmox_endpoint=${{ secrets.PROXMOX_ENDPOINT }}"',
];

/**
 * RustFS S3 credentials.
 *
 * GitHub Secrets:
 * RUSTFS_ACCESS_KEY
 * RUSTFS_SECRET_KEY
 */
const terraformEnvironment = {
  AWS_ACCESS_KEY_ID: "${{ secrets.RUSTFS_ACCESS_KEY }}",
  AWS_SECRET_ACCESS_KEY: "${{ secrets.RUSTFS_SECRET_KEY }}",
};

const configureSshKeySteps = [
  {
    name: "Configure Proxmox SSH Key",
    env: {
      PROXMOX_SSH_PRIVATE_KEY_B64: "${{ secrets.PROXMOX_SSH_PRIVATE_KEY_B64 }}",
    },
    run: [
      "mkdir -p ~/.ssh",
      "chmod 700 ~/.ssh",
      "printf '%s' \"$PROXMOX_SSH_PRIVATE_KEY_B64\" | base64 --decode > ~/.ssh/proxmox_terraform",
      "chmod 600 ~/.ssh/proxmox_terraform",
      "ssh-keygen -y -f ~/.ssh/proxmox_terraform > ~/.ssh/proxmox_terraform.pub",
      "chmod 644 ~/.ssh/proxmox_terraform.pub",
      "echo 'SSH keys configured successfully'",
    ].join("\n"),
  },
];

const configureProxmoxKnownHostsSteps = [
  {
    name: "Configure Proxmox SSH known host",
    run: 'mkdir -p "$HOME/.ssh" && ssh-keyscan 192.168.0.200 >> "$HOME/.ssh/known_hosts"',
  },
];

/**
 * Terraform Plan
 */
const planWorkflow = project.github?.addWorkflow("terraform");

planWorkflow?.on({
  push: {
    branches: ["main"],
  },
  pullRequest: {},
  workflowDispatch: {},
});

planWorkflow?.addJob("plan", {
  name: "Terraform Plan",
  runsOn: ["self-hosted"],
  env: terraformEnvironment,

  permissions: {
    contents: github.workflows.JobPermission.READ,
  },

  steps: [
    {
      name: "Checkout",
      uses: "actions/checkout@v4",
    },
    ...configureSshKeySteps,
    ...configureProxmoxKnownHostsSteps,
    {
      name: "Terraform Init",
      run: "terraform init -input=false -no-color",
    },
    {
      name: "Terraform Plan",
      run: [
        "terraform plan",
        "-input=false",
        "-no-color",
        "-out=tfplan",
        ...terraformVariables,
        "| tee plan.txt",
      ].join(" "),
    },
    {
      name: "Add Plan to Summary",
      run: [
        'echo "## Terraform Plan" >> "$GITHUB_STEP_SUMMARY"',
        'echo "" >> "$GITHUB_STEP_SUMMARY"',
        'echo "<details>" >> "$GITHUB_STEP_SUMMARY"',
        'echo "<summary>Show Terraform Plan</summary>" >> "$GITHUB_STEP_SUMMARY"',
        'echo "" >> "$GITHUB_STEP_SUMMARY"',
        "printf '\\x60\\x60\\x60text\\n' >> \"$GITHUB_STEP_SUMMARY\"",
        'cat plan.txt >> "$GITHUB_STEP_SUMMARY"',
        "printf '\\x60\\x60\\x60\\n' >> \"$GITHUB_STEP_SUMMARY\"",
        'echo "" >> "$GITHUB_STEP_SUMMARY"',
        'echo "</details>" >> "$GITHUB_STEP_SUMMARY"',
      ].join("\n"),
    },
    {
      name: "Upload Terraform Plan",
      uses: "actions/upload-artifact@v4",
      with: {
        name: "terraform-plan",
        path: "tfplan",
        retentionDays: "1",
      },
    },
  ],
});

/**
 * Terraform Apply
 */
const applyWorkflow = project.github?.addWorkflow("terraform-apply");

applyWorkflow?.on({
  workflowDispatch: {},
});

applyWorkflow?.addJob("plan", {
  name: "Terraform Plan",
  runsOn: ["self-hosted"],
  env: terraformEnvironment,

  permissions: {
    contents: github.workflows.JobPermission.READ,
  },

  steps: [
    {
      name: "Checkout",
      uses: "actions/checkout@v4",
    },
    ...configureSshKeySteps,
    ...configureProxmoxKnownHostsSteps,
    {
      name: "Terraform Init",
      run: "terraform init -input=false -no-color",
    },
    {
      name: "Terraform Plan",
      run: [
        "terraform plan",
        "-input=false",
        "-no-color",
        "-out=tfplan",
        ...terraformVariables,
        "| tee plan.txt",
      ].join(" "),
    },
    {
      name: "Add Plan to Summary",
      run: [
        'echo "## Terraform Plan" >> "$GITHUB_STEP_SUMMARY"',
        'echo "" >> "$GITHUB_STEP_SUMMARY"',
        'echo "<details>" >> "$GITHUB_STEP_SUMMARY"',
        'echo "<summary>Show Terraform Plan</summary>" >> "$GITHUB_STEP_SUMMARY"',
        'echo "" >> "$GITHUB_STEP_SUMMARY"',
        "printf '\\x60\\x60\\x60text\\n' >> \"$GITHUB_STEP_SUMMARY\"",
        'cat plan.txt >> "$GITHUB_STEP_SUMMARY"',
        "printf '\\x60\\x60\\x60\\n' >> \"$GITHUB_STEP_SUMMARY\"",
        'echo "" >> "$GITHUB_STEP_SUMMARY"',
        'echo "</details>" >> "$GITHUB_STEP_SUMMARY"',
      ].join("\n"),
    },
    {
      name: "Upload Terraform Plan",
      uses: "actions/upload-artifact@v4",
      with: {
        name: "terraform-plan",
        path: "tfplan",
        retentionDays: "1",
      },
    },
  ],
});

applyWorkflow?.addJob("apply", {
  name: "Terraform Apply",
  runsOn: ["self-hosted"],
  needs: ["plan"],
  environment: "terraform-apply",
  env: terraformEnvironment,

  permissions: {
    contents: github.workflows.JobPermission.READ,
  },

  steps: [
    {
      name: "Checkout",
      uses: "actions/checkout@v4",
    },
    ...configureSshKeySteps,
    ...configureProxmoxKnownHostsSteps,
    {
      name: "Download Terraform Plan",
      uses: "actions/download-artifact@v4",
      with: {
        name: "terraform-plan",
      },
    },
    {
      name: "Terraform Init",
      run: "terraform init -input=false -no-color",
    },
    {
      name: "Configure SSH known hosts",
      run: 'mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh" && : > "$HOME/.ssh/known_hosts" && ssh-keyscan -H 192.168.0.200 192.168.0.150 >> "$HOME/.ssh/known_hosts" && chmod 600 "$HOME/.ssh/known_hosts"',
    },
    {
      name: "Terraform Apply",
      run: "terraform apply -input=false -no-color -auto-approve tfplan",
    },
    {
      name: "Generate Proxmox VM Homepage Config",
      env: {
        ANSIBLE_VAULT_PASSWORD: "${{ secrets.ANSIBLE_VAULT_PASSWORD }}",
      },
      run: [
        "set -e",
        "VAULT_PASSWORD_FILE=$(mktemp)",
        "VAULT_FILE=$(mktemp)",
        'trap \'rm -f "$VAULT_PASSWORD_FILE" "$VAULT_FILE"\' EXIT',
        'chmod 600 "$VAULT_PASSWORD_FILE" "$VAULT_FILE"',
        'printf \'%s\' "$ANSIBLE_VAULT_PASSWORD" > "$VAULT_PASSWORD_FILE"',
        "unset ANSIBLE_VAULT_PASSWORD",
        'ansible-vault view ansible/inventory/group_vars/all/homepage-vault.yml --vault-password-file "$VAULT_PASSWORD_FILE" > "$VAULT_FILE"',
        'export PROXMOX_TOKEN_ID="$(python3 -c \'import yaml,sys; print(yaml.safe_load(open(sys.argv[1]))["homepage_proxmox_token_id"])\' "$VAULT_FILE")"',
        'export PROXMOX_TOKEN_SECRET="$(python3 -c \'import yaml,sys; print(yaml.safe_load(open(sys.argv[1]))["homepage_proxmox_token_secret"])\' "$VAULT_FILE")"',
        'echo "::add-mask::$PROXMOX_TOKEN_ID"',
        'echo "::add-mask::$PROXMOX_TOKEN_SECRET"',
        "python3 ansible/scripts/generate-proxmox-vms.py",
      ].join("\n"),
    },
    {
      name: "Run Ansible",
      workingDirectory: "ansible",
      env: {
        ANSIBLE_VAULT_PASSWORD: "${{ secrets.ANSIBLE_VAULT_PASSWORD }}",
      },
      run: [
        "set -e",
        "VAULT_PASSWORD_FILE=$(mktemp)",
        "trap 'rm -f \"$VAULT_PASSWORD_FILE\"' EXIT",
        'chmod 600 "$VAULT_PASSWORD_FILE"',
        'printf \'%s\' "$ANSIBLE_VAULT_PASSWORD" > "$VAULT_PASSWORD_FILE"',
        'ansible-playbook -i inventory/hosts.ini playbook/site.yml --vault-password-file "$VAULT_PASSWORD_FILE"',
      ].join("\n"),
    },
  ],
});

/**
 * Terraform Destroy
 */
const destroyWorkflow = project.github?.addWorkflow("terraform-destroy");

destroyWorkflow?.on({
  workflowDispatch: {},
});

destroyWorkflow?.addJob("destroy", {
  name: "Terraform Destroy",
  runsOn: ["self-hosted"],
  environment: "terraform-apply",
  env: terraformEnvironment,

  permissions: {
    contents: github.workflows.JobPermission.READ,
  },

  steps: [
    {
      name: "Checkout",
      uses: "actions/checkout@v4",
    },
    ...configureSshKeySteps,
    ...configureProxmoxKnownHostsSteps,
    {
      name: "Terraform Init",
      run: "terraform init -input=false -no-color",
    },
    {
      name: "Terraform Plan",
      run: [
        "terraform plan",
        "-input=false",
        "-no-color",
        "-out=tfplan",
        ...terraformVariables,
        "| tee plan.txt",
      ].join(" "),
    },
    {
      name: "Add Plan to Summary",
      run: [
        'echo "## Terraform Plan" >> "$GITHUB_STEP_SUMMARY"',
        'echo "" >> "$GITHUB_STEP_SUMMARY"',
        'echo "<details>" >> "$GITHUB_STEP_SUMMARY"',
        'echo "<summary>Show Terraform Plan</summary>" >> "$GITHUB_STEP_SUMMARY"',
        'echo "" >> "$GITHUB_STEP_SUMMARY"',
        "printf '\\x60\\x60\\x60text\\n' >> \"$GITHUB_STEP_SUMMARY\"",
        'cat plan.txt >> "$GITHUB_STEP_SUMMARY"',
        "printf '\\x60\\x60\\x60\\n' >> \"$GITHUB_STEP_SUMMARY\"",
        'echo "" >> "$GITHUB_STEP_SUMMARY"',
        'echo "</details>" >> "$GITHUB_STEP_SUMMARY"',
      ].join("\n"),
    },
    {
      name: "Terraform Destroy",
      run: [
        "terraform destroy",
        "-auto-approve",
        "-input=false",
        "-no-color",
        ...terraformVariables,
      ].join(" "),
    },
  ],
});

/**
 * Generate the Projen project.
 */
project.synth();

const sourceWorkflows = path.join(process.cwd(), ".github", "workflows");

const rootWorkflows = path.join(process.cwd(), "..", ".github", "workflows");

fs.mkdirSync(rootWorkflows, { recursive: true });

const workflowFiles = [
  "terraform.yml",
  "terraform-apply.yml",
  "terraform-destroy.yml",
  "upgrade.yml",
];

for (const file of workflowFiles) {
  const source = path.join(sourceWorkflows, file);
  const destination = path.join(rootWorkflows, file);

  fs.chmodSync(source, 0o644);

  if (fs.existsSync(destination)) {
    fs.chmodSync(destination, 0o644);
  }

  fs.copyFileSync(source, destination);

  console.log(`Copied ${file} → ${destination}`);
}
