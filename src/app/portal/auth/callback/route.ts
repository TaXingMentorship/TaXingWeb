import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safePortalNextPath } from "@/lib/portal/safeNextPath";

const EMAIL_OTP_TYPES: EmailOtpType[] = [
  "recovery",
  "invite",
  "signup",
  "magiclink",
  "email",
  "email_change",
];

/** Where each token-hash link type goes when the link carries no `next`. */
function tokenHashFallback(type: EmailOtpType) {
  switch (type) {
    case "recovery":
      return "/portal/password/update";
    case "invite":
    case "signup":
      return "/portal/password/setup";
    default:
      return "/portal";
  }
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const rawType = url.searchParams.get("type");
  const otpType = EMAIL_OTP_TYPES.includes(rawType as EmailOtpType)
    ? (rawType as EmailOtpType)
    : null;
  const next = url.searchParams.get("next");
  const isPasswordReset =
    rawType === "recovery" ||
    (next?.startsWith("/portal/password/update") ?? false);

  const redirectTo = (fallback: string) =>
    NextResponse.redirect(
      new URL(safePortalNextPath(next, url.origin, fallback), url.origin),
    );

  // Token-hash links (see the Supabase email templates) do not depend on the
  // PKCE verifier cookie, so they also work when the link is opened in a
  // different browser or in-app webview than the one that requested it.
  if (tokenHash) {
    if (otpType) {
      const supabase = await createClient();
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      });

      if (!error) return redirectTo(tokenHashFallback(otpType));
    } else {
      // A broken email template is otherwise silent. Never log the token.
      console.warn(
        `[auth/callback] token_hash link with missing or unknown type: ${JSON.stringify(rawType)}`,
      );
    }
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) return redirectTo("/portal/password/setup");
  }

  // Expired / already-used / cross-browser links all end up here. A reset link
  // goes back to the forgot-password page so the user can request a new one.
  const failedUrl = new URL(
    isPasswordReset ? "/portal/password/forgot" : "/portal/login",
    url.origin,
  );
  failedUrl.searchParams.set(
    "error",
    isPasswordReset ? "link_invalid" : "auth_callback",
  );
  return NextResponse.redirect(failedUrl);
}
