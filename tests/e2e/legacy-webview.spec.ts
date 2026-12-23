import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// This executes Vite's compiled SystemJS/legacy branch in a modern Chromium.
// Removed APIs, catalog fixtures and synthetic media metadata simulate contracts;
// they do not establish compatibility, decoding or content identity on Fire TV.
const cover = 'https://qa.hpmovies.invalid/legacy-cover.svg';
const episodeId = 'legacy-fixture';
const animes = Array.from({ length: 8 }, (_, index) => ({
  id: String(index + 1), title: `Anime legado QA ${index + 1}`, poster: cover, banner: cover,
  genres: ['Action'], year: 2026, score: 88, format: 'TV', episodeCount: 12,
  description: 'Dados sintéticos exclusivos do teste do bundle legado.', characters: [],
}));
const playback = {
  episode: { id: episodeId, title: 'Episódio legado de teste QA', number: 1 },
  sources: [{ url: 'https://qa.hpmovies.invalid/legacy-fixture.mp4', type: 'mp4' }],
  subtitles: [], audioLanguages: [], isDemo: true,
};

test.use({
  userAgent: 'Mozilla/5.0 Chrome/60.0.3112.0 HPmoviesAndroid/1 HPmoviesTV/1',
  viewport: { width: 1280, height: 720 }, isMobile: false, hasTouch: false,
});

async function fixtures(page: Page) {
  await page.route('https://qa.hpmovies.invalid/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#194b40"/></svg>',
  }));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown;
    if (path === '/api/catalog/home') data = { trending: animes, popular: animes, airing: animes, topRated: animes, upcoming: animes };
    else if (path === '/api/catalog/genres') data = ['Action', 'Fantasy'];
    else if (path === '/api/catalog/search') data = { items: animes, page: 1, hasNextPage: false, total: animes.length };
    else if (/^\/api\/catalog\/anime\/\d+$/.test(path)) data = animes.find(anime => path.endsWith(`/${anime.id}`));
    else if (/^\/api\/streaming\/anime\/\d+\/episodes$/.test(path)) {
      data = { available: true, episodes: [{ id: episodeId, title: playback.episode.title, number: 1 }] };
    } else if (/^\/api\/content\/anime\/\d+\/episodes\/1$/.test(path)
      || path === `/api/streaming/episodes/${episodeId}`) data = playback;
    else return route.fulfill({ status: 404, json: { message: 'Endpoint fora da fixture de bundle legado.' } });
    return route.fulfill({ json: { data } });
  });
}

async function legacyDocument(page: Page) {
  await page.route('**/*', async route => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const response = await route.fetch();
    const html = await response.text();
    if (!html.includes('vite-legacy-entry') || !html.includes('vite-legacy-polyfill')) {
      throw new Error('Esta suíte exige o frontend compilado com os scripts legados do Vite.');
    }
    // Force the genuine production fallback. Do not substitute an app bundle or
    // import polyfills from the test: the compiled artifacts must provide them.
    const body = html
      .replace(/<script\b[^>]*\btype=(["'])module\1[^>]*>[\s\S]*?<\/script\s*>/gi, '')
      .replace(/\snomodule(?=\s|>)/gi, '');
    await route.fulfill({ response, body });
  });
  await page.addInitScript(() => {
    Reflect.deleteProperty(Array.prototype, 'flatMap');
    Reflect.deleteProperty(String.prototype, 'replaceAll');
    Reflect.deleteProperty(Object, 'hasOwn');
    Reflect.deleteProperty(window, 'ResizeObserver');
    Reflect.deleteProperty(window, 'AbortController');
    Reflect.deleteProperty(window, 'AbortSignal');
    Object.defineProperty(window, '__hpmoviesLegacyBefore', {
      configurable: true,
      value: {
        flatMap: typeof Array.prototype.flatMap, replaceAll: typeof String.prototype.replaceAll,
        hasOwn: typeof Object.hasOwn, resizeObserver: typeof ResizeObserver,
        abortController: typeof AbortController, abortSignal: typeof AbortSignal,
      },
    });
    // Disconnect the synthetic MP4 from real loading/decoding. The test supplies
    // deterministic metadata only after the actual lazy player renders.
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      configurable: true,
      get() { return this.getAttribute('data-fixture-src') || ''; },
      set(value: string) { this.setAttribute('data-fixture-src', value); },
    });
    HTMLMediaElement.prototype.load = function () {};
    HTMLMediaElement.prototype.pause = function () { this.dispatchEvent(new Event('pause')); };
  });
}

