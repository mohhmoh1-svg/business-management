import "server-only";

export const BUSINESS_LOCAL_ORIGIN = "http://localhost:3004";
export const BUSINESS_PRODUCTION_ORIGIN = "https://business-management-livid.vercel.app";

// Production deployments only; previews and arbitrary hosts cannot start OAuth.
export function getBusinessOAuthOrigin(): string | null {
  if (process.env.NODE_ENV === "development") return BUSINESS_LOCAL_ORIGIN;
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV === "production") {
    return BUSINESS_PRODUCTION_ORIGIN;
  }
  return null;
}

export function businessOAuthSessionsEnabled(): boolean {
  return getBusinessOAuthOrigin() !== null &&
    process.env.OAUTH_SESSION_ENABLED?.trim() === "true";
}

export function businessOAuthLocalTestEnabled(): boolean {
  return process.env.NODE_ENV === "development" &&
    process.env.OAUTH_LOCAL_TEST?.trim() === "true";
}
