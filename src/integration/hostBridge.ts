/**
 * Связь «Мобильного модуля» с программой, в которую он встроен:
 *   Star Typing Web      — iframe того же адреса, window.postMessage;
 *   Star Typing Desktop  — WebView2, window.chrome.webview.
 *
 * Только транспорт. Если модуль открыт сам по себе (телефон, обычная вкладка),
 * isEmbedded() = false и ни одна функция ничего не делает.
 *
 * Протокол v1 (описание — docs/HOST_INTEGRATION.md):
 *   модуль → программа  {source:'mylingo-module', v:1, type, ...}
 *   программа → модуль  {source:'star-typing-host', v:1, type, ...}
 */
import { Platform } from 'react-native';

export const PROTOCOL_VERSION = 1;
const MODULE = 'mylingo-module';
const HOST = 'star-typing-host';

export type HostMessage = { type: string } & Record<string, unknown>;

type WebViewPort = {
  postMessage: (data: unknown) => void;
  addEventListener: (type: 'message', cb: (ev: { data: unknown }) => void) => void;
  removeEventListener: (type: 'message', cb: (ev: { data: unknown }) => void) => void;
};

function webviewPort(): WebViewPort | null {
  if (Platform.OS !== 'web') return null;
  const chrome = (globalThis as { chrome?: { webview?: WebViewPort } }).chrome;
  return chrome?.webview ?? null;
}

function parentWindow(): Window | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    if (window.parent === window) return null;
    // Чужая страница, вставившая модуль к себе, программой Star Typing не считается:
    // обращение к location чужого источника бросает исключение.
    return window.parent.location.origin === window.location.origin ? window.parent : null;
  } catch {
    return null;
  }
}

export function isEmbedded(): boolean {
  return webviewPort() !== null || parentWindow() !== null;
}

export function postToHost(type: string, payload: Record<string, unknown> = {}): void {
  const message = { ...payload, source: MODULE, v: PROTOCOL_VERSION, type };
  const port = webviewPort();
  if (port) {
    port.postMessage(message);
    return;
  }
  parentWindow()?.postMessage(message, window.location.origin);
}

function parse(data: unknown): HostMessage | null {
  if (!data || typeof data !== 'object') return null;
  const m = data as Record<string, unknown>;
  if (m.source !== HOST || m.v !== PROTOCOL_VERSION || typeof m.type !== 'string') return null;
  return m as HostMessage;
}

export function onHostMessage(cb: (message: HostMessage) => void): () => void {
  const port = webviewPort();
  if (port) {
    const listener = (ev: { data: unknown }) => {
      const m = parse(ev.data);
      if (m) cb(m);
    };
    port.addEventListener('message', listener);
    return () => port.removeEventListener('message', listener);
  }
  const parent = parentWindow();
  if (!parent) return () => undefined;
  const listener = (ev: MessageEvent) => {
    if (ev.source !== parent || ev.origin !== window.location.origin) return;
    const m = parse(ev.data);
    if (m) cb(m);
  };
  window.addEventListener('message', listener);
  return () => window.removeEventListener('message', listener);
}

let progressTimer: ReturnType<typeof setTimeout> | null = null;

/** Сервер принял изменение прогресса — программа обновит свои счётчики (одно сообщение на серию). */
export function notifyProgress(): void {
  if (!isEmbedded()) return;
  if (progressTimer) clearTimeout(progressTimer);
  progressTimer = setTimeout(() => {
    progressTimer = null;
    postToHost('progress');
  }, 700);
}
