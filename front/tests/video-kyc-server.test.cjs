/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const { afterEach, beforeEach, test } = require("node:test");
const ts = require("typescript");
const { Types } = require("mongoose");
const {
  AccessToken2,
  ServiceRtc,
  kRtcServiceType,
} = require("agora-token/src/AccessToken2");

// Load the real TypeScript modules with isolated auth/database dependencies.
function loadTypeScript(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, "..", relativePath);
  const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  const localRequire = createRequire(filename);
  const compiledModule = { exports: {} };
  const requireDependency = (id) =>
    Object.hasOwn(mocks, id) ? mocks[id] : localRequire(id);
  new Function("require", "module", "exports", compiled)(
    requireDependency,
    compiledModule,
    compiledModule.exports,
  );
  return compiledModule.exports;
}

const agora = loadTypeScript("src/lib/agora.ts", { "server-only": {} });
const APP_ID = "a".repeat(32);
const CERTIFICATE = "b".repeat(32);
const PARTNER_ID = new Types.ObjectId("507f1f77bcf86cd799439011");
const ADMIN_ID = new Types.ObjectId("507f1f77bcf86cd799439012");
const OTHER_PARTNER_ID = new Types.ObjectId("507f1f77bcf86cd799439013");
const ROOM_ID = `vehigo-kyc-${PARTNER_ID}-0123456789abcdef`;
let previousEnvironment;

beforeEach(() => {
  previousEnvironment = { ...process.env };
  process.env.AGORA_APP_ID = APP_ID;
  process.env.AGORA_APP_CERTIFICATE = CERTIFICATE;
});

afterEach(() => {
  process.env = previousEnvironment;
});

function parseToken(token) {
  const parsed = new AccessToken2("", "", 0, 0);
  assert.equal(parsed.from_string(token), true);
  return parsed;
}

function partner(overrides = {}) {
  return {
    _id: PARTNER_ID,
    email: "partner@example.test",
    name: "Test partner",
    role: "partner",
    partnerStatus: "approved",
    partnerOnboardingSteps: 4,
    videoKycStatus: "pending",
    videoKycRoomId: ROOM_ID,
    ...overrides,
  };
}

const admin = () => ({
  _id: ADMIN_ID,
  email: "admin@example.test",
  name: "Test reviewer",
  role: "admin",
});

function matches(document, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === "$or") return expected.some((item) => matches(document, item));
    const actual = document[key];
    if (expected && typeof expected === "object" && !expected.toHexString) {
      return Object.entries(expected).every(([operator, value]) => {
        if (operator === "$in") return value.includes(actual);
        if (operator === "$gte") return actual >= value;
        if (operator === "$lt") return actual < value;
        if (operator === "$exists") return (actual !== undefined) === value;
        throw new Error(`Unsupported mock query operator ${operator}`);
      });
    }
    return expected == null
      ? actual == null
      : String(actual) === String(expected);
  });
}

function query(document) {
  const result = document ? { ...document } : null;
  return {
    select() {
      return this;
    },
    lean() {
      return Promise.resolve(result);
    },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };
}

function createServer({
  users = [partner()],
  email = users[0]?.email,
  beforeUpdate,
} = {}) {
  const updates = [];
  const model = {
    findOne(filter) {
      return query(users.find((user) => matches(user, filter)));
    },
    findById(id) {
      return query(users.find((user) => user._id.equals(id)));
    },
    findOneAndUpdate(filter, update) {
      beforeUpdate?.(users, filter, update);
      updates.push({ filter, update });
      const document = users.find((user) => matches(user, filter));
      if (!document) return query(null);
      Object.assign(document, update.$set);
      for (const [key, value] of Object.entries(update.$max ?? {})) {
        document[key] = Math.max(document[key] ?? 0, value);
      }
      for (const key of Object.keys(update.$unset ?? {})) delete document[key];
      return query(document);
    },
  };
  const status = loadTypeScript("src/features/video-kyc/server/status.ts", {
    "server-only": {},
    "@/models/user.model": model,
  });
  const route = loadTypeScript("src/app/api/video-kyc/session/route.ts", {
    "@/auth": { auth: async () => (email ? { user: { email } } : null) },
    "@/features/video-kyc/server/status": status,
    "@/lib/agora": agora,
    "@/lib/db": async () => {},
    "@/models/user.model": model,
  });
  return {
    users,
    updates,
    get: (params = "") =>
      route.GET({
        nextUrl: new URL(`http://localhost/api/video-kyc/session${params}`),
      }),
    post: (body) => route.POST({ json: async () => body }),
  };
}

