import { useSyncExternalStore } from 'react';
import type { HostMessage, HostNotification, HostRequest, HostState, HostThemeMode, LoadStateResult, WebviewMessage } from './protocol';

// The studio's link to VS Code when it runs inside the TintCode extension.
// On the website nothing ever connects, `getVsCodeHost()` stays null, and
// every caller keeps its normal browser behavior.

export interface VsCodeApi {
  postMessage(message: WebviewMessage): void;
}

export interface VsCodeHost {
  /** The autosaved session VS Code was holding when the studio opened. */
  readonly initialState: unknown;
  /** The mode VS Code was showing when the studio opened. */
  readonly initialMode: HostThemeMode;
  request(request: HostRequest): Promise<unknown>;
  notify(notification: HostNotification): void;
}

let host: VsCodeHost | null = null;

const NO_HOST_STATE: HostState = { canUndo: false, themeFiles: {}, selected: [], followsSystem: false, fontWeight: null };
let hostState = NO_HOST_STATE;
const stateListeners = new Set<() => void>();
const applyListeners = new Set<() => void>();

function setHostState(state: HostState): void {
  hostState = state;
  for (const listener of stateListeners) listener();
}

/** What VS Code is using right now, kept up to date. */
export function useHostState(): HostState {
  return useSyncExternalStore(
    (listener) => {
      stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    },
    () => hostState,
  );
}

/** Calls `listener` when the apply command or its shortcut is used. Returns a function that stops listening. */
export function onRunApply(listener: () => void): () => void {
  applyListeners.add(listener);
  return () => {
    applyListeners.delete(listener);
  };
}

export function getVsCodeHost(): VsCodeHost | null {
  return host;
}

/** Must finish before the app first renders — the session is restored synchronously during that render. */
export async function connectVsCodeHost(api: VsCodeApi): Promise<void> {
  let nextRequestId = 1;
  const pending = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>();

  window.addEventListener('message', (event: MessageEvent<HostMessage | undefined>) => {
    const message = event.data;
    if (message?.type === 'host-state') setHostState(message.host);
    if (message?.type === 'run-apply') for (const listener of applyListeners) listener();
    if (message?.type !== 'response') return;
    const waiting = pending.get(message.requestId);
    if (!waiting) return;
    pending.delete(message.requestId);
    if (message.ok) waiting.resolve(message.result);
    else waiting.reject(new Error(message.error));
  });

  const request = (body: HostRequest) =>
    new Promise<unknown>((resolve, reject) => {
      const requestId = nextRequestId++;
      pending.set(requestId, { resolve, reject });
      api.postMessage({ ...body, requestId });
    });

  const loaded = (await request({ type: 'load-state' })) as LoadStateResult;
  setHostState(loaded.host);
  host = { initialState: loaded.state, initialMode: loaded.mode, request, notify: (notification) => api.postMessage(notification) };
}

/** Lets tests go back to behaving like the website. */
export function disconnectVsCodeHost(): void {
  host = null;
  setHostState(NO_HOST_STATE);
}
