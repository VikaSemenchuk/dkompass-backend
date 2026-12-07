import type { NextFunction, Request, Response } from "express";
import { clientIdHeaderSchema } from "#schemas";

export interface RequestOwner {
  id: string;
  type: "guest" | "user";
}

export interface OwnedRequest extends Request {
  owner?: RequestOwner;
}

/**
 * Resolves the current progress owner for the request.
 * Once auth/ JWT verification is enabled, verify Bearer/cookie JWT here first
 * (`owner = { id: `user:${sub}`, type: "user" }`) and fall back to X-Client-Id.
 */
export function resolveOwner(
  req: OwnedRequest,
  res: Response,
  next: NextFunction,
): void {
  const rawClientId = req.header("x-client-id");
  const parsed = clientIdHeaderSchema.safeParse(rawClientId);

  if (!parsed.success) {
    res
      .status(400)
      .json({ error: "Missing or invalid X-Client-Id header (UUID required)." });
    return;
  }

  req.owner = { id: `guest:${parsed.data}`, type: "guest" };
  next();
}
