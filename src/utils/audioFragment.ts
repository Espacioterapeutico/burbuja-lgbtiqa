/**
 * Utilidades para codificar y leer fragmentos de audio usando Media Fragments URI (#t=start,end).
 * Permite guardar inicio y fin de una canción directamente en la URL sin migrar la base de datos.
 */

export interface AudioFragment {
  baseUrl: string;
  start: number;
  end?: number;
}

export function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function stripAudioFragment(url: string): string {
  return url.split('#t=')[0];
}

export function appendAudioFragment(url: string, startSec: number, endSec?: number): string {
  const base = stripAudioFragment(url);
  const s = Math.max(0, Math.floor(startSec));
  const e = typeof endSec === 'number' && Number.isFinite(endSec) && endSec > s ? Math.floor(endSec) : undefined;
  if (s === 0 && !e) return base;
  return e ? `${base}#t=${s},${e}` : `${base}#t=${s}`;
}

export function parseAudioFragment(url?: string | null): AudioFragment {
  if (!url) return { baseUrl: '', start: 0 };
  const idx = url.indexOf('#t=');
  if (idx === -1) return { baseUrl: url, start: 0 };
  const baseUrl = url.slice(0, idx);
  const raw = url.slice(idx + 3);
  const [startStr, endStr] = raw.split(',');
  const start = Math.max(0, Number(startStr) || 0);
  const parsedEnd = endStr !== undefined ? Number(endStr) : NaN;
  const end = Number.isFinite(parsedEnd) && parsedEnd > start ? parsedEnd : undefined;
  return { baseUrl, start, end };
}
