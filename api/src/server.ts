import express from "express";
import cors from "cors";

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());

const port = Number(process.env.PORT) || 5001;
app.listen(port, () => console.log("API service on http://localhost:" + port));
