import express from "express";
import cors from "cors";

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "auth" });
});

const port = Number(process.env.PORT) || 5002;
app.listen(port, () => console.log("auth service on http://localhost:" + port));
