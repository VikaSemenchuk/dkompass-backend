import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { connectToDB } from "../db.ts";
import {
  Situation,
  Category,
  Group,
  Service,
  ServiceTranslation,
  GraphTranslation,
} from "#models";

const DATA_DIR = path.join(process.cwd(), "data");
const LANGS = ["uk", "en"] as const;

function readTranslation(file: string): any[] {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8"));
}

try {
  await connectToDB();

  const services = await Service.find({}, { pvogId: 1 }).lean();
  const serviceIds = new Map(services.map((s) => [s.pvogId, s._id]));

  const situationKeys = new Set(
    (await Situation.find({}, { key: 1 }).lean()).map((s) => s.key),
  );
  const categoryKeys = new Set(
    (await Category.find({}, { key: 1 }).lean()).map((c) => c.key),
  );

  const groupKeys = new Set(
    (await Group.find({}, { key: 1 }).lean()).map((g) => g.key),
  );

  let serviceSaved = 0;
  let graphSaved = 0;
  const skipped: string[] = [];

  for (const lang of LANGS) {
    for (const item of readTranslation(`translations_${lang}.json`)) {
      const serviceId = serviceIds.get(item.pvogId);

      if (!serviceId) {
        skipped.push(`service ${item.pvogId} (${lang})`);
        continue;
      }

      await ServiceTranslation.findOneAndUpdate(
        { serviceId, lang },
        {
          serviceId,
          lang,
          name: item.name,
          teaser: item.teaser,
          description: item.description,
          simple: item.simple,
          details: item.details ?? [],
          onlineServiceLinks: item.onlineServiceLinks ?? [],
          translatedAt: new Date(),
        },
        { upsert: true },
      );

      serviceSaved++;
    }

    for (const item of readTranslation(`graph_translations_${lang}.json`)) {
      const keys =
        item.entityType === "situation"
          ? situationKeys
          : item.entityType === "group"
            ? groupKeys
            : categoryKeys;

      if (!keys.has(item.key)) {
        skipped.push(`${item.entityType} ${item.key} (${lang})`);
        continue;
      }

      await GraphTranslation.findOneAndUpdate(
        { key: item.key, entityType: item.entityType, lang },
        {
          key: item.key,
          entityType: item.entityType,
          lang,
          name: item.name,
          description: item.description,
          translatedAt: new Date(),
        },
        { upsert: true },
      );

      graphSaved++;
    }
  }

  console.log(
    `Translations seed done: ${serviceSaved} service translations, ${graphSaved} graph translations`,
  );

  if (skipped.length > 0) {
    console.log(`Skipped (${skipped.length}):`);
    for (const line of skipped) console.log(`  - ${line}`);
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
