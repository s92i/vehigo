import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RideChat from "@/features/rides/components/RideChat";
import type { RideView } from "@/features/rides/types";
import type { ChatFeed } from "@/features/rides/chat";

const ride = { id: "ride-one", status: "accepted", partnerName: "Alex" } as RideView;
let feed: ChatFeed;
const replies = ["Could you share a nearby landmark?", "Which entrance are you near?", "Thanks for the update."];
let failSend = false;
const fetcher = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  feed = { role: "partner", active: true, messages: [] };
  failSend = false;
  fetcher.mockReset().mockImplementation(async (url: string, options: RequestInit) => {
    if (url.endsWith("suggestions")) return Response.json({ source: "gemini", suggestions: replies });
    if (options.method === "POST") {
      if (failSend) throw new TypeError("Offline");
      const data = JSON.parse(String(options.body));
      feed = { ...feed, messages: [...feed.messages, { ...data, role: "partner", createdAt: new Date().toISOString() }] };
    }
    return Response.json(feed);
  });
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
async function openChat() {
  render(<RideChat ride={ride} role="partner" />);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Chat with rider" })));
  await act(async () => vi.advanceTimersByTimeAsync(400));
}

it("lets the user edit a suggested reply and sends it only after an explicit send", async () => {
  await openChat();
  fireEvent.click(screen.getByRole("button", { name: replies[0] }));
  expect(screen.getByRole("textbox", { name: "Message" })).toHaveProperty("value", replies[0]);
  expect(fetcher.mock.calls.filter(([url, options]) => !url.endsWith("suggestions") && options.method === "POST")).toHaveLength(0);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "I’m near the main entrance." } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send message" })));
  expect(screen.getByText("I’m near the main entrance.")).toBeTruthy();
  expect(screen.getByRole("textbox")).toHaveProperty("value", "");
});
it("updates incoming messages and suggestions while preserving an unsent draft", async () => {
  await openChat();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "My unsent draft" } });
  feed.messages.push({ id: "incoming", text: "I’m at the north entrance", role: "user", createdAt: new Date().toISOString() });
  await act(async () => vi.advanceTimersByTimeAsync(3000));
  await act(async () => vi.advanceTimersByTimeAsync(400));
  expect(screen.getByText("I’m at the north entrance")).toBeTruthy();
  expect(screen.getByRole("textbox")).toHaveProperty("value", "My unsent draft");
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith("suggestions"))).toHaveLength(2);
});
it("refreshes, hides and restores suggestions without sending a message", async () => {
  await openChat();
  fireEvent.click(screen.getByRole("button", { name: "Refresh suggestions" }));
  await act(async () => vi.advanceTimersByTimeAsync(400));
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith("suggestions"))).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Hide suggestions" }));
  expect(screen.queryByText("AI SUGGESTIONS")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show AI suggestions" }));
  await act(async () => vi.advanceTimersByTimeAsync(400));
  expect(screen.getByText("AI SUGGESTIONS")).toBeTruthy();
});
it("keeps a failed draft and reuses the message identifier on retry", async () => {
  await openChat(); failSend = true;
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Hello" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send message" })));
  expect(screen.getByRole("alert").textContent).toContain("draft is saved");
  expect(screen.getByRole("textbox")).toHaveProperty("value", "Hello");
  failSend = false;
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send message" })));
  const sends = fetcher.mock.calls.filter(([url, options]) => !url.endsWith("suggestions") && options.method === "POST");
  expect(JSON.parse(sends[0][1].body).id).toBe(JSON.parse(sends[1][1].body).id);
});
it("closes the composer when the saved trip ends", async () => {
  await openChat(); feed.active = false;
  await act(async () => vi.advanceTimersByTimeAsync(2500));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByText(/You can no longer send/)).toBeTruthy();
});
it("does not render for pending or completed trips", () => {
  const view = render(<RideChat ride={{ ...ride, status: "pending" }} role="user" />);
  expect(screen.queryByRole("region")).toBeNull();
  view.rerender(<RideChat ride={{ ...ride, status: "completed" }} role="user" />);
  expect(screen.queryByRole("region")).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});
