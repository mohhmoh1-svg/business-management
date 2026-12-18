import { NextRequest, NextResponse } from "next/server";
import { completeLogoutIntent } from "../../../lib/oauth-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV !== "development" || request.nextUrl.origin !== "http://localhost:3004") {
    return NextResponse.json({ error: "Business OAuth local only" }, {
      status: 503, headers: { "Cache-Control": "no-store" }
    });
  }

  const sessionId =
    request.cookies.get("business_logout_session")?.value;

  const token =
    request.cookies.get("business_logout_intent")?.value;

  let completed = false;

  try {

    if (
      sessionId &&
      token &&
      /^[0-9a-f]{64}$/.test(sessionId) &&
      /^[0-9a-f]{64}$/.test(token)
    ) {
      completed = await completeLogoutIntent(
        sessionId,
        token
      );
    }

  } catch {
    completed = false;
  }

  const origin =
    "http://localhost:3004";

  const destination = completed
    ? "/login?logout=global-completed"
    : "/login?logout=global-incomplete";

  const response = NextResponse.redirect(
    new URL(destination, origin)
  );

  for (const name of [
    "business_logout_session",
    "business_logout_intent"
  ]) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: 0
    });
  }

  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");

  return response;
}