import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const EMAIL_OTP_TYPES: EmailOtpType[] = [
  "recovery",
  "invite",
  "signup",
  "magiclink",
  "email",
  "email_change",
];

function safeNextPath(value: string | null, fallback = "/portal") {
  return value?.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("\\")
    ? value
    : fallback;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const otpType = url.searchParams.get("type") as EmailOtpType | null;
  const next = url.searchParams.get("next");
  const isPasswordReset =
    otpType === "recovery" ||
    (next?.startsWith("/portal/password/update") ?? false);

  // Token-hash links (see the Supabase email templates) do not depend on the
  // PKCE verifier cookie, so they also work when the link is opened in a
  // different browser or in-app webview than the one that requested it.
  if (tokenHash && otpType && EMAIL_OTP_TYPES.includes(otpType)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });

    if (!error) {
      const fallback =
        otpType === "recovery" ? "/portal/password/update" : "/portal";
      return NextResponse.redirect(
        new URL(safeNextPath(next, fallback), url.origin),
      );
    }
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      const destination = new URL(
        safeNextPath(url.searchParams.get("next"), "/portal/password/setup"),
        url.origin,
      );
      return NextResponse.redirect(
        destination.origin === url.origin
          ? destination
          : new URL("/portal", url.origin),
      );
    }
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
