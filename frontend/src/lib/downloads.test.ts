import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadPlanCalendarIcs,
  downloadRevisionExport,
  fetchPlanAgenda,
  setAuthToken,
} from './api';
import {
  buildYouTubeTimestampUrl,
  extractFilenameFromDisposition,
  formatSeconds,
  toOffsetIsoString,
} from './downloads';

describe('lecture & download helpers', () => {
  afterEach(() => {
    setAuthToken(null);
    vi.restoreAllMocks();
  });

  it('formats zero and multi-hour durations accurately', () => {
    expect(formatSeconds(0)).toBe('0:00');
    expect(formatSeconds(65)).toBe('1:05');
    expect(formatSeconds(3661)).toBe('1:01:01');
    expect(formatSeconds(null)).toBe('—');
  });

  it('builds safe YouTube timestamp links including t=0s', () => {
    expect(buildYouTubeTimestampUrl('dQw4w9WgXcQ', 0)).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=0s',
    );
    expect(buildYouTubeTimestampUrl('dQw4w9WgXcQ', 92.8)).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=92s',
    );
    expect(buildYouTubeTimestampUrl('bad id!', 10)).toBeNull();
  });

  it('extracts filenames from Content-Disposition headers', () => {
    expect(extractFilenameFromDisposition('attachment; filename="force-notes.tex"', 'f.tex')).toBe(
      'force-notes.tex',
    );
    expect(
      extractFilenameFromDisposition("attachment; filename*=UTF-8''plan%20calendar.ics", 'p.ics'),
    ).toBe('plan calendar.ics');
  });

  it('encodes offset-aware ISO timestamps cleanly via URLSearchParams', async () => {
    const iso = toOffsetIsoString(new Date('2027-03-20T04:30:00Z'));
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/);

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sequence: 2, events: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    setAuthToken('tok-test');

    await fetchPlanAgenda(7, '2027-03-20T10:00:00+05:30');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/plans/7/agenda?start_at=2027-03-20T10%3A00%3A00%2B05%3A30');
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer tok-test');
  });

  it('checks HTTP status before creating a blob on revision PDF 503', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Tectonic PDF export unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    setAuthToken('tok-test');

    await expect(
      downloadRevisionExport(3, { topic: 'Force', mode: 'notes', format: 'pdf' }),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('downloads authenticated ICS calendar blobs', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', {
        status: 200,
        headers: {
          'Content-Type': 'text/calendar',
          'Content-Disposition': 'attachment; filename="plan-4.ics"',
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    setAuthToken('tok-cal');

    const result = await downloadPlanCalendarIcs(4, '2027-03-20T10:00:00+05:30');
    expect(result.filename).toBe('plan-4.ics');
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/api/plans/4/calendar.ics?start_at=2027-03-20T10%3A00%3A00%2B05%3A30',
    );
  });
});
