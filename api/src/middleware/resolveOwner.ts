import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

export interface RequestOwner {
  id: string;
  type: "user";
  userId: string;
  role: string;
}

export interface OwnedRequest extends Request {
  owner?: RequestOwner;
}

export function resolveOwner(
  req: OwnedRequest,
  res: Response,
  next: NextFunction,
): void {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    res.status(500).json({ error: "Server authentication is not configured." });
    return;
  }

  const authHeader = req.header("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const payload = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      issuer: "dkompass-auth",
      audience: "dkompass-api",
    });

    if (
      typeof payload === "string" ||
      typeof payload.sub !== "string" ||
      !payload.sub
    ) {
      res.status(401).json({ error: "Invalid access token." });
      return;
    }

    const role = typeof payload.role === "string" ? payload.role : "user";
    req.owner = {
      id: `user:${payload.sub}`,
      type: "user",
      userId: payload.sub,
      role,
    };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired access token." });
  }
}
