// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ connect: vi.fn(), setServers: vi.fn() }));
vi.mock("mongoose", () => ({ default: { connect: mocks.connect } }));
vi.mock("node:dns/promises", () => ({ setServers: mocks.setServers }));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  delete global.mongooseCache;
  vi.stubEnv("MONGODB_URI", "mongodb+srv://cluster.example/app");
  vi.stubEnv("MONGODB_DNS_SERVERS", " 192.0.2.1, 192.0.2.2 ");
});

afterEach(() => {
  delete global.mongooseCache;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("configures DNS before connecting and shares concurrent connections", async () => {
  const connection = {};
  mocks.connect.mockImplementation(async () => {
    expect(mocks.setServers).toHaveBeenCalledWith(["192.0.2.1", "192.0.2.2"]);
    return connection;
  });
  const { default: connectDb } = await import("@/lib/db");
  expect(await Promise.all([connectDb(), connectDb()])).toEqual([connection, connection]);
  expect(await connectDb()).toBe(connection);
  expect(mocks.connect).toHaveBeenCalledTimes(1);
  expect(mocks.setServers).toHaveBeenCalledTimes(1);
});

it.each([
  ["mongodb+srv://cluster.example/app", " "],
  ["mongodb://localhost/app", "192.0.2.1"],
])("keeps default DNS for %s with setting '%s'", async (uri, servers) => {
  vi.stubEnv("MONGODB_URI", uri);
  vi.stubEnv("MONGODB_DNS_SERVERS", servers);
  mocks.connect.mockResolvedValue({});
  const { default: connectDb } = await import("@/lib/db");
  await connectDb();
  expect(mocks.setServers).not.toHaveBeenCalled();
});

it.each([
  "mongodb+srv://cluster.example/",
  "mongodb+srv://cluster.example/?retryWrites=true&w=majority",
  "mongodb+srv://cluster.example/test?retryWrites=true&w=majority",
  "mongodb://localhost:27017/test",
  "mongodb://localhost:27017/vehigo",
])("always selects vehigo for %s", async (uri) => {
  vi.stubEnv("MONGODB_URI", uri);
  mocks.connect.mockResolvedValue({});
  const { default: connectDb } = await import("@/lib/db");
  await connectDb();
  expect(mocks.connect).toHaveBeenCalledWith(uri, expect.objectContaining({ dbName: "vehigo" }));
});

it("rejects invalid DNS configuration before connecting", async () => {
  mocks.setServers.mockImplementation(() => { throw new Error("invalid private setting"); });
  const { default: connectDb } = await import("@/lib/db");
  await expect(connectDb()).rejects.toThrow("MONGODB_DNS_SERVERS must be a comma-separated list of DNS server IP addresses.");
  expect(mocks.connect).not.toHaveBeenCalled();
});

it("allows a fresh connection after a failure without reconfiguring process DNS", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.connect.mockRejectedValueOnce(new Error("querySrv ETIMEOUT")).mockResolvedValueOnce({});
  const { default: connectDb } = await import("@/lib/db");
  await expect(connectDb()).rejects.toThrow("querySrv ETIMEOUT");
  await expect(connectDb()).resolves.toEqual({});
  expect(mocks.connect).toHaveBeenCalledTimes(2);
  expect(mocks.setServers).toHaveBeenCalledTimes(1);
});
