import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasUnsavedDraft,
  holdUnsavedDraft,
  releaseUnsavedDraft,
  reloadWhenDraftsAreSaved,
  resetUnsavedDraftState,
} from './unsaved-draft';

afterEach(() => {
  resetUnsavedDraftState();
});

describe('reloadWhenDraftsAreSaved', () => {
  it('reloads immediately when no editor is open', () => {
    const reload = vi.fn();
    reloadWhenDraftsAreSaved(reload);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('waits until the invoice draft is closed', () => {
    const reload = vi.fn();
    holdUnsavedDraft('invoice-editor');
    reloadWhenDraftsAreSaved(reload);
    expect(reload).not.toHaveBeenCalled();
    expect(hasUnsavedDraft()).toBe(true);

    releaseUnsavedDraft('invoice-editor');
    expect(reload).toHaveBeenCalledOnce();
    expect(hasUnsavedDraft()).toBe(false);
  });

  it('reloads only once if another update arrives while waiting', () => {
    const reload = vi.fn();
    holdUnsavedDraft('quotation-editor');
    reloadWhenDraftsAreSaved(reload);
    reloadWhenDraftsAreSaved(reload);
    releaseUnsavedDraft('quotation-editor');
    expect(reload).toHaveBeenCalledOnce();
  });
});
