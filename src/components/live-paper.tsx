'use client';

import { TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Pages } from '../server/documents/paper.ts';
import { Paper } from './paper.tsx';

/** Vorschau, die jeder Änderung folgt. request: was /api/belege/vorschau braucht, als JSON. */
export function LivePaper({ request, label }: { request: string; label: string }) {
  const [pages, setPages] = useState<Pages | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isWaiting, setWaiting] = useState(true);
  useEffect(() => {
    // Beim Tippen zählt nur der letzte Stand, frühere Anfragen brechen ab.
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      setWaiting(true);
      try {
        const response = await fetch('/api/belege/vorschau', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: request,
          signal: abort.signal,
        });
        const answer = (await response.json()) as Pages | { error: string };
        if ('error' in answer) setError(answer.error);
        else {
          setPages(answer);
          setError(null);
        }
        setWaiting(false);
      } catch {
        if (abort.signal.aborted) return;
        setError('Die Vorschau lädt gerade nicht. Prüf die Verbindung.');
        setWaiting(false);
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [request]);
  return (
    <div className="doc-live" aria-busy={isWaiting}>
      {error && (
        <div className="cs-notice cs-notice--danger" role="status">
          <TriangleAlert className="cs-icon" aria-hidden />
          <p className="cs-notice__text">{error}</p>
        </div>
      )}
      {pages ? (
        <Paper pages={pages} label={label} />
      ) : (
        <div className="doc-paper doc-paper--empty" />
      )}
    </div>
  );
}
