import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.DB_NAME;

export const connectToDB = async (): Promise<void> => {
  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI is not defined in environment variables");
  }

  if (!DB_NAME) {
    throw new Error("DB_NAME is not defined in environment variables");
  }
  try {
    await mongoose.connect(MONGODB_URI, {
      dbName: DB_NAME,
    });
    console.log("Connected to DB successfully");
  } catch (error) {
    console.error("DB connection failed:", error);
    process.exit(1);
  }
};
