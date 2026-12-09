import type { Response } from "express";
import type { Types } from "mongoose";
import { randomBytes } from "node:crypto";
import { RefreshToken } from "#models";
import { hashToken } from "./tokens.ts";

export const REFRESH_COOKIE_NAME = "dkompass_refresh";

const REFRESH_DAYS = 7;
const REFRESH_TTL_MS = REFRESH_DAYS * 24 * 60 * 60 * 1000;

const isProduction = process.env.NODE_ENV === "production";

const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? ("none" as const) : ("lax" as const),
  path: "/auth", 
};

//----------issueRefreshToken-------------

export async function issueRefreshToken(res: Response, userId: Types.ObjectId) {
  const token = randomBytes(32).toString("hex");

  await RefreshToken.create({
    userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });

  res.cookie(REFRESH_COOKIE_NAME, token, { ...cookieOptions, maxAge: REFRESH_TTL_MS });
}

//----------clearRefreshCookie-------------

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions);
}
