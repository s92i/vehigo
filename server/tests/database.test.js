import assert from "node:assert/strict";
import { test } from "node:test";
import { connectDatabase } from "../database.js";

test("rejects missing, quoted, and local Render database settings before connecting", async () => {
  const connect = () => assert.fail("Invalid deployment settings must not connect");
  for (const uri of ["", "   ", '"mongodb://example.com/app"']) {
    await assert.rejects(connectDatabase({ uri, connect }), /MONGODB_URI/);
  }
  for (const host of ["localhost", "localhost.", "127.0.0.1", "0.0.0.0", "[::1]", "remote.example,localhost:27017"]) {
    await assert.rejects(connectDatabase({ uri: `mongodb://${host}/app`, isRender: true, connect }), /local database/);
  }
});

test("allows local development and hosted databases with a cloud startup timeout", async () => {
  for (const [uri, isRender] of [["mongodb://localhost/app", false], ["mongodb+srv://user:password@cluster.example/app", true]]) {
    let called = false;
    await connectDatabase({ uri: ` ${uri} `, isRender, connect: async (value, options) => {
      called = true;
      assert.equal(value, uri);
      assert.equal(options.serverSelectionTimeoutMS, 30000);
    } });
    assert.ok(called);
  }
});

test("reports actionable connection failures without credentials", async () => {
  const uri = "mongodb+srv://private-user:private-password@cluster.example/app";
  for (const [name, code, message, expected] of [
    ["MongoServerError", 18, "bad auth", /authentication failed/],
    ["Error", undefined, "querySrv ENOTFOUND", /DNS lookup failed/],
    ["MongoParseError", undefined, "invalid URI", /MONGODB_URI is invalid/],
    ["MongooseServerSelectionError", undefined, "timed out", /Outbound IP ranges/],
    ["Error", undefined, "unknown error", /Database connection failed/],
  ]) {
    const cause = Object.assign(new Error(`${message}: ${uri}`), { name, code });
    await assert.rejects(connectDatabase({ uri, connect: async () => { throw cause; } }), (error) => {
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /private-user|private-password|cluster\.example/);
      assert.equal(error.cause, cause);
      return true;
    });
  }
});
