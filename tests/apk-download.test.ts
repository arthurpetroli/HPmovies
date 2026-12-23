import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProductionApp } from '../src/aniwatch-apis/src/production.js';

const directories: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'hpmovies-apk-'));
  directories.push(directory);
  const frontendRoot = join(directory, 'web');
  await mkdir(join(frontendRoot, 'assets'), { recursive: true });
  await writeFile(join(frontendRoot, 'index.html'), '<!doctype html><title>HPmovies</title>');
  return { directory, frontendRoot };
}

describe('APK download from the PC', () => {
  it('offers only the generated APK, separately from the rest of dist', async () => {
    const { directory, frontendRoot } = await fixture();
    const app = createProductionApp({ frontendRoot });
    expect((await app.request('/download/HPmovies.apk')).status).toBe(404);
    await mkdir(join(directory, 'apk'));
    await writeFile(join(directory, 'apk', 'HPmovies.apk'), 'APK fixture');
    await writeFile(join(directory, 'apk', 'HPmovies.apk.sha256'), 'private');
    const result = await app.request('/download/HPmovies.apk');
    expect(await result.text()).toBe('APK fixture');
    expect(result.headers.get('content-type')).toBe('application/vnd.android.package-archive');
    expect(result.headers.get('content-disposition')).toContain('HPmovies.apk');
    expect(result.headers.get('cache-control')).toBe('no-store');
    const head = await app.request('/download/HPmovies.apk', { method: 'HEAD' });
    expect(head.headers.get('content-length')).toBe('11');
    expect(await head.text()).toBe('');
    for (const path of ['/download/other.apk', '/download/HPmovies.apk.sha256', '/apk/HPmovies.apk']) {
      expect((await app.request(path)).status).toBe(404);
    }
  });

  it('refuses an APK path that is a link to another file', async ({ skip }) => {
    const { directory, frontendRoot } = await fixture();
    await mkdir(join(directory, 'apk'));
    await writeFile(join(directory, 'secret.txt'), 'private');
    try { await symlink(join(directory, 'secret.txt'), join(directory, 'apk', 'HPmovies.apk')); }
    catch { skip('Este Windows não permite criar links simbólicos.'); }
    expect((await createProductionApp({ frontendRoot }).request('/download/HPmovies.apk')).status).toBe(404);
  });

  it('reports each app WebView once, without logging ordinary browsers', async () => {
    const { frontendRoot } = await fixture();
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    const app = createProductionApp({ frontendRoot });
    const open = (userAgent: string) => app.request('/', { headers: { Accept: 'text/html', 'User-Agent': userAgent } });
    await open('Mozilla/5.0 (Linux; Android 10) Chrome/120.0.0.0');
    await open('Mozilla/5.0 (Linux; Android 7.1.2; wv) Chrome/92.0.4515.159 HPmoviesAndroid/1 HPmoviesTV/1');
    await open('Mozilla/5.0 (Linux; Android 7.1.2; wv) Chrome/92.0.4515.159 HPmoviesAndroid/1 HPmoviesTV/1');
    await open('Mozilla/5.0 (Linux; Android 14; wv) Chrome/131.0.0.0 HPmoviesAndroid/1');
    expect(log.mock.calls.map(([line]) => line)).toEqual([
      '[rede] App aberto no aparelho (TV), WebView Chrome 92.',
      '[rede] App aberto no aparelho (celular), WebView Chrome 131.',
    ]);
  });
});
