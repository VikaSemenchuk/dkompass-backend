import jwt from "jsonwebtoken";
import type { RequestHandler } from "express";
import { AuthError } from "#errors";
import { accessClaimsSchema } from "#schemas";

export const requireAccessToken: RequestHandler = (req, res, next) => {
  const token = req.get("Authorization")?.match(/^Bearer +(\S+)$/i)?.[1];
console.log(req)
  if (!token) {
    throw new AuthError(401, "Not logged in.");
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET!, {
      algorithms: ["HS256"],
      issuer: "dkompass-auth",
      audience: "dkompass-api",
    });
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new AuthError(401, "Access token has expired.");
    }
    throw new AuthError(401, "Access token is invalid.");
  }

  const claims = accessClaimsSchema.safeParse(payload);
  if (!claims.success) {
    throw new AuthError(401, "Access token is invalid.");
  }

  req.user = { id: claims.data.sub, role: claims.data.role };
  next();

  res.locals.userId = payload.sub;
  next();
};
