import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { connectToDB } from "../db.ts";
import { Flow, Service } from "#models";

type Step = {
  id: string;
  kind: "question" | "action" | "end";
  serviceId?: string;
  sourceUrls?: string[];
  verifiedAt?: string;
  next?: { to: string }[];
};
type FlowFile = { key: string; startStepId: string; steps: Step[] };

try {
  await connectToDB();

  const flows: FlowFile[] = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "data", "flows.json"), "utf8"),
  );

  for (const flow of flows) {
    const ids = new Set(flow.steps.map((step) => step.id));
    if (ids.size !== flow.steps.length)
      throw new Error(`Flow ${flow.key}: duplicate step id`);
    if (!ids.has(flow.startStepId))
      throw new Error(`Flow ${flow.key}: unknown start step ${flow.startStepId}`);

    for (const step of flow.steps) {
      for (const option of step.next ?? []) {
        if (!ids.has(option.to))
          throw new Error(`Flow ${flow.key}, step ${step.id}: unknown next step ${option.to}`);
      }
      if (step.kind !== "end" && (step.next ?? []).length === 0)
        throw new Error(`Flow ${flow.key}, step ${step.id}: no next step`);
      if (step.serviceId) {
        if (!(await Service.exists({ pvogId: step.serviceId })))
          throw new Error(`Flow ${flow.key}, step ${step.id}: unknown service ${step.serviceId}`);
        if (!step.verifiedAt || !(step.sourceUrls ?? []).length)
          throw new Error(`Flow ${flow.key}, step ${step.id}: sourceUrls and verifiedAt are required`);
      }
    }

    await Flow.findOneAndUpdate({ key: flow.key }, flow, { upsert: true });
  }

  console.log(`Seed flows done: ${flows.length} flows`);
} catch (error) {
  console.error(error);
  process.exitCode = -1;
} finally {
  await mongoose.disconnect();
}
