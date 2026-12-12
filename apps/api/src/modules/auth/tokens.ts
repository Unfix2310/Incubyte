import { jwtVerify, SignJWT } from 'jose';
import type { AppConfig } from '../../config/env.js';

export function sessionCookieName(nodeEnv: AppConfig['NODE_ENV']): string {
  // SPEC §9: __Host- prefix requires HTTPS in production
  return nodeEnv === 'production' ? '__Host-tc_session' : 'tc_session';
}

export async function signSessionToken(
  userId: string,
  config: AppConfig,
  now: Date,
): Promise<string> {
  const secret = new TextEncoder().encode(config.JWT_SECRET);
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + config.SESSION_TTL_HOURS * 3600;
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(secret);
}

export async function verifySessionToken(
  token: string,
  config: AppConfig,
  now: Date,
): Promise<{ sub: string }> {
  const secret = new TextEncoder().encode(config.JWT_SECRET);
  const { payload } = await jwtVerify(token, secret, {
    algorithms: ['HS256'],
    currentDate: now,
  });
  if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
    throw new Error('Missing token subject');
  }
  return { sub: payload.sub };
}
