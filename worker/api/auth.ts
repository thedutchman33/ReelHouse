// ---------------------------------------------------------------------------
// /auth/callback — the PKCE / OTP landing route.
//
// On Next this was a route handler using `NextRequest.nextUrl` and
// `NextResponse.redirect`. The logic is the same; only the redirect is built
// with the standard Response API. Supabase's exchange happens through the shared
// server client, whose cookies are collected by the next/headers shim.
// ---------------------------------------------------------------------------
import { createClient } from "@/lib/supabase/server";
import type { Env } from "../index";

function redirect(location: string, status = 307): Response {
  return new Response(null, { status, headers: { Location: location } });
}

export async function handleAuth(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const nextParam = url.searchParams.get("next");
  // Only same-origin, absolute-path destinations are accepted.
  const next =
    nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
      ? nextParam
      : "/";

  const site = env.SITE_URL?.replace(/\/$/, "") || url.origin;
  const supabase = await createClient();
  if (!supabase) return redirect(`${site}/?auth=unconfigured`);

  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) return redirect(`${site}/login?error=link_expired`);
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type as "recovery" | "email" | "magiclink" | "signup",
      });
      if (error) return redirect(`${site}/login?error=link_expired`);
    }
  } catch {
    return redirect(`${site}/login?error=link_expired`);
  }

  return redirect(`${site}${next}`);
}
