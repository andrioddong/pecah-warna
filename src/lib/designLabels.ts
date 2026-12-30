import type { DesignRecord } from '../types';

export function getDesignDisplayName(
  design: Pick<DesignRecord, 'title' | 'catalogNumber'>,
) {
  if (
    typeof design.catalogNumber === 'number' &&
    Number.isInteger(design.catalogNumber) &&
    design.catalogNumber > 0
  ) {
    return String(design.catalogNumber).padStart(4, '0');
  }

  return /^GMBR\d+$/i.test(design.title.trim())
    ? 'Desain tanpa nomor katalog'
    : design.title;
}
