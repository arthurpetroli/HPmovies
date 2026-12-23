import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// These fixtures validate remote-control behavior, not anime availability or decoding.
const cover = 'https://qa.hpmovies.invalid/tv-cover.svg';
const animes = Array.from({ length: 9 }, (_, index) => ({ id: String(index + 1), title: `Anime QA ${index + 1}`, poster: cover, banner: cover, genres: ['Action'], year: 2026, score: 88, format: 'TV', episodeCount: 12, description: 'Sinopse sintética exclusiva da suíte de controle remoto.', characters: [] }));

test.use({ userAgent: 'Mozilla/5.0 Chrome/120.0.0.0 HPmoviesAndroid/1 HPmoviesTV/1', viewport: { width: 1280, height: 720 }, isMobile: false, hasTouch: false });

async function fixtures(page: Page) {
  await page.route('https://qa.hpmovies.invalid/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#194b40"/></svg>' }));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown;
    if (path === '/api/catalog/home') data = { trending: animes, popular: animes, airing: animes, topRated: animes, upcoming: animes };
    else if (path === '/api/catalog/genres') data = ['Action', 'Fantasy'];
    else if (path === '/api/catalog/search') data = { items: animes, page: 1, hasNextPage: false, total: animes.length };
    else if (/^\/api\/catalog\/anime\/\d+$/.test(path)) data = animes.find(anime => path.endsWith(`/${anime.id}`));
    else if (/^\/api\/streaming\/anime\/\d+\/episodes$/.test(path)) data = { available: true, episodes: [{ id: 'tv-fixture', title: 'Episódio de teste QA', number: 1 }] };
    else if (path === '/api/streaming/episodes/tv-fixture') data = { episode: { id: 'tv-fixture', title: 'Episódio de teste QA' }, sources: [{ url: cover.replace('tv-cover.svg', 'fixture.mp4'), type: 'mp4' }], subtitles: [], audioLanguages: [], isDemo: true };
    else return route.fulfill({ status: 404, json: { message: 'Endpoint não incluído nesta fixture.' } });
    return route.fulfill({ json: { data } });
  });
}

test('TV activates focus, selects with Enter, contains dialogs and restores route focus', async ({ page }) => {
  await fixtures(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/tv-mode/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Anime QA 1');
  // O controle começa na ação principal do destaque.
  await expect(page.locator('.discover-hero__primary')).toBeFocused();
  const carousel = page.locator('.anime-carousel').first();
  const carouselItems = carousel.locator('.anime-card-open');
  await carouselItems.first().focus();
  for (let index = 1; index < animes.length; index++) await page.keyboard.press('ArrowRight');
  await expect(carouselItems.last()).toBeFocused();
  expect(await carousel.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  expect(await carouselItems.last().evaluate(element => { const rect = element.getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth + 1; })).toBe(true);
  // No menu, ◀ não pula para itens rolados para fora do carrossel.
  const rail = page.getByRole('link', { name: 'Explorar animes', exact: true });
  await rail.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(rail).toBeFocused();
  const explore = page.getByRole('link', { name: 'Explorar animes', exact: true });
  await explore.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/explore$/);
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('main')))).toBe(true);

  const year = page.getByRole('combobox', { name: 'Ano', exact: true });
  await year.focus();
  await page.keyboard.press('ArrowDown');
  await expect(year).not.toBeFocused();
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('main')))).toBe(true);

  const settings = page.getByRole('button', { name: 'Configurações', exact: true });
  await settings.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft']) {
    await page.keyboard.press(key);
    await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('dialog')))).toBe(true);
  }
  const escaped = await page.evaluate(() => !document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  expect(escaped).toBe(true); // Native Back must be consumed when it closes the dialog.
  await expect(dialog).toHaveCount(0);
  await expect(settings).toBeFocused();
  await expect(page.getByRole('link', { name: 'Conexão com o PC' })).toHaveAttribute('href', 'hpmovies://server');

  const library = page.getByRole('link', { name: 'Minha lista', exact: true }).first();
  await library.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/library$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/explore$/);
  await expect(library).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('TV arrows navigate the player while media seek and range keys retain their actions', async ({ page }) => {
  await fixtures(page);
  await page.addInitScript(() => {
    // Keep native loading disconnected from this synthetic transport fixture.
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      configurable: true,
      get() { return this.getAttribute('data-fixture-src') || ''; },
      set(value: string) { this.setAttribute('data-fixture-src', value); },
    });
    HTMLMediaElement.prototype.load = function () {};
    HTMLMediaElement.prototype.pause = function () { this.dispatchEvent(new Event('pause')); };
  });
  await page.goto('/watch/tv-fixture');
  const player = page.getByRole('region', { name: 'Player de vídeo' });
  await expect(player).toBeVisible();
  // Synthetic metadata keeps this a deterministic interaction test, without external media.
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
  expect(await page.locator('video').evaluate(video => video.currentTime)).toBe(20);
  await page.evaluate(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaFastForward', bubbles: true, cancelable: true })));
  expect(await page.locator('video').evaluate(video => video.currentTime)).toBe(30);
  const position = page.getByRole('slider', { name: 'Posição do vídeo', exact: true });
  await position.focus();
  const initialValue = Number(await position.inputValue());
  await page.keyboard.press('ArrowRight');
  expect(Number(await position.inputValue())).toBeGreaterThan(initialValue);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: /^(Pausar|Reproduzir)$/ })).toBeFocused();
  await page.getByRole('button', { name: 'Abrir configurações', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('combobox', { name: 'Qualidade do vídeo' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('[data-tv-focus-scope]')))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox', { name: 'Qualidade do vídeo' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abrir configurações', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Tela cheia', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  for (const key of ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft']) {
    await page.keyboard.press(key);
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement?.contains(document.activeElement)))).toBe(true);
  }
  await page.evaluate(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
});
