import { NextRequest, NextResponse } from 'next/server';

/* The desk is a surface of its own, not a page of the reader. Any admin. host serves
   the console at the root; any /admin address on the reader's host is sent to that
   host, so the console is never a page on the website itself. Both carry noindex. */
function tagNoindex(res: NextResponse, on: boolean) {
  if (on) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}

export function proxy(req: NextRequest) {
  const host = (req.headers.get('host') || '').toLowerCase();
  const path = req.nextUrl.pathname;
  const isAdminHost = host.startsWith('admin.');
  const isDeskPath = path === '/admin' || path.startsWith('/admin/') || path === '/desk' || path.startsWith('/desk/');
  const adminResponse = isAdminHost || isDeskPath;

  if (isAdminHost) {
    if (path === '/' || path.startsWith('/desk')) {
      const url = req.nextUrl.clone();
      url.pathname = '/admin';
      return tagNoindex(NextResponse.rewrite(url), adminResponse);
    }
    return tagNoindex(NextResponse.next(), adminResponse);
  }

  if (path === '/admin' || path.startsWith('/admin/')) {
    const url = new URL(req.url);
    const bare = url.hostname;
    if (bare.endsWith('.vercel.app')) return tagNoindex(NextResponse.next(), true);
    const loopback = bare === 'localhost' || bare === '127.0.0.1' || bare === '[::1]' || bare === '::1';
    url.hostname = loopback ? 'admin.localhost' : `admin.${bare}`;
    return tagNoindex(NextResponse.redirect(url.toString()), true);
  }

  if (path === '/desk' || path.startsWith('/desk/')) {
    const url = req.nextUrl.clone();
    url.pathname = path.replace(/^\/desk/, '/admin');
    return tagNoindex(NextResponse.redirect(url), true);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/:path*'],
};
