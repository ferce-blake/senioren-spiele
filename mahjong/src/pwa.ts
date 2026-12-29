// PWA: Offline-Betrieb, Updates und Installieren-Knopf.
// Spielstand liegt in localStorage und bleibt bei Updates erhalten.
import { registerSW } from 'virtual:pwa-register';

const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

declare const __BUILD__: string;

export function setupPwa() {
  document.documentElement.dataset.build = __BUILD__;
  if (isNative || !('serviceWorker' in navigator)) return;

  // Update-Regel: Eine neue Version lädt still im Hintergrund und wartet.
  // Aktiviert wird sie nur direkt beim Start, bevor jemand etwas angetippt hat.
  // Taucht sie erst während des Spielens auf, wartet sie bis zum nächsten Start.
  let touched = false;
  const startedAt = Date.now();
  document.addEventListener('pointerdown', () => (touched = true), { capture: true, once: true });

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (!touched && Date.now() - startedAt < 5000) updateSW(true);
    },
  });

  setupInstallButton();
}

function setupInstallButton() {
  if (isStandalone()) return;
  const app = document.getElementById('app')!;
  const banner = document.createElement('div');
  banner.id = 'install';
  banner.hidden = true;
  app.prepend(banner);

  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let deferred: any = null;

  const hide = () => (banner.hidden = true);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    banner.innerHTML = '<button class="big">📲 Auf den Startbildschirm legen</button><button class="x" aria-label="Schließen">✕</button>';
    banner.querySelector<HTMLButtonElement>('.big')!.onclick = async () => {
      if (!deferred) return;
      deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      hide();
    };
    banner.querySelector<HTMLButtonElement>('.x')!.onclick = hide;
    banner.hidden = false;
  });
  window.addEventListener('appinstalled', hide);

  // iPhone/iPad kennen den Knopf nicht: kurze Anleitung zeigen
  if (isIOS) {
    banner.innerHTML =
      '<div class="ios">Zum Startbildschirm: unten auf <b>Teilen</b> ⬆️ tippen, dann <b>„Zum Home-Bildschirm“</b>.</div><button class="x" aria-label="Schließen">✕</button>';
    banner.querySelector<HTMLButtonElement>('.x')!.onclick = hide;
    banner.hidden = false;
  }
}
