import { useEffect, useRef } from 'react';

/** Escape (inclusive o "Voltar" do app de celular e TV) fecha um painel aberto antes de navegar. */
export function useEscapeToClose(open: boolean, close: () => void) {
  const latestClose = useRef(close);
  useEffect(() => { latestClose.current = close; });
  useEffect(() => {
    if (!open) return;
    const handle = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      latestClose.current();
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [open]);
}
