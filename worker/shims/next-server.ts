// ---------------------------------------------------------------------------
// `next/server` for the Worker runtime.
//
// The app's 40 route handlers are written against this module, and every one of
// them uses nothing but `NextResponse.json()` (plus two redirects). Reusing the
// handlers unchanged is what guarantees the API contract the UI already depends
// on — same paths, same query parameters, same bodies, same status codes.
// ---------------------------------------------------------------------------

export class NextResponse extends Response {
  static json(body: unknown, init?: ResponseInit | number): NextResponse {
    const options: ResponseInit =
      typeof init === "number" ? { status: init } : init ?? {};
    const headers = new Headers(options.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json; charset=utf-8");
    }
    return new NextResponse(JSON.stringify(body), { ...options, headers });
  }

  static redirect(url: string | URL, init?: number | ResponseInit): NextResponse {
    const status = typeof init === "number" ? init : init?.status ?? 307;
    const headers = new Headers(typeof init === "object" ? init.headers : undefined);
    headers.set("Location", url.toString());
    return new NextResponse(null, { status, headers });
  }

  static next(): NextResponse {
    return new NextResponse(null, { status: 200 });
  }

  static rewrite(): NextResponse {
    return new NextResponse(null, { status: 200 });
  }
}

/** Shape-compatible with the parts of NextRequest route handlers touch. */
export interface NextRequest extends Request {
  nextUrl: URL;
}

export function nextRequest(request: Request): NextRequest {
  const url = new URL(request.url);
  return Object.assign(request, { nextUrl: url }) as NextRequest;
}
