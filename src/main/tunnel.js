const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

let tunnelProcess = null;
let loginProcess = null;
let state = {
  loginUrl: null,
  tunnelUrl: null,
  tunnelUuid: null,
  domain: null,
  running: false,
  mode: null, // 'quick' or 'named'
  log: [],
  error: null
};

function log(msg) {
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
  state.log.push(`[${ts}] ${msg}`);
  if (state.log.length > 200) state.log.shift();
}

function getBinaryPath() {
  const isDev = !process.resourcesPath || process.resourcesPath.includes('node_modules');
  const base = isDev
    ? path.join(__dirname, '..', '..', 'bin', process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux')
    : path.join(process.resourcesPath, 'bin');
  const name = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
  const binPath = path.join(base, name);
  return fs.existsSync(binPath) ? binPath : null;
}

function getCertPath() {
  return path.join(os.homedir(), '.cloudflared', 'cert.pem');
}

function getConfigDir(userDataPath) {
  const dir = path.join(userDataPath, 'cloudflare');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function isAuthenticated() {
  return fs.existsSync(getCertPath());
}

function getStatus() {
  return {
    binaryFound: !!getBinaryPath(),
    authenticated: isAuthenticated(),
    loginUrl: state.loginUrl,
    tunnelUrl: state.tunnelUrl,
    tunnelUuid: state.tunnelUuid,
    domain: state.domain,
    running: state.running,
    mode: state.mode,
    log: state.log.slice(-30),
    error: state.error
  };
}

function startLogin() {
  return new Promise((resolve) => {
    const bin = getBinaryPath();
    if (!bin) { log('cloudflared binary nicht gefunden'); resolve(null); return; }
    if (loginProcess) { loginProcess.kill(); loginProcess = null; }

    state.loginUrl = null;
    log('Starte cloudflared tunnel login...');

    loginProcess = spawn(bin, ['tunnel', 'login'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const urlRe = /https:\/\/[^\s]+/;

    const handleLine = (line) => {
      const s = line.toString().trim();
      if (!s) return;
      log(`cloudflared: ${s}`);
      const m = s.match(urlRe);
      if (m && !state.loginUrl) {
        state.loginUrl = m[0];
        log(`Login-URL gefunden: ${state.loginUrl}`);
        resolve(state.loginUrl);
      }
    };

    loginProcess.stdout.on('data', handleLine);
    loginProcess.stderr.on('data', handleLine);
    loginProcess.on('close', (code) => {
      log(`cloudflared login beendet (Code: ${code})`);
      loginProcess = null;
      if (!state.loginUrl) resolve(null);
    });

    setTimeout(() => { if (!state.loginUrl) resolve(null); }, 8000);
  });
}

function startQuickTunnel(port) {
  return new Promise((resolve) => {
    const bin = getBinaryPath();
    if (!bin) { log('cloudflared binary nicht gefunden'); resolve(null); return; }
    stopTunnel();

    state.mode = 'quick';
    log(`Starte Quick-Tunnel auf Port ${port}...`);

    tunnelProcess = spawn(bin, ['tunnel', '--url', `http://localhost:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    state.running = true;

    const urlRe = /https:\/\/[a-z0-9\-]+\.trycloudflare\.com/;
    let resolved = false;

    const handleLine = (line) => {
      const s = line.toString().trim();
      if (!s) return;
      log(`tunnel: ${s}`);
      const m = s.match(urlRe);
      if (m && !resolved) {
        resolved = true;
        state.tunnelUrl = m[0];
        state.domain = m[0].replace('https://', '');
        log(`Quick-Tunnel aktiv: ${state.tunnelUrl}`);
        resolve(state.tunnelUrl);
      }
    };

    tunnelProcess.stdout.on('data', handleLine);
    tunnelProcess.stderr.on('data', handleLine);
    tunnelProcess.on('close', (code) => {
      log(`Tunnel-Prozess beendet (Code: ${code})`);
      state.running = false;
      tunnelProcess = null;
      if (!resolved) resolve(null);
    });

    setTimeout(() => { if (!resolved) { log('Tunnel-Timeout, URL nicht erkannt'); resolve(null); } }, 30000);
  });
}

async function startNamedTunnel(port, domain, userDataPath) {
  const bin = getBinaryPath();
  if (!bin) { log('cloudflared binary nicht gefunden'); return null; }
  stopTunnel();

  state.mode = 'named';
  state.domain = domain;
  const tunnelName = 'aether-cloud';
  const configDir = getConfigDir(userDataPath);

  // Delete old tunnel
  log('Lösche alten Tunnel falls vorhanden...');
  try {
    const del = spawn(bin, ['tunnel', 'delete', '-f', tunnelName], { stdio: ['ignore', 'pipe', 'pipe'] });
    await new Promise(r => del.on('close', r));
  } catch (e) {}

  // Create new tunnel
  log(`Erstelle Tunnel "${tunnelName}"...`);
  const create = spawn(bin, ['tunnel', 'create', tunnelName], { stdio: ['ignore', 'pipe', 'pipe'] });
  let createOutput = '';
  create.stdout.on('data', d => createOutput += d.toString());
  create.stderr.on('data', d => createOutput += d.toString());
  await new Promise(r => create.on('close', r));

  const uuidMatch = createOutput.match(/with id ([a-f0-9-]+)/);
  if (!uuidMatch) { log(`Tunnel-Erstellung fehlgeschlagen: ${createOutput}`); return null; }

  state.tunnelUuid = uuidMatch[1];
  log(`Tunnel-UUID: ${state.tunnelUuid}`);

  // Write config
  const credFile = path.join(os.homedir(), '.cloudflared', `${state.tunnelUuid}.json`);
  const configPath = path.join(configDir, 'config.yml');
  const configContent = `tunnel: ${state.tunnelUuid}\ncredentials-file: ${credFile}\ningress:\n  - hostname: ${domain}\n    service: http://localhost:${port}\n  - service: http_status:404\n`;
  fs.writeFileSync(configPath, configContent);
  log(`Config geschrieben: ${configPath}`);

  // Route DNS
  log(`DNS-Route für ${domain}...`);
  const dns = spawn(bin, ['tunnel', 'route', 'dns', tunnelName, domain], { stdio: ['ignore', 'pipe', 'pipe'] });
  dns.stderr.on('data', d => log(`DNS: ${d.toString().trim()}`));
  await new Promise(r => dns.on('close', r));

  // Run tunnel
  log('Starte Tunnel...');
  tunnelProcess = spawn(bin, ['tunnel', '--config', configPath, 'run'], { stdio: ['ignore', 'pipe', 'pipe'] });
  state.running = true;
  state.tunnelUrl = `https://${domain}`;

  tunnelProcess.stdout.on('data', d => log(`tunnel: ${d.toString().trim()}`));
  tunnelProcess.stderr.on('data', d => log(`tunnel: ${d.toString().trim()}`));
  tunnelProcess.on('close', (code) => {
    log(`Tunnel beendet (Code: ${code})`);
    state.running = false;
    tunnelProcess = null;
  });

  log(`Tunnel aktiv: https://${domain}`);
  return state.tunnelUrl;
}

function stopTunnel() {
  if (tunnelProcess) {
    tunnelProcess.kill('SIGTERM');
    tunnelProcess = null;
    state.running = false;
    state.tunnelUrl = null;
    log('Tunnel gestoppt.');
  }
}

function cleanup() {
  stopTunnel();
  if (loginProcess) { loginProcess.kill(); loginProcess = null; }
}

module.exports = {
  getStatus, startLogin, startQuickTunnel, startNamedTunnel, stopTunnel, cleanup, isAuthenticated, getBinaryPath
};
