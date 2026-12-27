'use client';

import { TriangleAlert } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

const messages = {
  insecure: 'Die Kamera geht nur über eine sichere Adresse, also mit https.',
  denied: 'CrewStage darf die Kamera nicht benutzen. Erlaub sie in den Einstellungen des Browsers.',
  missing: 'An diesem Gerät ist keine Kamera frei.',
};

/** Solange derselbe Code im Bild bleibt, wird er nicht noch einmal gemeldet. */
const repeatAfter = 3000;

/** Kamerabild, das QR-Codes meldet. Läuft, solange der Baustein zu sehen ist. */
export function Scanner({ onCode }: { onCode: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<keyof typeof messages | null>(null);
  const report = useEffectEvent(onCode);

  useEffect(() => {
    let isOver = false;
    let stop = () => {};

    async function start() {
      if (!navigator.mediaDevices) return setProblem('insecure');
      // Erst hier geladen: Auf den meisten Seiten braucht niemand den QR-Leser.
      const { frameLoop, QRCanvas, rearCamera } = await import('qr/dom.js');
      if (isOver) return;
      const camera = await rearCamera(video.current!);
      if (isOver) return camera.stop();

      const canvas = new QRCanvas();
      let last = { text: '', at: 0 };
      let isBusy = false;
      const cancel = frameLoop(async () => {
        if (isBusy) return;
        isBusy = true;
        try {
          const text = await camera.readFrame(canvas);
          if (isOver || typeof text !== 'string' || !text) return;
          const isRepeat = text === last.text && performance.now() - last.at < repeatAfter;
          last = { text, at: performance.now() };
          if (isRepeat) return;
          navigator.vibrate?.(60);
          report(text);
        } finally {
          isBusy = false;
        }
      });
      stop = () => {
        cancel();
        camera.stop();
      };
    }

    start().catch((error: unknown) => {
      if (isOver) return;
      setProblem(
        error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'missing',
      );
    });
    return () => {
      isOver = true;
      stop();
    };
  }, []);

  if (problem) {
    return (
      <div className="cs-notice cs-notice--warning" role="alert">
        <TriangleAlert className="cs-icon" aria-hidden />
        <p className="cs-notice__text">{messages[problem]}</p>
      </div>
    );
  }
  return (
    <div className="app-scanner">
      <video ref={video} playsInline muted autoPlay aria-label="Kamerabild" />
    </div>
  );
}
