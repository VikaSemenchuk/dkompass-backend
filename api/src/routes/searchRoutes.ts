import { Router } from "express";
import { searchQuerySchema } from "#schemas";
import { searchServices } from "../search/serviceSearchIndex.ts";

export const searchRoutes = Router();

// GET /api/search?q=wohngeld&lang=uk
searchRoutes.get("/search", async (req, res) => {
  const parsed = searchQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    res
      .status(400)
      .json({ error: "Invalid search. q must be 2-80 characters; lang is de, en or uk." });
    return;
  }

  const { q, lang } = parsed.data;
  const results = await searchServices(q, lang);
  res.json({ lang, query: q, results });
});
