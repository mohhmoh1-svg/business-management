import { randomBytes, createHash } from "node:crypto";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {

  if (process.env.NODE_ENV !== "development" || (process.env.OAUTH_SESSION_ENABLED?.trim() !== "true" && process.env.OAUTH_LOCAL_TEST?.trim() !== "true")) {
    return NextResponse.json(
      { error: "OAuth sessions disabled" },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" }
      }
    );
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
    "http://localhost:3004/auth/callback";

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
    secure: false,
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

  return response;

}
