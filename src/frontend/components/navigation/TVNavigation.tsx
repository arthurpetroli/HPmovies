import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { focusTVControl, isTVControl, isTVMode, isTVReachable, nextTVRect, tvControls, tvFocusScope } from '../../services/tvNavigation';
import type { TVDirection } from '../../services/tvNavigation';
import './tvNavigation.css';

interface FocusMemory { href: string | null; label: string | null; text: string }

/** Spatial focus is enabled only by the TV wrapper or an explicit ?tv=1 preview. */
export function TVNavigation() {
  const location = useLocation();
  const memories = useRef(new Map<string, FocusMemory>());
  const enabled = isTVMode();
  useEffect(() => {
    document.documentElement.classList.toggle('tv-mode', enabled);
    if (!enabled) return;
    const key = location.pathname + location.search;
    const routeMemories = memories.current;
    const restoredMemory = routeMemories.get(key);
    let frame = 0;
    let awaitingMain = true;
    let autofocusPending = !restoredMemory;
    let scope: HTMLElement | null = null;
    let beforeScope: HTMLElement | null = null;
    let lastPageFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const remember = (element: HTMLElement) => {
      if (tvFocusScope()) return;
      lastPageFocus = element;
      routeMemories.set(key, { href: element.getAttribute('href'), label: element.getAttribute('aria-label'), text: element.textContent || '' });
      if (routeMemories.size > 40) routeMemories.delete(routeMemories.keys().next().value!);
    };
    const ensureFocus = () => {
      frame = 0;
      const nextScope = tvFocusScope();
      let active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (nextScope !== scope) {
        if (nextScope) beforeScope = lastPageFocus;
        else if (beforeScope?.isConnected && isTVControl(beforeScope)) { focusTVControl(beforeScope); active = beforeScope; }
        scope = nextScope;
      }
      const candidates = tvControls(scope || document);
      if (!candidates.length) return;
      // Elemento preferido da tela (o player), que costuma aparecer depois do carregamento.
      const preferred = candidates.find(element => element.hasAttribute('data-tv-autofocus'));
      if (scope) {
        if (!active || !scope.contains(active) || !isTVControl(active)) focusTVControl(preferred || candidates[0]);
        return;
      }
      if (autofocusPending && preferred) {
        autofocusPending = false;
        awaitingMain = false;
        focusTVControl(preferred);
        return;
      }
      if (awaitingMain) {
        const memory = restoredMemory;
        const saved = memory && candidates.find(element => element.getAttribute('href') === memory.href && element.getAttribute('aria-label') === memory.label && (element.textContent || '') === memory.text);
        const main = candidates.filter(element => element.closest('main'));
        const firstVisible = main.find(element => { const rect = element.getBoundingClientRect(); return rect.top >= 50 && rect.top < innerHeight && rect.left >= 0 && rect.left < innerWidth; });
        if (saved || main.length) {
          awaitingMain = false;
          focusTVControl(saved || firstVisible || main[0]);
          return;
        }
      }
      // Foco perdido (diálogo fechado, botão trocado por outro): volta ao último item da página e,
      // sem ele, à ação principal. Nunca para o início do menu.
      if (!active || !isTVControl(active)) {
        const last = lastPageFocus?.isConnected && isTVControl(lastPageFocus) ? lastPageFocus : undefined;
        focusTVControl(last || preferred || candidates.find(element => element.closest('main')) || candidates[0]);
      }
    };
    const scheduleFocus = () => { if (!frame) frame = window.requestAnimationFrame(ensureFocus); };
    const focusIn = (event: FocusEvent) => { if (event.target instanceof HTMLElement) remember(event.target); };
    const keyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const currentScope = tvFocusScope();
      if (event.key === 'Escape' && currentScope) {
        const close = currentScope.querySelector<HTMLButtonElement>('[data-tv-close],[data-drawer-close],[aria-label^="Fechar"]');
        if (close) { event.preventDefault(); close.click(); }
        return;
      }
      if (event.key === 'Enter' && active && !active.matches('input:not([type="checkbox"]):not([type="radio"]),select,textarea,[contenteditable="true"]')) {
        event.preventDefault();
        active.click();
        return;
      }
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      awaitingMain = false;
      autofocusPending = false;
      const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      // Left/right retain caret, range and native select behavior. Up/down leave the field.
      if (horizontal && active?.matches('input,textarea,select,[contenteditable="true"]')) return;
      event.preventDefault();
      // Não existe nada à esquerda do menu lateral.
      if (event.key === 'ArrowLeft' && !currentScope && active?.closest('.navigation-rail')) return;
      const controls = tvControls(currentScope || document).filter(element => element !== active);
      if (!active || !isTVControl(active)) { if (controls[0]) focusTVControl(controls[0]); return; }
      // ◀/▶ não saltam para quem envolve o item atual (o player em volta dos próprios botões).
      const candidates = controls.filter(element => isTVReachable(active, element) && !(horizontal && element.contains(active)));
      const next = nextTVRect(active.getBoundingClientRect(), candidates.map(element => element.getBoundingClientRect()), event.key as TVDirection);
      if (next >= 0) focusTVControl(candidates[next]);
    };
    document.addEventListener('focusin', focusIn);
    document.addEventListener('fullscreenchange', scheduleFocus);
    // Telas que entram com animação começam transparentes, portanto ainda não focáveis.
    document.addEventListener('animationend', scheduleFocus);
    window.addEventListener('keydown', keyDown);
    const observer = new MutationObserver(scheduleFocus);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-hidden', 'inert', 'disabled', 'aria-modal'] });
    scheduleFocus();
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('fullscreenchange', scheduleFocus);
      document.removeEventListener('animationend', scheduleFocus);
      window.removeEventListener('keydown', keyDown);
    };
  }, [enabled, location.pathname, location.search]);
  return null;
}
