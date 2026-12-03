import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import type { Types } from "mongoose";
import { connectToDB } from "../db.ts";
import { Situation, Category } from "#models";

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

  let categoriesCount = 0;

  for (const { id, parentId, ...rest } of readAll("l2_")) {
    const situationId = situationIds.get(parentId);

    if (!situationId)
      throw new Error(`No situation ${parentId} for category ${id}`);

    await Category.findOneAndUpdate(
      { key: id },
      { ...rest, key: id, situationId },
      { upsert: true, returnDocument: "after" },
    );

    categoriesCount++;
  }
  console.log(
    `Seed done: ${situationIds.size} situations, ${categoriesCount} categories`,
  );
} catch (error) {
  console.error(error);
  process.exitCode = -1;
} finally {
  await mongoose.disconnect();
}
