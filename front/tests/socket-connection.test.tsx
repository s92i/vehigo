import { StrictMode } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SocketConnection from "@/lib/SocketConnection";

const mocks = vi.hoisted(() => {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const socket = {
    id: "socket-1", connected: false, active: true,
    on: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
    }),
    off: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
      listeners.get(event)?.delete(listener);
    }),
    connect: vi.fn(), disconnect: vi.fn(), timeout: vi.fn(), emit: vi.fn(),
  };
  return { session: vi.fn(), socket, listeners };
});
vi.mock("next-auth/react", () => ({ useSession: mocks.session }));
vi.mock("@/lib/socket", () => ({ getSocket: () => mocks.socket }));

function fire(event: string, ...args: unknown[]) {
  if (event === "connect") mocks.socket.connected = true;
  if (event === "disconnect") mocks.socket.connected = false;
  act(() => mocks.listeners.get(event)?.forEach((listener) => listener(...args)));
}

beforeEach(() => {
  mocks.listeners.clear();
  mocks.socket.connected = false;
  mocks.socket.active = true;
  mocks.socket.disconnect.mockImplementation(() => { mocks.socket.connected = false; });
  mocks.socket.timeout.mockReturnValue(mocks.socket);
  mocks.session.mockReturnValue({ status: "loading", data: null });
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("shared socket lifecycle", () => {
  it("waits for session hydration and identifies on the initial connection and reconnect", () => {
    const view = render(<SocketConnection />);
    expect(mocks.socket.connect).not.toHaveBeenCalled();
    mocks.session.mockReturnValue({ status: "authenticated", data: { user: { id: "user-1" } } });
    view.rerender(<SocketConnection />);
    expect(mocks.socket.connect).toHaveBeenCalledOnce();
    expect(mocks.socket.emit).not.toHaveBeenCalled();
    fire("connect");
    fire("disconnect", "transport close");
    fire("connect");
    expect(mocks.socket.emit).toHaveBeenCalledTimes(2);
    expect(mocks.socket.emit).toHaveBeenLastCalledWith("identity", { userId: "user-1" }, expect.any(Function));
  });

  it("replaces identity on account changes and drops it on logout", () => {
    mocks.session.mockReturnValue({ status: "authenticated", data: { user: { id: "user-1" } } });
    const view = render(<SocketConnection />);
    fire("connect");
    mocks.session.mockReturnValue({ status: "authenticated", data: { user: { id: "user-2" } } });
    view.rerender(<SocketConnection />);
    expect(mocks.socket.disconnect).toHaveBeenCalledOnce();
    fire("connect");
    expect(mocks.socket.emit).toHaveBeenLastCalledWith("identity", { userId: "user-2" }, expect.any(Function));
    mocks.session.mockReturnValue({ status: "unauthenticated", data: null });
    view.rerender(<SocketConnection />);
    fire("connect");
    expect(mocks.socket.emit).toHaveBeenCalledTimes(2);
    expect(mocks.socket.disconnect).toHaveBeenCalledTimes(2);
  });

  it("keeps one set of listeners in StrictMode and removes them on unmount", () => {
    mocks.session.mockReturnValue({ status: "unauthenticated", data: null });
    const view = render(<StrictMode><SocketConnection /></StrictMode>);
    for (const listeners of mocks.listeners.values()) expect(listeners.size).toBe(1);
    view.unmount();
    for (const listeners of mocks.listeners.values()) expect(listeners.size).toBe(0);
    expect(mocks.socket.disconnect).toHaveBeenCalledTimes(2);
  });

  it("retries session-service failures and cancels pending retries on unmount", () => {
    vi.useFakeTimers();
    mocks.session.mockReturnValue({ status: "unauthenticated", data: null });
    mocks.socket.active = false;
    const view = render(<SocketConnection />);
    fire("connect_error", new Error("Session service unavailable"));
    act(() => vi.advanceTimersByTime(5000));
    expect(mocks.socket.connect).toHaveBeenCalledTimes(2);
    fire("connect_error", new Error("Session service unavailable"));
    view.unmount();
    act(() => vi.advanceTimersByTime(5000));
    expect(mocks.socket.connect).toHaveBeenCalledTimes(2);
  });

  it("reports identity rejection and acknowledgement timeouts", () => {
    vi.useFakeTimers();
    mocks.session.mockReturnValue({ status: "authenticated", data: { user: { id: "user-1" } } });
    render(<SocketConnection />);
    fire("connect");
    const acknowledge = mocks.socket.emit.mock.calls[0][2];
    acknowledge(null, { ok: false, message: "Session expired" });
    acknowledge(new Error("timeout"));
    expect(console.error).toHaveBeenCalledWith("[socket] Identity rejected:", "Session expired");
    expect(console.error).toHaveBeenCalledWith("[socket] Identity acknowledgement timed out.");
  });

  it("retries identity failures while connected", () => {
    vi.useFakeTimers();
    mocks.session.mockReturnValue({ status: "authenticated", data: { user: { id: "user-1" } } });
    render(<SocketConnection />);
    fire("connect");
    mocks.socket.emit.mock.calls[0][2](null, { ok: false, message: "Database unavailable" });
    act(() => vi.advanceTimersByTime(5000));
    expect(mocks.socket.emit).toHaveBeenCalledTimes(2);
  });

  it("watches location only after identity succeeds and stops on disconnect", () => {
    const geolocation = { watchPosition: vi.fn(() => 7), clearWatch: vi.fn() };
    vi.stubGlobal("navigator", { geolocation });
    mocks.session.mockReturnValue({ status: "authenticated", data: { user: { id: "user-1" } } });
    render(<SocketConnection />);
    fire("connect");
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    act(() => mocks.socket.emit.mock.calls[0][2](null, { ok: true, userId: "user-1", socketId: "socket-1" }));
    expect(geolocation.watchPosition).toHaveBeenCalledOnce();
    fire("disconnect", "transport close");
    expect(geolocation.clearWatch).toHaveBeenCalledWith(7);
    vi.unstubAllGlobals();
  });
});
