// ---------------------------------------------------------------------------
// `next/headers` for the Worker runtime.
//
// `cookies()` is how the Supabase server client reads and refreshes the session.
// In Next it resolves against an implicit per-request store; here the active
// request is carried in an AsyncLocalStorage, which is exactly the same
// per-request isolation and is safe under the Worker's concurrent requests in a
// single isolate.
// ---------------------------------------------------------------------------
import { AsyncLocalStorage } from "node:async_hooks";

export interface CookieOptions {
  path?: string;
  domain?: string;
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none" | boolean;
}

export interface RequestCookie {
  name: string;
  value: string;
}

interface RequestStore {
  cookies: RequestCookie[];
  /** Set-Cookie lines produced while handling this request. */
  setCookies: string[];
}

const storage = new AsyncLocalStorage<RequestStore>();

export function runWithRequest<T>(request: Request, fn: () => Promise<T>): Promise<T> {
  const header = request.headers.get("cookie") ?? "";
  const cookies = header
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const index = part.indexOf("=");
      if (index < 0) return { name: part, value: "" };
      return {
        name: part.slice(0, index).trim(),
        value: decodeURIComponent(part.slice(index + 1)),
      };
    });
  return storage.run({ cookies, setCookies: [] }, fn);
}

/** Set-Cookie lines collected during the current request. */
export function drainSetCookies(): string[] {
  const store = storage.getStore();
  if (!store) return [];
  const out = store.setCookies.slice();
  store.setCookies.length = 0;
  return out;
}

function serialize(
  name: string,
  value: string,
  options: CookieOptions = {}
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path ?? "/"}`);
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (typeof options.maxAge === "number") parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  if (options.httpOnly) parts.push("HttpOnly");
  if (options.secure) parts.push("Secure");
  if (options.sameSite === "lax") parts.push("SameSite=Lax");
  else if (options.sameSite === "strict") parts.push("SameSite=Strict");
  else if (options.sameSite === "none") parts.push("SameSite=None");
  return parts.join("; ");
}

class CookieStore {
  private store: RequestStore;

  constructor(store: RequestStore) {
    this.store = store;
  }

  get(name: string): RequestCookie | undefined {
    return this.store.cookies.find((cookie) => cookie.name === name);
  }

  getAll(): RequestCookie[] {
    return this.store.cookies.map((cookie) => ({ ...cookie }));
  }

  has(name: string): boolean {
    return this.store.cookies.some((cookie) => cookie.name === name);
  }

  set(name: string, value: string, options?: CookieOptions): void {
    this.store.cookies = this.store.cookies.filter((cookie) => cookie.name !== name);
    this.store.cookies.push({ name, value });
    this.store.setCookies.push(serialize(name, value, options));
  }

  delete(name: string): void {
    this.set(name, "", { maxAge: 0, expires: new Date(0) });
  }
}

export async function cookies(): Promise<CookieStore> {
  const store = storage.getStore();
  if (!store) throw new Error("cookies() called outside a request scope");
  return new CookieStore(store);
}

export async function headers(): Promise<Headers> {
  throw new Error("headers() is not used by the ported route handlers");
}
