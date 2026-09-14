// @vitest-environment node
import { expect, it } from "vitest";
import { POST } from "@/app/api/auth/signup-intent/route";

it("stores a short-lived HTTP-only role preference for same-origin Google signup", async () => {
  const response = await POST(new Request("https://vehigo.test/api/auth/signup-intent", { method: "POST", headers: { origin: "https://vehigo.test" }, body: JSON.stringify({ role: "partner" }) }));
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toContain("vehigo-signup-role=partner");
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
  expect(response.headers.get("set-cookie")).toContain("Secure");
  expect(response.headers.get("set-cookie")).toContain("Max-Age=600");
});

it("rejects cross-origin, malformed and privileged role requests", async () => {
  for (const [origin, body, status] of [["https://other.test", '{"role":"partner"}', 403], ["https://vehigo.test", '{"role":"admin"}', 400], ["https://vehigo.test", "{", 400]] as const) {
    const response = await POST(new Request("https://vehigo.test/api/auth/signup-intent", { method: "POST", headers: { origin }, body }));
    expect(response.status).toBe(status);
    expect(response.headers.get("set-cookie")).toBeNull();
  }
});
