import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { authRoutes } from "#routes";
import { errorHandler } from "#middleware";
import { connectToDB } from "./db.ts";

const app = express();

const allowedOrigins = (process.env.CLIENT_URL ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.set("trust proxy", 1);

app.use("/auth", authRoutes)

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "auth" });
});

app.use(errorHandler)

await connectToDB();

const port = Number(process.env.PORT) || 5002;
app.listen(port, () => console.log("auth service on http://localhost:" + port));
