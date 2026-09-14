import mongoose from "mongoose";
import { setServers } from "node:dns/promises";

function connectionFailure(error) {
  // Driver messages can contain connection strings. Log actionable diagnostics
  // without exposing the URI, username, or password in deployment logs.
  const message = String(error?.message || "");
  if (error?.code === 18 || /authentication failed|bad auth/i.test(message)) {
    return "MongoDB authentication failed. Check the database user's credentials in MONGODB_URI and URL-encode special characters in the username/password.";
  }
  if (/ENOTFOUND|querySrv|queryTxt|EAI_AGAIN/i.test(message)) {
    return "MongoDB DNS lookup failed. Check the cluster hostname and that the cluster is running. If your DNS resolver cannot resolve SRV/TXT records, set MONGODB_DNS_SERVERS to a reachable DNS server or use the Atlas non-SRV connection string.";
  }
  if (error?.name === "MongoParseError") {
    return "MONGODB_URI is invalid. Use the complete connection string from your database provider, without surrounding quotes.";
  }
  if (/ServerSelection|Network/i.test(error?.name || "")) {
    return "MongoDB is unreachable. Check the cluster is running and its network access rules allow this server. For Atlas on Render, add the service's Connect > Outbound IP ranges to Atlas Network Access. Also check MONGODB_URI and TLS connectivity.";
  }
  return "Database connection failed. Check MONGODB_URI, database credentials, and the database provider's network access settings.";
}

export async function connectDatabase({
  uri = process.env.MONGODB_URI,
  isRender = process.env.RENDER === "true",
  connect = mongoose.connect.bind(mongoose),
  dnsServers = process.env.MONGODB_DNS_SERVERS,
  setDnsServers = setServers,
} = {}) {
  const connectionUri = uri?.trim();
  if (!connectionUri) {
    throw new Error("MONGODB_URI is required. Set it in Render > Environment to the same hosted database URI (including database name) used by the frontend.");
  }
  if (!/^mongodb(?:\+srv)?:\/\//.test(connectionUri)) {
    throw new Error("MONGODB_URI must start with mongodb:// or mongodb+srv://, without surrounding quotes.");
  }
  const authority = connectionUri.split("//")[1].split(/[/?]/)[0].split("@").at(-1);
  if (isRender && authority.split(",").some((host) => /^(?:localhost\.?|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\]|\[::\])(?::\d+)?$/i.test(host))) {
    throw new Error("MONGODB_URI points to a local database. Render cannot reach MongoDB on your computer. Set MONGODB_URI to a hosted MongoDB database (for example, Atlas), using the same database as the frontend.");
  }
  if (connectionUri.startsWith("mongodb+srv://") && dnsServers?.trim()) {
    try {
      // Opt-in process DNS override for networks whose default resolver cannot
      // answer Atlas SRV/TXT queries. Never hardcode a resolver for deployments.
      setDnsServers(dnsServers.split(",").map((server) => server.trim()));
    } catch {
      throw new Error("MONGODB_DNS_SERVERS must be a comma-separated list of DNS server IP addresses.");
    }
  }
  try {
    // Allow the normal Mongoose selection window for cloud startup/failover.
    // Atlas URLs may omit the database; all app data belongs in vehigo.
    await connect(connectionUri, { dbName: "vehigo", serverSelectionTimeoutMS: 30000 });
  } catch (error) {
    throw new Error(connectionFailure(error), { cause: error });
  }
}
