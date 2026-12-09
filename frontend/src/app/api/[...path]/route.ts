import { NextRequest, NextResponse } from 'next/server';

const DJANGO_API = 'http://127.0.0.1:8000/api';

export async function GET(req: NextRequest) {
  return proxy(req);
}

export async function POST(req: NextRequest) {
  return proxy(req);
}

export async function PUT(req: NextRequest) {
  return proxy(req);
}

export async function PATCH(req: NextRequest) {
  return proxy(req);
}

export async function DELETE(req: NextRequest) {
  return proxy(req);
}

async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname.replace(/^\/api/, '');
  const url = `${DJANGO_API}${path}${req.nextUrl.search}`;

  try {
    const headers = new Headers();
    for (const name of ['accept', 'authorization', 'content-type', 'cookie', 'x-csrftoken']) {
      const value = req.headers.get(name);
      if (value !== null) headers.set(name, value);
    }

    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer();
    const backendRes = await fetch(url, { method: req.method, headers, body });

    const responseHeaders = new Headers();
    for (const name of ['content-type', 'content-disposition']) {
      const value = backendRes.headers.get(name);
      if (value !== null) responseHeaders.set(name, value);
    }

    return new NextResponse(backendRes.body, {
      status: backendRes.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json({ error: 'proxy_error' }, { status: 502 });
  }
}
