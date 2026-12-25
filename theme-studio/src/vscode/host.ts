import { useSyncExternalStore } from 'react';
import type { HostNotification, HostRequest, HostResponse, LoadStateResult, UndoStateMessage, WebviewMessage } from './protocol';

// The studio's link to VS Code when it runs inside the TintCode extension.
// On the website nothing ever connects, `getVsCodeHost()` stays null, and
// every caller keeps its normal browser behavior.

export interface VsCodeApi {
  postMessage(message: WebviewMessage): void;
}

export interface VsCodeHost {
  /** The autosaved session VS Code was holding when the studio opened. */
  readonly initialState: unknown;
  request(request: HostRequest): Promise<unknown>;
  notify(notification: HostNotification): void;
}

let host: VsCodeHost | null = null;

// A new object for every update, so a repeated value still notifies: each one
// means VS Code's theme just changed.
let undoState = { canUndo: false };
const undoListeners = new Set<() => void>();

function setUndoState(canUndo: boolean): void {
  undoState = { canUndo };
  for (const listener of undoListeners) listener();
}

/** Whether there's an apply to undo. The result's identity changes on every apply and undo. */
export function useUndoState(): { canUndo: boolean } {
  return useSyncExternalStore(
    (listener) => {
      undoListeners.add(listener);
      return () => undoListeners.delete(listener);
    },
    () => undoState,
  );
}

export function getVsCodeHost(): VsCodeHost | null {
  return host;
}

/** Must finish before the app first renders — the session is restored synchronously during that render. */
export async function connectVsCodeHost(api: VsCodeApi): Promise<void> {
  let nextRequestId = 1;
  const pending = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>();

  window.addEventListener('message', (event: MessageEvent<HostResponse | UndoStateMessage | undefined>) => {
    const message = event.data;
    if (message?.type === 'undo-state') setUndoState(message.canUndo);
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

  const { state, canUndo } = (await request({ type: 'load-state' })) as LoadStateResult;
  setUndoState(canUndo);
  host = { initialState: state, request, notify: (notification) => api.postMessage(notification) };
}

/** Lets tests go back to behaving like the website. */
export function disconnectVsCodeHost(): void {
  host = null;
  setUndoState(false);
}
