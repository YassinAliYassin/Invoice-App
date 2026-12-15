import { useEffect } from 'react';

const holders = new Set<string>();
const listeners = new Set<() => void>();
let reloadWaiting = false;

function notify() {
  listeners.forEach((listener) => listener());
}

/** Mark an open editor so a service-worker update does not reload over it. */
export function holdUnsavedDraft(id: string) {
  if (holders.has(id)) return;
  holders.add(id);
  notify();
}

export function releaseUnsavedDraft(id: string) {
  if (!holders.delete(id)) return;
  notify();
}

export function hasUnsavedDraft() {
  return holders.size > 0;
}

export function subscribeUnsavedDraft(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Reload immediately when nothing is being edited. Otherwise wait until the
 * last open draft is closed or saved, then reload once.
 */
export function reloadWhenDraftsAreSaved(reload: () => void = () => window.location.reload()) {
  if (reloadWaiting) return;
  reloadWaiting = true;
  let stop = () => {};
  const run = () => {
    if (hasUnsavedDraft()) return;
    reloadWaiting = false;
    stop();
    reload();
  };
  stop = subscribeUnsavedDraft(run);
  run();
}

/** Test helper. Production code does not call this. */
export function resetUnsavedDraftState() {
  holders.clear();
  reloadWaiting = false;
  listeners.clear();
}

/** Keep a draft hold for as long as `active` is true. */
export function useUnsavedDraft(id: string, active: boolean) {
  useEffect(() => {
    if (!active) return;
    holdUnsavedDraft(id);
    return () => releaseUnsavedDraft(id);
  }, [id, active]);
}
