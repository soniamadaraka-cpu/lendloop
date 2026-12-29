import { SignJWT, jwtVerify } from "jose";

/**
 * Messages between Convex and n8n travel as short-lived JWTs signed with
 * HMAC-SHA256. The data sits inside the token, so nothing unsigned is trusted.
 *
 * Each direction has its own secret, audience and purpose. A token for one
 * endpoint is therefore useless at another.
 */
const LIFETIME = "5m";

export const TO_N8N = "lendloop-n8n";
export const TO_CONVEX = "lendloop-convex";

function key(secret: string | undefined): Uint8Array {
  if (!secret || secret.length < 32) {
    throw new Error("Signing secret is missing or shorter than 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

export async function sign(
  secret: string | undefined,
  audience: string,
  purpose: string,
  data: Record<string, unknown>,
): Promise<string> {
  return await new SignJWT({ purpose, data })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(LIFETIME)
    .sign(key(secret));
}

/** Returns the signed data, or null if the token is wrong in any way. */
export async function verify(
  secret: string | undefined,
  audience: string,
  purpose: string,
  token: string,
): Promise<Record<string, unknown> | null> {
  const secretKey = key(secret);
  try {
    const { payload } = await jwtVerify(token, secretKey, {
      algorithms: ["HS256"],
      audience,
      maxTokenAge: LIFETIME,
      clockTolerance: 30,
      requiredClaims: ["exp", "iat"],
    });
    if (payload.purpose !== purpose) return null;
    const data = payload.data ?? {};
    return typeof data === "object" ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
