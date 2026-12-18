"use server";

import { createClient } from "../lib/supabase-server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getBusinessOAuthOrigin, BUSINESS_PRODUCTION_ORIGIN } from "../lib/oauth-origin";

import {
  SESSION_COOKIE,
  prepareGlobalLogout,
  deleteOAuthCookies
} from "../lib/oauth-session";

export async function logout() {

  const cookieStore = await cookies();

  const hasOAuthSession =
    cookieStore.has(SESSION_COOKIE);

  let destination = "/login";

  if (hasOAuthSession) {

    let token: string | null = null;

    try {
      token = await prepareGlobalLogout();
    } catch {
      token = null;
    }

    let completed = false;

    try {
      completed = await deleteOAuthCookies();
    } catch {
      completed = false;
    }

    if (token) {

      const origin =
        "https://family-association-gamma.vercel.app";

      const environment = getBusinessOAuthOrigin() === BUSINESS_PRODUCTION_ORIGIN
        ? "production" : "local";

      destination =
        origin + "/oauth/logout#client=business&intent=" + token + "&environment=" + environment;

    } else {

      destination = completed
        ? "/login"
        : "/login?logout=global-incomplete";

    }

  } else {

    const supabase = await createClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error && error.name !== "AuthSessionMissingError") {
      throw new Error("تعذر تسجيل الخروج");
    }
  }

  redirect(destination);
}