import jwt from "jsonwebtoken";
import { env } from "../config/env";

export interface JwtPayload {
  userId: number;
  email: string;
  orgId?: string;
  role?: string;
  platformRole?: "PLATFORM_ADMIN" | "SUBSCRIBER" | "CRM_MEMBER";
  iat?: number;
  exp?: number;
}

export function signJwt(
  payload: JwtPayload,
  expiresIn: string = env.JWT_EXPIRES_IN,
): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: expiresIn as any });
}

export function verifyJwt(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_SECRET) as JwtPayload;
}

export function verifyJwtAllowExpired(token: string): JwtPayload {
  return jwt.verify(token, env.JWT_SECRET, {
    ignoreExpiration: true,
  }) as JwtPayload;
}
