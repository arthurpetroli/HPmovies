/**
 * `AbortSignal.timeout` (Chrome 103), `AbortSignal.any` (Chrome 116) e `signal.throwIfAborted`
 * (Chrome 100, usado nas legendas) faltam em WebViews de TVs.
 */
export function installAbortSignalFallbacks(signals: typeof AbortSignal = AbortSignal) {
  if (typeof signals.timeout !== 'function') {
    signals.timeout = (milliseconds: number) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), milliseconds);
      return controller.signal;
    };
  }
  if (typeof signals.any !== 'function') {
    signals.any = (parents: AbortSignal[]) => {
      const controller = new AbortController();
      const listeners: Array<() => void> = [];
      const abort = (parent: AbortSignal) => {
        controller.abort(parent.reason);
        for (const remove of listeners.splice(0)) remove();
      };
      for (const parent of parents) {
        if (parent.aborted) { abort(parent); break; }
        const listener = () => abort(parent);
        parent.addEventListener('abort', listener, { once: true });
        listeners.push(() => parent.removeEventListener('abort', listener));
      }
      return controller.signal;
    };
  }
  const prototype = signals.prototype as { throwIfAborted?: (this: AbortSignal) => void } | undefined;
  if (prototype && typeof prototype.throwIfAborted !== 'function') {
    prototype.throwIfAborted = function () {
      if (this.aborted) throw this.reason ?? new DOMException('Aborted', 'AbortError');
    };
  }
}
