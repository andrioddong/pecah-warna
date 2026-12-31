import { describe, expect, it } from 'vitest';
import { selectLatestUploadReportBatch } from './designStore';

describe('selectLatestUploadReportBatch', () => {
  const timestamp = (minutesAgo: number) =>
    new Date(Date.UTC(2026, 11, 31, 12, 0) - minutesAgo * 60_000).toISOString();

  it('keeps uploads together when the gap is exactly 30 minutes', () => {
    const uploads = [
      { id: 'older', created_at: timestamp(30) },
      { id: 'newer', created_at: timestamp(0) },
    ];

    expect(selectLatestUploadReportBatch(uploads).map(({ id }) => id))
      .toEqual(['newer', 'older']);
  });

  it('starts a new report when the previous upload is over 30 minutes old', () => {
    const uploads = [
      { id: 'old-report', created_at: timestamp(41) },
      { id: 'new-report-oldest', created_at: timestamp(10) },
      { id: 'new-report-newest', created_at: timestamp(0) },
    ];

    expect(selectLatestUploadReportBatch(uploads).map(({ id }) => id))
      .toEqual(['new-report-newest', 'new-report-oldest']);
  });

  it('returns an empty report when there are no pending uploads', () => {
    expect(selectLatestUploadReportBatch([])).toEqual([]);
  });
});
