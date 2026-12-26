// Abrir Excelsior sin internet: registra public/sw.js y le dice qué archivos usa esta versión.
// Solo en la web publicada (ni en desarrollo ni en el archivo único de pruebas).
export function installOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).then(async () => {
      const reg = await navigator.serviceWorker.ready;
      // En la primera visita los archivos se cargaron antes que él: se le pasan para que los guarde.
      const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => /\/assets\/|fonts\.(googleapis|gstatic)\.com/.test(u));
      reg.active?.postMessage({ type: 'keep', urls });
    }).catch(() => { /* sin copia local: la app funciona igual con internet */ });
  });
}
