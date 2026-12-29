import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractPdfPages, uploadCourseDocument } from '../lib/api';
import { MAX_PDF_BYTES, MAX_PDF_PAGES } from '../lib/format';

describe('local PDF ingestion', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends an original file directly and permits disabling automatic OCR', async () => {
    expect(MAX_PDF_BYTES).toBe(100_000_000);
    expect(MAX_PDF_PAGES).toBe(500);
    const file = new File(['%PDF'], 'notes.pdf');
    const send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    await uploadCourseDocument(2, file, { source: 'notes', ocr: false, size: 200, overlap: 30 });
    expect(send.mock.calls[0][0]).toContain('ocr=false');
    expect(send.mock.calls[0][1]?.body).toBe(file);
  });

  it('reports actual OCR counts and stops polling after completion', async () => {
    vi.useFakeTimers();
    let finish!: (value: Response) => void;
    const upload = new Promise<Response>((resolve) => { finish = resolve; });
    const send = vi.spyOn(globalThis, 'fetch')
      .mockReturnValueOnce(upload)
      .mockResolvedValueOnce(new Response(JSON.stringify({ stage: 'Local OCR', completed: 10, total: 62 })));
    const update = vi.fn();
    const pending = extractPdfPages(new Uint8Array([37]), { onProgress: update });
    await vi.advanceTimersByTimeAsync(800);
    expect(update).toHaveBeenCalledWith('Local OCR (10/62 pages)');
    expect(send.mock.calls[1][0]).toBe('/api/pdf-progress');
    const jobs = send.mock.calls.map(([, init]) => new Headers(init?.headers).get('X-Pdf-Job'));
    expect(jobs[0]).toBeTruthy();
    expect(jobs[0]).toBe(jobs[1]);
    finish(new Response('[]'));
    await pending;
    await vi.advanceTimersByTimeAsync(3000);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not suggest audio trimming for a 100 MB PDF error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'PDF exceeds 100 MB.' }), { status: 413 }),
    );
    await expect(extractPdfPages(new Uint8Array([37]))).rejects.toMatchObject({
      status: 413, actionHint: expect.stringContaining('PDF'),
    });
  });
});
