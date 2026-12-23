export const TEAM_EMAIL_DOMAIN = "mattsmithrealestategroup.com";

interface VerifiedClaims {
  sub?: unknown;
  amr?: unknown;
}

interface AuthUserLike {
  id: string;
  email?: string | null;
  identities?: Array<{
    provider: string;
    identity_data?: Record<string, unknown> | null;
  }> | null;
}

/**
 * Returns the team email this person has proven they own, or null.
 *
 * Only a session that itself began with Google counts. Having Google linked to
 * the account is not enough: someone could register another person's address
 * with a password first, and keep that password after the owner links Google.
 *
 * `claims` must come from a token the server has already verified, and `user`
 * from the Auth admin API. Never pass anything the browser supplied.
 */
export function provenTeamEmail(claims: VerifiedClaims, user: AuthUserLike | null): string | null {
  if (!user || !user.id || claims.sub !== user.id) return null;

  const startedWithOAuth =
    Array.isArray(claims.amr) &&
    claims.amr.some((entry) => (typeof entry === "string" ? entry : entry?.method) === "oauth");
  if (!startedWithOAuth) return null;

  const email = user.email?.trim().toLowerCase();
  if (!email || email.split("@").length !== 2 || !email.endsWith(`@${TEAM_EMAIL_DOMAIN}`)) {
    return null;
  }

  const googleOwnsEmail = (user.identities ?? []).some(
    ({ provider, identity_data: data }) =>
      provider === "google" &&
      data?.email_verified === true &&
      typeof data.email === "string" &&
      data.email.trim().toLowerCase() === email,
  );
  return googleOwnsEmail ? email : null;
}
