import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const root = createRoot(document.getElementById('root'));

function BootError({ error }) {
  return (
    <main className="boot-error">
      <section>
        <h1>No se pudo iniciar PrestoApp Web</h1>
        <p>{error?.message || 'Error desconocido al cargar la aplicacion.'}</p>
        <pre>{error?.stack}</pre>
      </section>
    </main>
  );
}

window.addEventListener('error', (event) => {
  root.render(<BootError error={event.error || new Error(event.message)} />);
});

window.addEventListener('unhandledrejection', (event) => {
  root.render(<BootError error={event.reason instanceof Error ? event.reason : new Error(String(event.reason))} />);
});

import('./App.jsx')
  .then(({ default: App }) => {
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  })
  .catch((error) => {
    root.render(<BootError error={error} />);
  });
