import { describe, expect, it } from 'vitest';
import { getDesignDisplayName } from './designLabels';

describe('getDesignDisplayName', () => {
  it('formats a catalog number as a four-digit name', () => {
    expect(getDesignDisplayName({ title: 'GMBR81', catalogNumber: 81 })).toBe('0081');
  });

  it('does not expose a legacy generated title when a catalog number is missing', () => {
    expect(getDesignDisplayName({ title: 'GMBR81' })).toBe('Desain tanpa nomor katalog');
  });

  it('keeps a descriptive title when no catalog number is assigned', () => {
    expect(getDesignDisplayName({ title: 'Kucing tidur' })).toBe('Kucing tidur');
  });
});
