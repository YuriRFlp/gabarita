import { NextResponse, type NextRequest } from 'next/server';
import { refreshSession } from '@/shared/supabase';
import { decideAccess } from '@/modules/auth';
import {
  applyThemeCacheInProxy,
  readSavedTheme,
  readThemeCookieFromRequest,
  themeToSync,
} from '@/modules/settings';

// Only full page loads read the saved theme; client navigation, prefetch and actions
// skip the query (SPEC-001 § 5.4, item 4).
function isFullPageLoad(request: NextRequest): boolean {
  return request.method === 'GET' && request.headers.get('sec-fetch-dest') === 'document';
}

export async function proxy(request: NextRequest) {
  const { response, client, user, authUnavailable } = await refreshSession(request);
  const decision = decideAccess({
    path: `${request.nextUrl.pathname}${request.nextUrl.search}`,
    authenticated: user !== null,
    authUnavailable,
  });

  if (decision.type === 'unauthorized' || decision.type === 'unavailable') {
    const [error, status] =
      decision.type === 'unauthorized' ? ['unauthenticated', 401] : ['unavailable', 503];
    const refused = NextResponse.json(
      { error },
      { status, headers: { 'Cache-Control': 'no-store' } },
    );
    for (const cookie of response.cookies.getAll()) refused.cookies.set(cookie);
    return refused;
  }

  if (decision.type === 'redirect') {
    const redirectResponse = NextResponse.redirect(new URL(decision.destination, request.url));
    for (const cookie of response.cookies.getAll()) redirectResponse.cookies.set(cookie);
    return redirectResponse;
  }

  if (user && isFullPageLoad(request)) {
    const saved = await readSavedTheme(client, user.id);
    const theme = themeToSync(saved, readThemeCookieFromRequest(request));
    if (theme) return applyThemeCacheInProxy(request, response, theme);
  }

  return response;
}

// The service worker and the manifest need no session: without one they would be sent to /login,
// and the browser could neither install the app nor update the worker (SPEC-021 D-8).
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|brand/|sw\\.js$|manifest\\.webmanifest$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
