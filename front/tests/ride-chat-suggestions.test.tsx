// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateSuggestions, parseSuggestions, quickReplies } from "@/features/rides/chat-suggestions";
import type { IRide } from "@/models/ride.model";

const ride = {
  status: "accepted", pickupLabel: "Central station", dropLabel: "City park", vehicleType: "car",
  contact: "private-phone", stripeSessionId: "private-payment-id",
  chatMessages: [{ id: "one", role: "user", text: "Which entrance should I use?", createdAt: new Date() }],
} as IRide;
const replies = ["Which entrance are you near?", "Could you share a nearby landmark?", "Let’s confirm the pickup point here."];
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("Gemini ride replies", () => {
  it("uses the server key and saved conversation without sending account or payment details", async () => {
    vi.stubEnv("GEMINI_API_KEY", "server-only-key");
    const fetcher = vi.fn().mockResolvedValue(Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ suggestions: replies }) }] } }] }));
    vi.stubGlobal("fetch", fetcher);
    expect(await generateSuggestions(ride, "partner")).toEqual({ source: "gemini", suggestions: replies });
    const [url, options] = fetcher.mock.calls[0];
    expect(url).not.toContain("server-only-key");
    expect(options.headers["x-goog-api-key"]).toBe("server-only-key");
    expect(options.body).not.toMatch(/private-phone|private-payment-id|server-only-key/);
    const body = JSON.parse(options.body);
    expect(body.systemInstruction.parts[0].text).toContain("driver writing to the rider");
    expect(JSON.parse(body.contents[0].parts[0].text).messages[0]).toEqual({ speaker: "other", text: "Which entrance should I use?" });
    expect(body.systemInstruction.parts[0].text).toContain("Do not invent an ETA");
  });
  it.each([429, 403, 500])("keeps quick replies available on provider HTTP %s", async status => {
    vi.stubEnv("GEMINI_API_KEY", "server-only-key");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("provider-private-error", { status })));
    expect(await generateSuggestions(ride, "user")).toEqual(quickReplies("user"));
    expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining("provider-private-error"));
  });
  it("falls back on a timeout or malformed response", async () => {
    vi.stubEnv("GEMINI_API_KEY", "server-only-key");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetcher = vi.fn().mockRejectedValueOnce(new DOMException("Timeout", "TimeoutError"))
      .mockResolvedValueOnce(Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "not JSON" }] } }] }));
    vi.stubGlobal("fetch", fetcher);
    expect((await generateSuggestions(ride, "partner")).source).toBe("fallback");
    expect((await generateSuggestions(ride, "partner")).source).toBe("fallback");
  });
  it("does not call the provider without a key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    expect((await generateSuggestions(ride, "user")).source).toBe("fallback");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([null, { suggestions: ["one"] }, { suggestions: ["Same", " same ", "other"] }, { suggestions: ["", "two", "three"] }, { suggestions: ["a".repeat(181), "two", "three"] }, { suggestions: [12, "two", "three"] }])("rejects unusable suggestions: %j", value => {
    expect(() => parseSuggestions(value)).toThrow();
  });
});

it.skipIf(process.env.RUN_GEMINI_SMOKE !== "1")("generates real suggestions using the configured Gemini key and synthetic trip data", async () => {
  const { loadEnvFile } = await import("node:process");
  loadEnvFile(".env.local");
  const result = await generateSuggestions(ride, "partner");
  expect(result.source).toBe("gemini");
  expect(result.suggestions).toHaveLength(3);
}, 20000);
