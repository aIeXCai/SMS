// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, POST } from './route';

afterEach(() => vi.unstubAllGlobals());

describe('Django API proxy', () => {
  it('forwards the user profile request and its authorization header', async () => {
    const upstream = vi.fn().mockResolvedValue(Response.json({ id: 7 }));
    vi.stubGlobal('fetch', upstream);

    const response = await GET(new NextRequest('http://localhost:3000/api/users/me?example=1', {
      headers: { Authorization: 'Bearer test-token' },
    }));

    expect(upstream).toHaveBeenCalledWith('http://127.0.0.1:8000/api/users/me?example=1',
      expect.objectContaining({ headers: expect.any(Headers) }));
    expect(upstream.mock.calls[0][1].headers.get('authorization')).toBe('Bearer test-token');
    expect(await response.json()).toEqual({ id: 7 });
  });

  it('preserves workbook upload bytes and download headers', async () => {
    const binary = Uint8Array.of(80, 75, 3, 4, 0, 255);
    const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const upstream = vi.fn().mockResolvedValue(new Response(binary, {
      headers: { 'content-type': workbookType, 'content-disposition': 'attachment; filename="report.xlsx"' },
    }));
    vi.stubGlobal('fetch', upstream);
    const form = new FormData();
    form.set('file', new Blob([binary], { type: workbookType }), 'scores.xlsx');

    const response = await POST(new NextRequest('http://localhost:3000/api/scores/workbook-import', {
      method: 'POST', body: form,
    }));

    const forwarded = upstream.mock.calls[0][1];
    const upload = await new Response(forwarded.body, { headers: forwarded.headers }).formData();
    const file = upload.get('file') as File;
    expect(file.name).toBe('scores.xlsx');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(binary);
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="report.xlsx"');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(binary);
  });

  it('returns an empty 204 without turning it into a proxy error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));

    const response = await DELETE(new NextRequest('http://localhost:3000/api/exams/1', { method: 'DELETE' }));

    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
  });
});
