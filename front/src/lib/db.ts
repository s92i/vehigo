import mongoose from "mongoose";
import { setServers } from "node:dns/promises";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("MONGODB_URI is missing. Add it to the .env.local file.");
}

interface MongooseCache {
  connection: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongooseCache ?? {
  connection: null,
  promise: null,
};

global.mongooseCache = cached;
let dnsConfigured = false;

export default async function connectDb(): Promise<typeof mongoose> {
  if (cached.connection) {
    return cached.connection;
  }

  if (!cached.promise) {
    const dnsServers = process.env.MONGODB_DNS_SERVERS;
    if (!dnsConfigured && MONGODB_URI!.trim().startsWith("mongodb+srv://") && dnsServers?.trim()) {
      try {
        // This opt-in override applies to Node's process-wide DNS resolver.
        setServers(dnsServers.split(",").map((server) => server.trim()));
        dnsConfigured = true;
      } catch {
        throw new Error("MONGODB_DNS_SERVERS must be a comma-separated list of DNS server IP addresses.");
      }
    }
    cached.promise = mongoose.connect(MONGODB_URI!, {
      // Atlas URLs may omit the database; match the socket server explicitly.
      dbName: "vehigo",
      bufferCommands: false,
      serverSelectionTimeoutMS: 10000,
    });
  }

  try {
    cached.connection = await cached.promise;

    return cached.connection;
  } catch (error) {
    cached.promise = null;
    cached.connection = null;

    console.error("MongoDB connection failed:", error);
    throw error;
  }
}