test("Agora tokens are signed, bound to the room and string account, and expire in ten minutes", () => {
  const userId = `partner-${PARTNER_ID}`;
  const credentials = agora.createAgoraToken(ROOM_ID, userId);
  const parsed = parseToken(credentials.token);
  assert.equal(parsed.verifySignature(CERTIFICATE), true);
  assert.equal(parsed.verifySignature("c".repeat(32)), false);
  assert.equal(parsed.appId.toString(), APP_ID);
  assert.equal(parsed.expire, 600);
  assert.ok(Math.abs(credentials.expiresAt - parsed.issueTs - 600) <= 1);
  const rtc = parsed.getServices(kRtcServiceType)[0];
  assert.equal(rtc.__channel_name.toString(), ROOM_ID);
  assert.equal(rtc.__uid.toString(), userId);
  for (const privilege of [
    ServiceRtc.kPrivilegeJoinChannel,
    ServiceRtc.kPrivilegePublishAudioStream,
    ServiceRtc.kPrivilegePublishVideoStream,
    ServiceRtc.kPrivilegePublishDataStream,
  ])
    assert.equal(rtc.__privileges[privilege], 600);
  assert.equal("appCertificate" in credentials, false);
});

test("missing or malformed server config is rejected without accepting public env fallbacks", () => {
  delete process.env.AGORA_APP_CERTIFICATE;
  process.env.NEXT_PUBLIC_AGORA_APP_CERTIFICATE = CERTIFICATE;
  assert.throws(
    () => agora.createAgoraToken(ROOM_ID, "partner-1"),
    agora.AgoraConfigurationError,
  );
  process.env.AGORA_APP_CERTIFICATE = "invalid-certificate";
  assert.throws(
    () => agora.createAgoraToken(ROOM_ID, "partner-1"),
    agora.AgoraConfigurationError,
  );
  process.env.AGORA_APP_CERTIFICATE = CERTIFICATE;
  process.env.AGORA_APP_ID = "12345";
  assert.throws(
    () => agora.createAgoraToken(ROOM_ID, "partner-1"),
    agora.AgoraConfigurationError,
  );
});

test("new verification rooms are unique and within Agora channel limits", () => {
  const first = agora.createVideoKycRoomId(String(PARTNER_ID));
  assert.notEqual(first, agora.createVideoKycRoomId(String(PARTNER_ID)));
  assert.ok(Buffer.byteLength(first) < 64);
  assert.match(first, /^vehigo-kyc-[a-f0-9]{24}-[a-f0-9]{16}$/);
});

test("unauthenticated users and ordinary users cannot obtain video credentials", async () => {
  assert.equal((await createServer({ email: null }).get()).status, 401);
  const server = createServer({ users: [partner({ role: "user" })] });
  assert.equal((await server.get()).status, 403);
});

test("partners can access only their own call even when they submit another partner ID", async () => {
  const server = createServer({
    users: [
      partner(),
      partner({
        _id: OTHER_PARTNER_ID,
        email: "other@example.test",
        videoKycRoomId: "another-private-room",
      }),
    ],
  });
  const response = await server.get(`?partnerId=${OTHER_PARTNER_ID}`);
  const session = await response.json();
  assert.equal(response.status, 200);
  assert.equal(session.partner.id, String(PARTNER_ID));
  assert.equal(session.call.roomId, ROOM_ID);
  assert.equal(session.call.userId, `partner-${PARTNER_ID}`);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
});

test("admins need a valid partner and receive an individual account in the same room", async () => {
  const server = createServer({ users: [admin(), partner()] });
  assert.equal((await server.get()).status, 400);
  assert.equal((await server.get("?partnerId=invalid")).status, 400);
  assert.equal((await server.get(`?partnerId=${ADMIN_ID}`)).status, 404);
  const response = await server.get(`?partnerId=${PARTNER_ID}`);
  const session = await response.json();
  assert.equal(response.status, 200);
  assert.equal(session.requesterRole, "admin");
  assert.equal(session.call.roomId, ROOM_ID);
  assert.equal(session.call.userId, `admin-${ADMIN_ID}`);
});

test("status polling requires no credentials or room creation when Agora is unconfigured", async () => {
  delete process.env.AGORA_APP_ID;
  delete process.env.AGORA_APP_CERTIFICATE;
  const server = createServer({
    users: [partner({ videoKycRoomId: undefined })],
  });
  const response = await server.get("?credentials=false");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).call, null);
  assert.equal(server.updates.length, 0);
});

