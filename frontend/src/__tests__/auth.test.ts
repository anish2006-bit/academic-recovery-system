import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  extractPdfPages,
  listCourses,
  setAuthToken,
  setOnUnauthorized,
  uploadCourseDocument,
} from '../lib/api';

describe('bearer auth, 401 expiry and OCR params', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAuthToken(null);
    setOnUnauthorized(null);
  });

  it('attaches bearer token to protected requests and raw PDF uploads with ocr=true', async () => {
    setAuthToken('t'.repeat(43));
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 1,
            source: 'scan.pdf',
            kind: 'notes',
            year: null,
            pages: 1,
            empty_pages: [],
            chunks: 1,
            duplicate: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ page: 1, text: 'OCR text' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    await listCourses();
    const firstHeaders = fetchMock.mock.calls[0][1]?.headers as Headers;
    expect(firstHeaders.get('Authorization')).toBe(`Bearer ${'t'.repeat(43)}`);

    await uploadCourseDocument(1, new Uint8Array([37, 80, 68, 70]), {
      source: 'scan.pdf',
      ocr: true,
    });
    expect(String(fetchMock.mock.calls[1][0])).toContain('ocr=true');
    const secondHeaders = fetchMock.mock.calls[1][1]?.headers as Headers;
    expect(secondHeaders.get('Authorization')).toBe(`Bearer ${'t'.repeat(43)}`);

    await extractPdfPages(new Uint8Array([37, 80, 68, 70]), { ocr: true });
    expect(fetchMock.mock.calls[2][0]).toBe('/api/pages?ocr=true');
  });

  it('triggers unauthorized callback and maps 401 and 504 errors cleanly', async () => {
    const onUnauthorized = vi.fn();
    setAuthToken('expired');
    setOnUnauthorized(onUnauthorized);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Login required' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(listCourses()).rejects.toMatchObject({
      status: 401,
      kind: 'unauthorized',
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'OCR timed out' }), {
        status: 504,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    try {
      await extractPdfPages(new Uint8Array([37, 80, 68, 70]), { ocr: true });
      throw new Error('Expected timeout');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).kind).toBe('timeout');
    }
  });
});
