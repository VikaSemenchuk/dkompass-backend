import express from "express";
import cors from "cors";
import { connectToDB } from "./db.ts";
import { catalogRoutes, progressRoutes } from "#routes";

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Client-Id"],
  }),
);
app.use(express.json());

app.use("/api", catalogRoutes);
app.use("/api/progress", progressRoutes);

await connectToDB();

const port = Number(process.env.PORT) || 5001;
app.listen(port, () => console.log("API service on http://localhost:" + port));
