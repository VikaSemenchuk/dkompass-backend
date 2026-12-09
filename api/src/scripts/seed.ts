import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import type { Types } from "mongoose";
import { connectToDB } from "../db.ts";
import { Situation, Category, Group, Service } from "#models";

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

function readGroups(): any[] {
  const file = path.join(DATA_DIR, "groups.json");

  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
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

  const services = new Map<
    string,
    { data: Record<string, unknown>; categoryIds: Types.ObjectId[] }
  >();

  for (const { id, parentId, mayBeRelevant, ...rest } of readAll("l3_")) {
    const categoryId = categoryIds.get(parentId);

    if (!categoryId)
      throw new Error(`No category ${parentId} for service ${id}`);

    const existing = services.get(id);

    if (existing) {
      if (!existing.categoryIds.some((value) => value.equals(categoryId)))
        existing.categoryIds.push(categoryId);
      continue;
    }

    services.set(id, {
      data: {
        ...rest,
        pvogId: id,
        fetchedAt,
        mayBeRelevant: (mayBeRelevant ?? []).filter(
          (value: string) => !value.startsWith("{{"),
        ),
      },
      categoryIds: [categoryId],
    });
  }

  for (const [pvogId, { data, categoryIds: ids }] of services) {
    await Service.findOneAndUpdate(
      { pvogId },
      { $set: { ...data, categoryIds: ids }, $unset: { categoryId: "" } },
      { upsert: true },
    );
  }

  const groups = readGroups();
  const groupParents = new Map<string, string>(
    groups.map((group) => [group.key, group.parentKey]),
  );

  if (groupParents.size !== groups.length)
    throw new Error("Duplicate group key in groups.json");

  const findCategoryKey = (groupKey: string): string => {
    const visited = new Set<string>();
    let current = groupKey;

    while (groupParents.has(current)) {
      if (visited.has(current))
        throw new Error(`Group ${groupKey} is part of a parent loop`);
      visited.add(current);
      current = groupParents.get(current)!;
    }

    if (!categoryIds.has(current))
      throw new Error(
        `Group ${groupKey}: parent ${current} is not a group or a category`,
      );

    return current;
  };

  const usedInCategory = new Map<string, Set<string>>();

  for (const group of groups) {
    const categoryKey = findCategoryKey(group.key);
    const categoryId = categoryIds.get(categoryKey)!;
    const used = usedInCategory.get(categoryKey) ?? new Set<string>();

    for (const pvogId of group.serviceIds ?? []) {
      const service = services.get(pvogId);

      if (!service)
        throw new Error(`Group ${group.key}: unknown service ${pvogId}`);
      if (!service.categoryIds.some((value) => value.equals(categoryId)))
        throw new Error(
          `Group ${group.key}: service ${pvogId} is not in category ${categoryKey}`,
        );
      if (used.has(pvogId))
        throw new Error(
          `Service ${pvogId} is in two groups of category ${categoryKey}`,
        );

      used.add(pvogId);
    }

    usedInCategory.set(categoryKey, used);

    await Group.findOneAndUpdate({ key: group.key }, group, { upsert: true });
  }

  console.log(
    `Seed done: ${situationIds.size} situations, ${categoryIds.size} categories, ${services.size} services, ${groups.length} groups`,
  );
} catch (error) {
  console.error(error);
  process.exitCode = -1;
} finally {
  await mongoose.disconnect();
}