test('compiled legacy bundle restores APIs and supports catalog, lazy player and D-pad focus', async ({ page }) => {
  const errors: string[] = [];
  const scripts: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname);
  });
  await fixtures(page);
  await legacyDocument(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(animes[0].title);
  await expect(page.locator('html')).toHaveClass(/tv-mode/);
  expect(await page.evaluate(() => (window as Window & { __hpmoviesLegacyBefore: Record<string, string> }).__hpmoviesLegacyBefore)).toEqual({
    flatMap: 'undefined', replaceAll: 'undefined', hasOwn: 'undefined',
    resizeObserver: 'undefined', abortController: 'undefined', abortSignal: 'undefined',
  });
  expect(await page.evaluate(() => ({
    flatMap: [1, 2].flatMap(value => [value, value]).join(','),
    replaceAll: 'tv_tv'.replaceAll('_', ' '),
    hasOwn: Object.hasOwn({ tv: true }, 'tv'),
    resizeObserver: typeof ResizeObserver,
    abortController: typeof AbortController,
    abortSignal: typeof AbortSignal,
    system: typeof (window as Window & { System?: unknown }).System,
    modern: (window as Window & { __vite_is_modern_browser?: boolean }).__vite_is_modern_browser === true,
  }))).toEqual({
    flatMap: '1,1,2,2', replaceAll: 'tv tv', hasOwn: true,
    resizeObserver: 'function', abortController: 'function', abortSignal: 'function', system: 'object', modern: false,
  });

  const explore = page.getByRole('link', { name: 'Explorar animes', exact: true });
  await explore.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/explore$/);
  await expect(page.locator('.catalog-grid .anime-card')).toHaveCount(animes.length);
  const year = page.getByRole('combobox', { name: 'Ano', exact: true });
  await year.focus();
  await page.keyboard.press('ArrowDown');
  await expect(year).not.toBeFocused();
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('main')))).toBe(true);

  // A second document navigation checks the legacy entry for a deep route too.
  await page.goto('/anime/1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(animes[0].title);
  const watch = page.getByRole('link', { name: 'Assistir agora', exact: true });
  await watch.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/watch/${episodeId}(?:\\?|$)`));
  const player = page.getByRole('region', { name: 'Player de vídeo' });
  await expect(player).toBeVisible();
  await page.locator('video').evaluate(video => {
    let position = 20;
    Object.defineProperty(video, 'duration', { configurable: true, value: 120 });
    Object.defineProperty(video, 'currentTime', {
      configurable: true,
      get() { return position; },
      set(value: number) { position = value; video.dispatchEvent(new Event('timeupdate')); },
    });
    video.dispatchEvent(new Event('loadedmetadata'));
    video.dispatchEvent(new Event('timeupdate'));
  });
  await player.focus();
  await page.keyboard.press('ArrowRight');
  await expect(player).not.toBeFocused();
  expect(await page.locator('video').evaluate(video => video.currentTime)).toBe(20);
  await page.evaluate(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'MediaFastForward', bubbles: true, cancelable: true,
  })));
  expect(await page.locator('video').evaluate(video => video.currentTime)).toBe(30);

  expect(scripts.some(path => /\/polyfills-legacy-[^/]+\.js$/.test(path))).toBe(true);
  expect(scripts.some(path => /\/index-legacy-[^/]+\.js$/.test(path))).toBe(true);
  expect(scripts.some(path => /\/WatchPage-legacy-[^/]+\.js$/.test(path))).toBe(true);
  expect(scripts.filter(path => path.startsWith('/assets/') && !path.includes('-legacy-'))).toEqual([]);
  expect(errors).toEqual([]);
});
