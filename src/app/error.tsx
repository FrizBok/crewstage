'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="cs-empty" role="alert">
      <h1 className="cs-title-2">Das hat nicht geklappt</h1>
      <p className="cs-muted">
        Der Fehler liegt bei CrewStage, nicht bei dir. Versuch es noch einmal. Bleibt es dabei, sag
        deinem Chef Bescheid.
      </p>
      <button type="button" className="cs-button cs-button--primary" onClick={reset}>
        Noch einmal versuchen
      </button>
    </div>
  );
}
