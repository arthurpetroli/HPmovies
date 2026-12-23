'use strict';

const { spawn } = require('node:child_process');

/**
 * Impede a suspensão do Windows só enquanto este processo existir, sem mudar o plano de energia.
 * A tela pode desligar normalmente. O auxiliar termina junto com o servidor, mesmo após uma falha.
 */
function keepSystemAwake({ platform = process.platform, pid = process.pid, spawnProcess = spawn } = {}) {
  if (platform !== 'win32') return undefined;
  const script = [
    "Add-Type -Namespace HPmovies -Name Power -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint flags);'",
    '[void][HPmovies.Power]::SetThreadExecutionState([uint32]2147483649)', // ES_CONTINUOUS | ES_SYSTEM_REQUIRED
    `Wait-Process -Id ${Number(pid)}`,
  ].join('; ');
  const child = spawnProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { stdio: 'ignore', windowsHide: true });
  child.on('error', () => { /* Sem PowerShell, o servidor continua; o PC só pode suspender sozinho. */ });
  return { stop: async () => { child.kill(); } };
}

module.exports = { keepSystemAwake };
