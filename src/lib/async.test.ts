import { describe, expect, it } from 'vitest';
import { mapWithConcurrency } from './async';

describe('mapWithConcurrency', () => {
  it('limits concurrent work and preserves input order', async () => {
    let active = 0;
    let maximumActive = 0;
    const results = await mapWithConcurrency([0, 1, 2, 3, 4], 2, async (value) => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
      return value * 2;
    });

    expect(maximumActive).toBe(2);
    expect(results).toEqual([0, 2, 4, 6, 8]);
  });

  it('returns an empty result for empty input', async () => {
    await expect(mapWithConcurrency([], 3, async (value: never) => value)).resolves.toEqual([]);
  });
});
