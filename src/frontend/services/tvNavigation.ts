export type TVDirection = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
export interface TVRect { left: number; right: number; top: number; bottom: number }

/** The native wrapper identifies television hardware; the query is an explicit QA override. */
export function isTVMode(): boolean {
  if (typeof window === 'undefined') return false;
  const override = new URLSearchParams(window.location.search).get('tv');
  if (override === '1' || override === '0') {
    try { window.sessionStorage.setItem('hpmovies:tv', override); } catch { /* Storage can be disabled. */ }
    return override === '1';
  }
  try {
    const saved = window.sessionStorage.getItem('hpmovies:tv');
    if (saved !== null) return saved === '1';
  } catch { /* The wrapper user agent still works without storage. */ }
  return /HPmoviesTV\/1\b/.test(window.navigator.userAgent);
}

/** The Android wrapper (phone or TV) adds this token to the user agent. */
export function isAndroidApp(): boolean {
  return typeof navigator !== 'undefined' && /\bHPmoviesAndroid\/1\b/.test(navigator.userAgent);
}

/** Old Fire OS WebViews do not recognize the :focus-visible selector. */
export function hasVisibleFocus(element: HTMLElement): boolean {
  if (isTVMode()) return document.activeElement === element || element.contains(document.activeElement);
  try { return element.matches(':focus-visible') || element.querySelector(':focus-visible') !== null; }
  catch { return document.activeElement === element || element.contains(document.activeElement); }
}

/** Prefer the nearest control in the same visual row/column before crossing groups. */
export function nextTVRect(current: TVRect, candidates: TVRect[], direction: TVDirection): number {
  const horizontal = direction === 'ArrowLeft' || direction === 'ArrowRight';
  const forward = direction === 'ArrowRight' || direction === 'ArrowDown';
  const center = (rect: TVRect) => horizontal ? (rect.left + rect.right) / 2 : (rect.top + rect.bottom) / 2;
  const crossCenter = (rect: TVRect) => horizontal ? (rect.top + rect.bottom) / 2 : (rect.left + rect.right) / 2;
  let selected = -1;
  let best = Infinity;
  candidates.forEach((candidate, index) => {
    const distance = (center(candidate) - center(current)) * (forward ? 1 : -1);
    if (distance < 1) return;
    const overlap = horizontal
      ? Math.min(current.bottom, candidate.bottom) - Math.max(current.top, candidate.top)
      : Math.min(current.right, candidate.right) - Math.max(current.left, candidate.left);
    const cross = Math.abs(crossCenter(candidate) - crossCenter(current));
    // O vão entre as bordas decide a linha/coluna; o centro só desempata. Assim uma barra larga
    // leva à linha logo abaixo, e não a um controle mais distante que está centralizado.
    const score = distance + Math.max(0, -overlap) * 2 + cross * 0.1 + (overlap <= 0 ? 1000 : 0);
    if (score < best) { best = score; selected = index; }
  });
  return selected;
}

const controls = 'a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]';

export function isTVControl(element: HTMLElement): boolean {
  if (element.tabIndex < 0 || element.matches(':disabled,[aria-disabled="true"]') || element.closest('[inert],[aria-hidden="true"],[hidden]')) return false;
  if (!element.getClientRects().length) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
    const style = window.getComputedStyle(ancestor);
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return false;
  }
  return true;
}

export function tvControls(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(controls)).filter(isTVControl);
}

/** Itens rolados para fora de um carrossel só são alcançáveis de dentro dele. */
export function isTVReachable(active: HTMLElement, candidate: HTMLElement): boolean {
  const rect = candidate.getBoundingClientRect();
  if (rect.right > 0 && rect.left < window.innerWidth) return true;
  for (let ancestor = candidate.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor.scrollWidth > ancestor.clientWidth && /auto|scroll/.test(window.getComputedStyle(ancestor).overflowX)) return ancestor.contains(active);
  }
  return false;
}

export function tvFocusScope(): HTMLElement | null {
  const fullscreen = document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : null;
  const scopes = Array.from(document.querySelectorAll<HTMLElement>('dialog[open],[role="dialog"][aria-modal="true"],[data-tv-focus-scope]'));
  return scopes.reverse().find(element => (!fullscreen || fullscreen.contains(element)) && element.getClientRects().length && window.getComputedStyle(element).visibility !== 'hidden') || fullscreen;
}

export function focusTVControl(element: HTMLElement) {
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
  if (element.closest('main') && !element.closest('dialog,[role="dialog"]') && !document.fullscreenElement) {
    const header = document.querySelector<HTMLElement>('.search-header');
    const inset = (header?.getBoundingClientRect().bottom || 0) + 12;
    const top = element.getBoundingClientRect().top;
    if (top < inset) window.scrollBy(0, top - inset);
  }
}
