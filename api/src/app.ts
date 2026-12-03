import express from "express";
import cors from "cors";
import { connectToDB } from "./db.ts";
import { catalogRoutes } from "#routes";

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());

app.use("/api", catalogRoutes);

await connectToDB();

const port = Number(process.env.PORT) || 5001;
app.listen(port, () => console.log("API service on http://localhost:" + port));
