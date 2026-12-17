const DEFAULT_REPO = {
  owner: 'emenace',
  name: 'home-panel',
  branch: 'main'
};

function quotePosix(value) {
  return `'${String(value ?? '').replace(/'/g, "'\\''")}'`;
}

function quotePowerShell(value) {
  return `'${String(value ?? '').replace(/'/g, "''")}'`;
}

export function buildClientInstallCommand({
  os = 'linux',
  dashboardUrl,
  serverId,
  agentToken,
  repo = DEFAULT_REPO
}) {
  const owner = (repo?.owner || DEFAULT_REPO.owner).trim();
  const name = (repo?.name || DEFAULT_REPO.name).trim();
  const branch = (repo?.branch || DEFAULT_REPO.branch).trim();
  const cleanUrl = String(dashboardUrl || '').replace(/\/+$/, '');
  const archiveRoot = `${name}-${branch.replace(/\//g, '-')}`;

  if (os === 'windows') {
    const zipUrl = `https://codeload.github.com/${owner}/${name}/zip/refs/heads/${branch}`;
    const envLines = [
      `DASHBOARD_URL=${cleanUrl}`,
      `SERVER_ID=${serverId}`,
      `AGENT_TOKEN=${agentToken}`
    ]
      .map(quotePowerShell)
      .join(',');

    return (
      `$ErrorActionPreference='Stop';` +
      `[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12;` +
      `$d=Join-Path $env:USERPROFILE 'home-panel-client';` +
      `$z=Join-Path $env:TEMP 'hp-client.zip';` +
      `$x=Join-Path $env:TEMP 'hp-extract';` +
      `Remove-Item $z,$x -Recurse -Force -ErrorAction SilentlyContinue;` +
      `Invoke-WebRequest -UseBasicParsing -Uri ${quotePowerShell(zipUrl)} -OutFile $z;` +
      `Expand-Archive -Path $z -DestinationPath $x -Force;` +
      `New-Item -ItemType Directory -Force -Path $d|Out-Null;` +
      `Copy-Item -Path (Join-Path $x ${quotePowerShell(`${archiveRoot}\\client\\*`)}) -Destination $d -Recurse -Force;` +
      `Remove-Item $z,$x -Recurse -Force;` +
      `Set-Content -Path (Join-Path $d '.env') -Value @(${envLines}) -Encoding Ascii;` +
      `Start-Process -FilePath node -ArgumentList 'src\\index.js' -WorkingDirectory $d -RedirectStandardOutput (Join-Path $d 'client.log') -RedirectStandardError (Join-Path $d 'client.err.log') -WindowStyle Hidden`
    );
  }

  const tarUrl = `https://codeload.github.com/${owner}/${name}/tar.gz/refs/heads/${branch}`;
  const clientEntry = `${archiveRoot}/client`;

  return (
    `mkdir -p "$HOME/home-panel-client" && ` +
    `curl -fsSL ${quotePosix(tarUrl)} | tar -xz --strip-components=2 -C "$HOME/home-panel-client" ${quotePosix(clientEntry)} && ` +
    `printf '%s\\n' ${quotePosix(`DASHBOARD_URL=${cleanUrl}`)} ${quotePosix(`SERVER_ID=${serverId}`)} ${quotePosix(`AGENT_TOKEN=${agentToken}`)} > "$HOME/home-panel-client/.env" && ` +
    `cd "$HOME/home-panel-client" && ` +
    `if command -v pm2 >/dev/null 2>&1; then pm2 delete home-panel-client >/dev/null 2>&1 || true; pm2 start services/ecosystem.config.cjs; else nohup node src/index.js > client.log 2>&1 & fi`
  );
}
