import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTVMode, nextTVRect } from '../src/frontend/services/tvNavigation';

const rect = (left: number, top: number, width = 100, height = 100) => ({ left, top, right: left + width, bottom: top + height });

describe('TV spatial navigation', () => {
  it('prefers controls in the same row over a closer diagonal control', () => {
    expect(nextTVRect(rect(100, 100), [rect(210, 250), rect(300, 100), rect(0, 100)], 'ArrowRight')).toBe(1);
  });
  it('finds each direction and excludes controls behind the current one', () => {
    const candidates = [rect(0, 100), rect(210, 100), rect(100, 0), rect(100, 210)];
    expect(nextTVRect(rect(100, 100), candidates, 'ArrowLeft')).toBe(0);
    expect(nextTVRect(rect(100, 100), candidates, 'ArrowRight')).toBe(1);
    expect(nextTVRect(rect(100, 100), candidates, 'ArrowUp')).toBe(2);
    expect(nextTVRect(rect(100, 100), candidates, 'ArrowDown')).toBe(3);
  });
  it('allows a carousel item outside the viewport and returns no target at an edge', () => {
    expect(nextTVRect(rect(1100, 100), [rect(1320, 100)], 'ArrowRight')).toBe(0);
    expect(nextTVRect(rect(1100, 100), [rect(1320, 100)], 'ArrowLeft')).toBe(-1);
    expect(nextTVRect(rect(100, 100), [], 'ArrowDown')).toBe(-1);
  });
});

describe('TV activation', () => {
  afterEach(() => vi.unstubAllGlobals());
  const setup = (userAgent: string, search = '') => {
    const saved = new Map<string, string>();
    const browser = { location: { search }, navigator: { userAgent }, sessionStorage: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) } };
    vi.stubGlobal('window', browser);
    return browser;
  };
  it('enables remote controls on a TV wrapper without changing the phone wrapper', () => {
    setup('Mozilla/5.0 HPmoviesAndroid/1 HPmoviesTV/1');
    expect(isTVMode()).toBe(true);
    setup('Mozilla/5.0 HPmoviesAndroid/1');
    expect(isTVMode()).toBe(false);
  });
  it('persists only an explicit preview choice across routes for this session', () => {
    const browser = setup('Mozilla/5.0', '?tv=1');
    expect(isTVMode()).toBe(true);
    browser.location.search = '';
    expect(isTVMode()).toBe(true);
    browser.location.search = '?tv=0';
    expect(isTVMode()).toBe(false);
    browser.location.search = '';
    expect(isTVMode()).toBe(false);
  });
  it('detects television hardware even if session storage is unavailable', () => {
    const browser = setup('HPmoviesTV/1');
    browser.sessionStorage.getItem = () => { throw new Error('Storage disabled'); };
    expect(isTVMode()).toBe(true);
  });
});
