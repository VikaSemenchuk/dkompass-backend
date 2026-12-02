import express from "express";
import cors from "cors";
import { connectToDB } from "./db.ts";
const app = express();

app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());

try {
  await connectToDB();
  console.log("Connected to DB successfully");
} catch (error) {
  console.error("DB connection failed:", error);
  process.exit(1);
}

const port = Number(process.env.PORT) || 5001;
app.listen(port, () => console.log("API service on http://localhost:" + port));
