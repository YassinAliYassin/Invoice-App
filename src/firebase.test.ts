import { describe, expect, it } from 'vitest';
import { ensureFirebase, isCloudSyncEnabled, isRealFirebase } from './firebase';

describe('firebase loader', () => {
  it('stays in local mode when Firebase is not configured', async () => {
    expect(isRealFirebase).toBe(false);
    expect(isCloudSyncEnabled).toBe(false);
    await expect(ensureFirebase()).resolves.toBeNull();
  });
});
