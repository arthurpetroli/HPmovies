'use strict';

const { existsSync } = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createProductionRuntime } = require('./start-production.cjs');
const { DISCOVERY_PORT, lanOrigins, startLanDiscovery } = require('./lan-discovery.cjs');
const { tailscaleAccess } = require('./tailscale.cjs');
const { keepSystemAwake } = require('./keep-awake.cjs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
// Mesmo padrão de config/runtime.ts, preservado ao acrescentar o endereço do Tailscale.
const DEFAULT_CORS = 'http://localhost:5173,http://127.0.0.1:5173';

function buildForLan() {
  console.info('[rede] Compilando site e API para celular e TV…');
  return new Promise((resolve, reject) => {
    const env = { ...process.env, VITE_API_BASE_URL: '' };
    const npmEntry = process.env.npm_execpath;
    const child = npmEntry
      ? spawn(process.execPath, [npmEntry, 'run', 'build'], { cwd: PROJECT_ROOT, stdio: 'inherit', env })
      : spawn('npm run build', { cwd: PROJECT_ROOT, stdio: 'inherit', env, shell: true });
    const interrupt = () => child.kill('SIGINT');
    const terminate = () => child.kill('SIGTERM');
    process.once('SIGINT', interrupt);
    process.once('SIGTERM', terminate);
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      process.removeListener('SIGINT', interrupt);
      process.removeListener('SIGTERM', terminate);
      if (code === 0 && !signal) resolve();
      else reject(new Error('LAN_BUILD_FAILED'));
    });
  });
}

function announce(port, tailscale) {
  // As redes domésticas mais comuns primeiro; adaptadores virtuais tendem a ficar no fim.
  const origins = lanOrigins(port).sort((a, b) => Number(b.includes('//192.168.')) - Number(a.includes('//192.168.')));
  console.info('[rede] Celular e TV na mesma rede do PC. O app procura o servidor sozinho.');
  for (const origin of origins) console.info(`[rede] Endereço manual no app: ${origin}`);
  if (!origins.length) console.info(`[rede] Use o IP local deste PC e a porta ${port} no app.`);
  if (existsSync(path.join(PROJECT_ROOT, 'dist', 'apk', 'HPmovies.apk'))) {
    console.info(`[rede] Baixar o app no aparelho: ${origins[0] || `http://IP-DO-PC:${port}`}/download/HPmovies.apk`);
  }
  if (tailscale) {
    console.info(`[rede] Fora de casa (com o Tailscale ligado no aparelho): ${tailscale.origin}`);
    if (!tailscale.serving) console.info(`[rede] Falta publicar na sua rede Tailscale, uma única vez: tailscale serve --bg ${port}`);
  }
}

async function start() {
  process.env.NODE_ENV = 'production';
  process.env.DOTENV_CONFIG_PATH = path.resolve(PROJECT_ROOT, process.env.DOTENV_CONFIG_PATH || '.env');
  require('dotenv').config({ path: process.env.DOTENV_CONFIG_PATH });
  // Only this explicit command opens the site/API to the home network.
  process.env.BACKEND_HOST = process.env.HPMOVIES_LAN_HOST || '0.0.0.0';
  const port = Number(process.env.BACKEND_PORT || process.env.PORT || 4000);
  const tailscale = await tailscaleAccess(port);
  // Atrás do `tailscale serve` o pedido chega em HTTP; a origem HTTPS precisa ser aceita.
  if (tailscale) process.env.CORS_ALLOWED_ORIGINS = `${process.env.CORS_ALLOWED_ORIGINS || DEFAULT_CORS},${tailscale.origin}`;
  if (!process.argv.includes('--no-build')) await buildForLan();
  return createProductionRuntime({
    async startDiscovery(server) {
      const boundPort = Number(new URL(server.origin).port);
      announce(boundPort, tailscale);
      const awake = process.env.HPMOVIES_KEEP_AWAKE === 'false' ? undefined : keepSystemAwake();
      if (awake) console.info('[rede] O Windows não vai suspender enquanto este servidor estiver aberto.');
      let discovery;
      try {
        discovery = await startLanDiscovery({ port: boundPort });
        console.info(`[rede] Busca automática ativa (UDP ${DISCOVERY_PORT}). Ctrl+C encerra.`);
      } catch {
        console.error('[rede] Busca automática indisponível. O site continua acessível pelo endereço manual.');
      }
      return { stop: async () => { await Promise.all([discovery?.stop(), awake?.stop()]); } };
    },
  });
}

if (require.main === module) {
  start().catch(() => {
    console.error('[rede] Não foi possível iniciar. Confira os erros de compilação acima.');
    process.exitCode = 1;
  });
}

module.exports = { buildForLan };
