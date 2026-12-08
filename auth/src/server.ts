import express from "express";
import cors from "cors";
import { authRoutes } from "#routes";
import { errorHandler } from "#middleware";
import { connectToDB } from "./db.ts";

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());
app.set("trust proxy", 1);

app.use("/auth", authRoutes)

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "auth" });
});

app.use(errorHandler)

await connectToDB();

const port = Number(process.env.PORT) || 5002;
app.listen(port, () => console.log("auth service on http://localhost:" + port));
