import { NextRequest, NextResponse } from 'next/server';

/* The desk is a surface of its own, not a page of the reader. Any admin. host serves
   the console at the root; any /admin address on the reader's host is sent to that
   host, so the console is never a page on the website itself. */
export function proxy(req: NextRequest) {
  const host = (req.headers.get('host') || '').toLowerCase();
  const path = req.nextUrl.pathname;

  if (host.startsWith('admin.')) {
    if (path === '/' || path.startsWith('/desk')) {
      const url = req.nextUrl.clone();
      url.pathname = '/admin';
      return NextResponse.rewrite(url);
    }
    return NextResponse.next();
  }

  if (path === '/admin' || path.startsWith('/admin/')) {
    const url = new URL(req.url);
    /* A loopback address cannot carry a subdomain, so dev goes to admin.localhost,
       which Chrome and Firefox resolve to the same machine. */
    const bare = url.hostname;
    const loopback = bare === 'localhost' || bare === '127.0.0.1' || bare === '[::1]' || bare === '::1';
    url.hostname = loopback ? 'admin.localhost' : `admin.${bare}`;
    return NextResponse.redirect(url.toString());
  }

  if (path === '/desk' || path.startsWith('/desk/')) {
    const url = req.nextUrl.clone();
    url.pathname = path.replace(/^\/desk/, '/admin');
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/admin', '/admin/:path*', '/desk', '/desk/:path*'],
};
