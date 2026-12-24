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

/**
 * Configure the Proxmox SSH private key.
 */
const configureSshKeySteps = [
  {
    name: "Configure Proxmox SSH Key",
    env: {
      PROXMOX_SSH_PRIVATE_KEY_B64: "${{ secrets.PROXMOX_SSH_PRIVATE_KEY_B64 }}",
    },
    run: [
      "set -euo pipefail",
      'mkdir -p "$HOME/.ssh"',
      'chmod 700 "$HOME/.ssh"',
      'printf "%s" "$PROXMOX_SSH_PRIVATE_KEY_B64" | base64 --decode > "$HOME/.ssh/proxmox_terraform"',
      'chmod 600 "$HOME/.ssh/proxmox_terraform"',
      'ssh-keygen -y -f "$HOME/.ssh/proxmox_terraform" > "$HOME/.ssh/proxmox_terraform.pub"',
      'chmod 644 "$HOME/.ssh/proxmox_terraform.pub"',
      "echo 'SSH keys configured successfully'",
    ].join("\n"),
  },
];

/**
 * Configure SSH trust for Proxmox.
 *
 * Required before Terraform Plan, Apply, and Destroy.
 */
const configureProxmoxKnownHostsSteps = [
  {
    name: "Configure Proxmox SSH known host",
    run: [
      "set -euo pipefail",
      'mkdir -p "$HOME/.ssh"',
      'chmod 700 "$HOME/.ssh"',
      ': > "$HOME/.ssh/known_hosts"',
      'ssh-keyscan -T 10 -H 192.168.0.20 > "$HOME/.ssh/known_hosts"',
      'test -s "$HOME/.ssh/known_hosts"',
      'chmod 600 "$HOME/.ssh/known_hosts"',
      "echo 'Proxmox SSH host key configured'",
    ].join("\n"),
  },
];

/**
 * Configure SSH trust for the management VM.
 *
 * Required after Terraform Apply and before Ansible.
 */
const configureManagementKnownHostsSteps = [
  {
    name: "Configure Management VM SSH known host",
    run: [
      "set -euo pipefail",
      'ssh-keyscan -T 10 -H 192.168.0.150 >> "$HOME/.ssh/known_hosts"',
      "echo 'Management VM SSH host key configured'",
    ].join("\n"),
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

/**
 * Plan job for the Apply workflow.
 */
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

/**
 * Apply job.
 */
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
      name: "Terraform Apply",
      run: "terraform apply -input=false -no-color -auto-approve tfplan",
    },
    ...configureManagementKnownHostsSteps,
    {
      name: "Run Ansible",
      workingDirectory: "ansible",
      run: "ansible-playbook -i inventory/hosts.ini playbook/site.yml",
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
