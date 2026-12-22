import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { StreamSubtitle } from '../../../shared/providers';
import { automaticSubtitleService } from '../../services/automaticSubtitles';

export function AutomaticSubtitles({ tracks, selectedTrackId, onReady }: { tracks: StreamSubtitle[]; selectedTrackId?: string; onReady: (track: StreamSubtitle) => void }) {
  // English uses the fast local model, so it is the suggested origin.
  const candidates = tracks.filter(track => track.translationToken)
    .sort((left, right) => Number(!/^en\b/i.test(left.language)) - Number(!/^en\b/i.test(right.language)));
  const [selection, setSelection] = useState<{ context?: string; id: string }>({ id: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const controllerRef = useRef<AbortController | null>(null);
  const readyRef = useRef(onReady);
  useEffect(() => { readyRef.current = onReady; }, [onReady]);
  useEffect(() => () => controllerRef.current?.abort(), []);
  const selectedTrack = tracks.find(track => track.id === selectedTrackId);
  if (!candidates.length || selectedTrack?.translationMessage && !selectedTrack.translationToken) return selectedTrack?.translationMessage
    ? <div className="mt-5 border-t border-white/10 pt-5"><h3 className="text-sm font-semibold text-white">Tradução de legendas com IA</h3><p role="status" className="mt-2 text-xs leading-relaxed text-slate-400">{selectedTrack.translationMessage}</p></div>
    : null;
  const defaultTrack = candidates.find(track => track.id === selectedTrackId) ?? candidates[0];
  const chosen = (selection.context === selectedTrackId ? candidates.find(track => track.id === selection.id) : undefined) ?? defaultTrack;

  const generate = async () => {
    const track = chosen;
    if (!track.translationToken || busy) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true); setError(''); setMessage('Traduzindo para português. Pode levar vários minutos. Você pode continuar assistindo.');
    try {
      let job = await automaticSubtitleService.start(track.translationToken, controller.signal);
      const deadline = Date.now() + 30 * 60_000;
      while (job.state === 'pending') {
        if (Date.now() > deadline) throw new Error('A tradução demorou demais. Tente novamente em instantes.');
        await new Promise<void>((resolve, reject) => {
          const abort = () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); };
          const timer = setTimeout(() => { controller.signal.removeEventListener('abort', abort); resolve(); }, 2000);
          if (controller.signal.aborted) abort();
          else controller.signal.addEventListener('abort', abort, { once: true });
        });
        job = await automaticSubtitleService.status(job.id, controller.signal);
      }
      if (job.state !== 'complete' || !job.subtitle) throw new Error(job.message || 'Não foi possível traduzir esta faixa.');
      controller.signal.throwIfAborted();
      readyRef.current(job.subtitle);
      setMessage('Legenda automática pronta.');
    } catch (cause) {
      if (!controller.signal.aborted) { setMessage(''); setError(cause instanceof Error ? cause.message : 'Falha ao traduzir a legenda.'); }
    } finally { if (!controller.signal.aborted) setBusy(false); }
  };

  return <div className="mt-5 border-t border-white/10 pt-5">
    <h3 className="text-sm font-semibold text-white">Tradução de legendas com IA</h3>
    <p className="mt-2 text-xs leading-relaxed text-slate-400">Traduz a versão escolhida para português, inclusive do OpenSubtitles. Precisa de um modelo compatível com o idioma de origem; pode levar alguns minutos e conter erros.</p>
    <label className="mt-3 block"><span className="mb-2 block text-xs text-slate-400">Legenda de origem</span>
      <select disabled={busy} value={chosen.id} onChange={event => setSelection({ context: selectedTrackId, id: event.target.value })} className="field-control min-w-0 disabled:opacity-60">
        {candidates.map(track => <option key={track.id} value={track.id}>{track.label}</option>)}
      </select>
    </label>
    <button type="button" disabled={busy} onClick={() => { void generate(); }} className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal-400 px-3 py-2.5 text-sm font-semibold text-slate-950 hover:bg-teal-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300 disabled:cursor-wait disabled:opacity-60">
      {busy && <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{busy ? 'Traduzindo legenda…' : 'Gerar legenda em português'}
    </button>
    {busy && <button type="button" className="button-secondary mt-3 min-h-11 w-full" onClick={() => {
      controllerRef.current?.abort();
      controllerRef.current = null;
      setBusy(false);
      setMessage('O acompanhamento foi interrompido. A tradução já iniciada pode continuar no serviço local.');
    }}>Parar acompanhamento</button>}
    {message && <p role="status" className="mt-3 text-xs leading-relaxed text-slate-300">{message}</p>}
    {error && <p role="alert" className="mt-3 text-xs leading-relaxed text-amber-200">{error}</p>}
  </div>;
}
