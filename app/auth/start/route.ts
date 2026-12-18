import { randomBytes, createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getBusinessOAuthOrigin, businessOAuthSessionsEnabled, businessOAuthLocalTestEnabled } from "../../../lib/oauth-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {

  const origin = getBusinessOAuthOrigin();
  if (!origin || (!businessOAuthSessionsEnabled() && !businessOAuthLocalTestEnabled())) {
    return NextResponse.json(
      { error: "OAuth sessions disabled" },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" }
      }
    );
  }

  if (request.nextUrl.origin !== origin) {
    return NextResponse.json({ error: "Unexpected OAuth origin" }, {
      status: 400, headers: { "Cache-Control": "no-store" }
    });
  }

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();

  const clientId =
    process.env.OAUTH_CLIENT_ID?.trim();

  if (!supabaseUrl || clientId !== "1ad6c86a-c033-4467-82f1-f4e76325c9cf") {
    return NextResponse.json(
      { error: "OAuth configuration missing" },
      { status: 500 }
    );
  }

  const redirectUri =
    new URL("/auth/callback", origin).href;

  const state =
    randomBytes(32).toString("base64url");

  const verifier =
    randomBytes(64).toString("base64url");

  const challenge = createHash("sha256")
    .update(verifier)
    .digest("base64url");

  const url = new URL(
    "/auth/v1/oauth/authorize",
    supabaseUrl
  );

  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");

  const response = NextResponse.redirect(url);

  const cookieOptions = {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax" as const,
    path: "/auth/callback",
    maxAge: 600,
  };

  response.cookies.set(
    "business_oauth_state",
    state,
    cookieOptions
  );

  response.cookies.set(
    "business_oauth_verifier",
    verifier,
    cookieOptions
  );

  response.headers.set(
    "Cache-Control",
    "no-store"
  );

  response.headers.set("Referrer-Policy", "no-referrer");
  return response;

}
