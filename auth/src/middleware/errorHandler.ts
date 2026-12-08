import mongoose from "mongoose";
import { ZodError } from "zod";

import type { ErrorRequestHandler } from "express";

import { HttpError, NotFoundError, AuthError } from "#errors";

const isDev = process.env.NODE_ENV === "development";

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (
    error instanceof NotFoundError ||
    error instanceof HttpError ||
    error instanceof AuthError
  ) {
    res.status(error.status).json({ message: error.message });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      message: error.issues.map((i) => i.message).join("; "),
    });
    return;
  }

  if (error instanceof mongoose.Error.CastError) {
    res.status(400).json({
      message: `Invalid ${error.path}: ${error.value}`,
    });
    return;
  }

  if (error instanceof mongoose.Error.ValidationError) {
    res.status(400).json({
      message: Object.values(error.errors)
        .map((e) => e.message)
        .join("; "),
    });
    return;
  }

  if (
    error instanceof mongoose.mongo.MongoServerError &&
    error.code === 11000
  ) {
    res
      .status(409)
      .json({ message: "Resource with such value already exists" });
    return;
  }

  if (error instanceof Error && "type" in error) {
    switch (error.type) {
      case "entity.parse.failed":
        res
          .status(400)
          .json({ message: "Request-Body received invalid JSON." });
        return;
      case "entity.too.large":
        res.status(413).json({ message: "Request-Body is too large." });
        return;
      case "charset.unsupported":
      case "encoding.unsupported":
        res.status(415).json({
          message: "Request-Body uses an unsupported encoding.",
        });
        return;
    }
  }

  const message =
    isDev && error instanceof Error ? error.message : "Internal Server Error";

  res.status(500).json({ message });
};
