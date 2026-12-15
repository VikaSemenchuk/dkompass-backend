import express from "express";
import cors from "cors";
import { connectToDB } from "./db.ts";
import {
  accountRoutes,
  catalogRoutes,
  chatRoutes,
  flowRoutes,
  helpRoutes,
  profileRoutes,
  progressRoutes,
  searchRoutes,
} from "#routes";

const app = express();
// Behind Render's proxy: req.ip must be the real client address (used by the help chat limit).
app.set("trust proxy", 1);

const allowedOrigins = (process.env.CLIENT_URL ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(express.json());

app.use("/api", catalogRoutes);
app.use("/api", searchRoutes);
app.use("/api/progress", progressRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/account", accountRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/flows", flowRoutes);
app.use("/api/help", helpRoutes);

await connectToDB();

const port = Number(process.env.PORT) || 5001;
app.listen(port, () => console.log("API service on http://localhost:" + port));
