import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  extractPdfPages,
  requestStudyPlan,
  setAuthToken,
  setOnUnauthorized,
} from '../lib/api';

describe('API client error handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAuthToken(null);
    setOnUnauthorized(null);
  });

  it('parses FastAPI 422 cyclic prerequisite errors into actionable guidance', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          detail: [{ loc: ['body'], msg: 'Value error, Cyclic prerequisites', type: 'value_error' }],
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(
      requestStudyPlan({
        available_minutes: 30,
        topics: [
          { name: 'A', weight: 10, mastery: 0, minutes: 15, requires: ['B'] },
          { name: 'B', weight: 10, mastery: 0, minutes: 15, requires: ['A'] },
        ],
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      kind: 'validation',
      message: 'Cyclic prerequisites',
    });
  });

  it('sends raw application/pdf bytes and active bearer token to /api/pages', async () => {
    setAuthToken('t'.repeat(43));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify([{ page: 1, text: 'Hello syllabus' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const bytes = new Uint8Array([37, 80, 68, 70]); // %PDF
    const pages = await extractPdfPages(bytes);
    expect(pages).toEqual([{ page: 1, text: 'Hello syllabus' }]);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/pages',
      expect.objectContaining({
        method: 'POST',
      }),
    );
    const headers = fetchMock.mock.calls[0][1]?.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/pdf');
    expect(headers.get('Authorization')).toBe(`Bearer ${'t'.repeat(43)}`);
  });

  it('handles 401 and 403 responses from /api/pages gracefully', async () => {
    const onUnauthorized = vi.fn();
    setOnUnauthorized(onUnauthorized);
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: 'Login required' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: 'Forbidden resource' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    await expect(extractPdfPages(new Uint8Array([37]))).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      kind: 'unauthorized',
      message: 'Login required',
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    await expect(extractPdfPages(new Uint8Array([37]))).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      kind: 'forbidden',
      message: 'Forbidden resource',
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('maps proxy 502 responses to offline ApiError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }));

    try {
      await requestStudyPlan({
        available_minutes: 30,
        topics: [{ name: 'A', weight: 10, mastery: 0, minutes: 15, requires: [] }],
      });
      throw new Error('Expected rejection');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).kind).toBe('offline');
    }
  });
});