test("bad Agora config returns a generic 503 with no certificate in its response or log", async (context) => {
  process.env.AGORA_APP_CERTIFICATE = "private-malformed-certificate";
  const log = context.mock.method(console, "error", () => {});
  const response = await createServer().get();
  assert.equal(response.status, 503);
  assert.equal(
    (await response.json()).message,
    "Video verification is temporarily unavailable",
  );
  assert.equal(
    JSON.stringify(log.mock.calls).includes(process.env.AGORA_APP_CERTIFICATE),
    false,
  );
});

test("approved, rejected, and not-required sessions never issue credentials", async () => {
  delete process.env.AGORA_APP_CERTIFICATE;
  for (const videoKycStatus of ["approved", "rejected", "not_required"]) {
    const server = createServer({
      users: [partner({ videoKycStatus, partnerOnboardingSteps: 5 })],
    });
    const response = await server.get();
    assert.equal(response.status, 200);
    assert.equal((await response.json()).call, null);
    assert.equal((await server.post({ action: "start" })).status, 409);
  }
});

test("unapproved and incomplete partners cannot obtain credentials, start, or bypass approval by retrying", async () => {
  for (const overrides of [
    { partnerStatus: "pending" },
    { partnerStatus: "rejected" },
    { partnerOnboardingSteps: 2 },
  ]) {
    const server = createServer({ users: [partner(overrides)] });
    assert.equal((await (await server.get()).json()).call, null);
    assert.equal((await server.post({ action: "start" })).status, 409);
    server.users[0].videoKycStatus = "rejected";
    assert.equal((await server.post({ action: "retry" })).status, 409);
    assert.equal(
      server.users[0].partnerStatus,
      overrides.partnerStatus ?? "approved",
    );
  }
});

test("legacy approved applications advance to step four and retain their existing room", async () => {
  const server = createServer({
    users: [
      partner({
        partnerOnboardingSteps: 3,
        videoKycStatus: "not_required",
      }),
    ],
  });
  const response = await server.get();
  const session = await response.json();
  assert.equal(response.status, 200);
  assert.equal(session.status, "pending");
  assert.equal(session.call.roomId, ROOM_ID);
  assert.equal(server.users[0].partnerOnboardingSteps, 4);
  assert.equal((await server.post({ action: "start" })).status, 200);
  assert.equal(server.users[0].videoKycStatus, "in_progress");
});

test("normalization does not reopen a verification completed by a concurrent review", async () => {
  const server = createServer({
    users: [partner({ videoKycStatus: "not_required" })],
    beforeUpdate(users) {
      users[0].videoKycStatus = "approved";
      users[0].partnerOnboardingSteps = 5;
    },
  });
  const response = await server.get();
  const session = await response.json();
  assert.equal(response.status, 200);
  assert.equal(session.status, "approved");
  assert.equal(session.call, null);
});

test("a newly assigned room remains stable across partner and admin credential refreshes", async () => {
  const users = [partner({ videoKycRoomId: undefined }), admin()];
  const partnerServer = createServer({ users });
  const first = await (await partnerServer.get()).json();
  const second = await (await partnerServer.get()).json();
  const adminServer = createServer({ users, email: "admin@example.test" });
  const reviewer = await (
    await adminServer.get(`?partnerId=${PARTNER_ID}`)
  ).json();
  assert.equal(first.call.roomId, second.call.roomId);
  assert.equal(first.call.roomId, reviewer.call.roomId);
  assert.notEqual(first.call.userId, reviewer.call.userId);
});

test("retry rotates rejected session rooms and is restricted to the partner", async () => {
  const users = [
    partner({
      videoKycStatus: "rejected",
      videoKycRejectionReason: "Try again",
    }),
    admin(),
  ];
  const reviewer = createServer({ users, email: "admin@example.test" });
  assert.equal(
    (await reviewer.post({ action: "retry", partnerId: String(PARTNER_ID) }))
      .status,
    403,
  );
  const server = createServer({ users });
  assert.equal((await server.post({ action: "retry" })).status, 200);
  assert.notEqual(users[0].videoKycRoomId, ROOM_ID);
  assert.equal(users[0].videoKycStatus, "pending");
  assert.equal(users[0].videoKycRejectionReason, undefined);
  assert.equal((await server.post({ action: "retry" })).status, 409);
});

test("null, primitive, array, and unsupported action bodies produce 400 responses", async () => {
  const server = createServer();
  for (const body of [
    null,
    undefined,
    false,
    0,
    "start",
    [],
    {},
    { action: "approve" },
  ]) {
    assert.equal((await server.post(body)).status, 400);
  }
});
