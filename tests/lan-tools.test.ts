import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { installAbortSignalFallbacks } from '../src/abortSignalFallbacks';

const require = createRequire(import.meta.url);
const { tailscaleAccess, servesPort } = require('../scripts/tailscale.cjs');
const { keepSystemAwake } = require('../scripts/keep-awake.cjs');

const tailscale = (status: object, serve: object = {}) => vi.fn(async (_command: string, args: string[]) => ({
  stdout: JSON.stringify(args[0] === 'status' ? status : serve),
}));
const running = { BackendState: 'Running', Self: { DNSName: 'meu-pc.tail1234.ts.net.' } };

describe('Tailscale address for watching away from home', () => {
  it('builds the HTTPS origin and notices whether the local port is published', async () => {
    expect(await tailscaleAccess(4000, { execute: tailscale(running) })).toEqual({ origin: 'https://meu-pc.tail1234.ts.net', serving: false });
    const serve = { Web: { 'meu-pc.tail1234.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:4000' } } } } };
    expect(await tailscaleAccess(4000, { execute: tailscale(running, serve) })).toMatchObject({ serving: true });
    expect(servesPort({ Proxy: 'http://127.0.0.1:40001' }, 4000)).toBe(false);
  });

  it('stays silent when Tailscale is missing, stopped or reports an unexpected name', async () => {
    const missing = vi.fn(async () => { throw new Error('ENOENT'); });
    expect(await tailscaleAccess(4000, { execute: missing })).toBeUndefined();
    expect(await tailscaleAccess(4000, { execute: tailscale({ BackendState: 'Stopped' }) })).toBeUndefined();
    expect(await tailscaleAccess(4000, { execute: tailscale({ BackendState: 'Running', Self: { DNSName: 'evil.example.com.' } }) })).toBeUndefined();
  });
});

describe('keeping Windows awake while serving', () => {
  it('starts a helper tied to this process and stops it with the server', async () => {
    const child = { on: vi.fn(), kill: vi.fn() };
    const spawnProcess = vi.fn(() => child);
    const awake = keepSystemAwake({ platform: 'win32', pid: 4321, spawnProcess });
    const [command, args] = spawnProcess.mock.calls[0] as unknown as [string, string[]];
    expect(command).toBe('powershell.exe');
    const script = Buffer.from(args.at(-1)!, 'base64').toString('utf16le');
    expect(script).toContain('SetThreadExecutionState([uint32]2147483649)');
    expect(script).toContain('Wait-Process -Id 4321');
    await awake.stop();
    expect(child.kill).toHaveBeenCalledOnce();
    expect(keepSystemAwake({ platform: 'linux', spawnProcess })).toBeUndefined();
  });
});

describe('AbortSignal fallbacks for old TV WebViews', () => {
  const legacySignals = () => ({}) as unknown as typeof AbortSignal;

  it('adds timeout and any only when missing', async () => {
    const signals = legacySignals();
    installAbortSignalFallbacks(signals);
    const timed = signals.timeout(5);
    await new Promise(resolve => timed.addEventListener('abort', resolve, { once: true }));
    expect(timed.aborted).toBe(true);
    const first = new AbortController(), second = new AbortController();
    const combined = signals.any([first.signal, second.signal]);
    expect(combined.aborted).toBe(false);
    second.abort('cancelado');
    expect(combined.aborted).toBe(true);
    expect(combined.reason).toBe('cancelado');
    expect(signals.any([second.signal, first.signal]).aborted).toBe(true);
    const old = { prototype: {} } as unknown as typeof AbortSignal;
    installAbortSignalFallbacks(old);
    const check = (signal: Partial<AbortSignal>) => () => old.prototype.throwIfAborted.call(signal as AbortSignal);
    expect(check({ aborted: false })).not.toThrow();
    expect(check({ aborted: true })).toThrow(expect.objectContaining({ name: 'AbortError' }));
    expect(check({ aborted: true, reason: new Error('cancelado') })).toThrow('cancelado');
    const native = { timeout: AbortSignal.timeout, any: AbortSignal.any } as unknown as typeof AbortSignal;
    installAbortSignalFallbacks(native);
    expect(native.timeout).toBe(AbortSignal.timeout);
    expect(native.any).toBe(AbortSignal.any);
  });
});
