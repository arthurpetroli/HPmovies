'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const COMMANDS = ['tailscale', 'C:\\Program Files\\Tailscale\\tailscale.exe'];

async function runTailscale(args, execute = promisify(execFile)) {
  for (const command of COMMANDS) {
    try { return JSON.parse((await execute(command, args, { timeout: 4000, windowsHide: true })).stdout || '{}'); }
    catch { /* Não instalado neste caminho ou serviço parado. */ }
  }
  return undefined;
}

/** `true` quando algum valor da configuração do `tailscale serve` aponta para a porta local. */
function servesPort(config, port) {
  if (typeof config === 'string') return new RegExp(`^(?:https?(?:\\+insecure)?://)?(?:127\\.0\\.0\\.1|localhost):${port}/?$`).test(config);
  return !!config && typeof config === 'object' && Object.values(config).some(value => servesPort(value, port));
}

/** Endereço HTTPS deste PC na rede Tailscale, quando ela está instalada e conectada. Somente leitura. */
async function tailscaleAccess(port, { execute } = {}) {
  const status = await runTailscale(['status', '--json'], execute);
  if (status?.BackendState !== 'Running') return undefined;
  const name = String(status.Self?.DNSName || '').replace(/\.$/, '').toLowerCase();
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net$/.test(name)) return undefined;
  return { origin: `https://${name}`, serving: servesPort(await runTailscale(['serve', 'status', '--json'], execute), port) };
}

module.exports = { servesPort, tailscaleAccess };
