'use client';

import { TriangleAlert } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

const messages = {
  insecure: 'Die Kamera geht nur über eine sichere Adresse, also mit https.',
  denied: 'CrewStage darf die Kamera nicht benutzen. Erlaub sie in den Einstellungen des Browsers.',
  missing: 'An diesem Gerät ist keine Kamera frei.',
};

/**
 * Quadratisch, so wie die Fläche auf der Seite. Safari auf dem iPhone vertauscht Breite und Höhe
 * manchmal und zeigt dann nur einen Streifen; bei gleichen Seiten kann das nicht passieren.
 */
const cameraRequest: MediaStreamConstraints = {
  video: { facingMode: 'environment', width: { ideal: 1080 }, height: { ideal: 1080 } },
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
      const { frameLoop, QRCamera, QRCanvas } = await import('qr/dom.js');
      if (isOver) return;
      const stream = await navigator.mediaDevices.getUserMedia(cameraRequest);
      if (isOver) return stream.getTracks().forEach((track) => track.stop());

      // Liest das Quadrat aus der Mitte, also genau das, was auf der Seite zu sehen ist.
      const camera = new QRCamera(video.current!, stream, { format: 'canvas' });
      const canvas = new QRCanvas({}, { cropToSquare: true });
      let last = { text: '', at: 0 };
      let isBusy = false;
      const cancel = frameLoop(async () => {
        if (isBusy) return;
        isBusy = true;
        try {
          const text = await camera.readFrame(canvas, true);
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
