import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import type { Types } from "mongoose";
import { connectToDB } from "../db.ts";
import { Situation, Category, Service } from "#models";

const DATA_DIR = path.join(process.cwd(), "data");

function readAll(prefix: string): any[] {
  const files = fs
    .readdirSync(DATA_DIR)
    .filter((file) => file.startsWith(prefix) && file.endsWith(".json"));

  if (files.length === 0)
    throw new Error(`No files with prefix ${prefix} in data/`);

  return files.flatMap((file) =>
    JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8")),
  );
}

try {
  await connectToDB();

  const situationIds = new Map<string, Types.ObjectId>();

  for (const { id, ...rest } of readAll("l1_")) {
    const doc = await Situation.findOneAndUpdate(
      { key: id },
      { ...rest, key: id },
      { upsert: true, returnDocument: "after" },
    );

    if (!doc) throw new Error(`Situation ${id} was not saved`);

    situationIds.set(id, doc._id);
  }

  const categoryIds = new Map<string, Types.ObjectId>();

  for (const { id, parentId, ...rest } of readAll("l2_")) {
    const situationId = situationIds.get(parentId);

    if (!situationId)
      throw new Error(`No situation ${parentId} for category ${id}`);

    const doc = await Category.findOneAndUpdate(
      { key: id },
      { ...rest, key: id, situationId },
      { upsert: true, returnDocument: "after" },
    );

    if (!doc) throw new Error(`Category ${id} was not saved`);

    categoryIds.set(id, doc._id);
  }

  const fetchedAt = new Date();
  let serviceCount = 0;

  for (const { id, parentId, mayBeRelevant, ...rest } of readAll("l3_")) {
    const categoryId = categoryIds.get(parentId);

    if (!categoryId)
      throw new Error(`No category ${parentId} for service ${id}`);

    await Service.findOneAndUpdate(
      { pvogId: id },
      {
        ...rest,
        pvogId: id,
        categoryId,
        fetchedAt,
        mayBeRelevant: (mayBeRelevant ?? []).filter(
          (value: string) => !value.startsWith("{{"),
        ),
      },
      { upsert: true, returnDocument: "after" },
    );

    serviceCount++;
  }

  console.log(
    `Seed done: ${situationIds.size} situations, ${categoryIds.size} categories, ${serviceCount} services`,
  );
} catch (error) {
  console.error(error);
  process.exitCode = -1;
} finally {
  await mongoose.disconnect();
}
