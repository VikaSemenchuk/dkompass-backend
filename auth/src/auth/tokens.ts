import type { Types } from "mongoose";
import jwt from "jsonwebtoken";
import { createHash } from "node:crypto";

const ACCESS_TOKEN_SECONDS = 15 * 60;

export function hashToken(token: string) {
    return createHash("sha256").update(token).digest("hex")
}

export async function createToken(user: {
  _id: Types.ObjectId;
  role: string;
}) {
  const accessToken = jwt.sign({ role: user.role }, process.env.JWT_SECRET!, {
    subject: user._id.toHexString(),
    expiresIn: ACCESS_TOKEN_SECONDS,
    algorithm: "HS256",
    issuer: "dkompass-auth",
    audience: "dkompass-api",
  });

  return { accessToken };
}
