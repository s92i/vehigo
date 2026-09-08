import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GeoUpdater from "@/features/GeoUpdater";

const socket = vi.hoisted(() => ({ connected: true, id: "socket-1", timeout: vi.fn(), emit: vi.fn() }));
vi.mock("@/lib/socket", () => ({ getSocket: () => socket }));
let report: PositionCallback;
let reportError: PositionErrorCallback;
const geolocation = { watchPosition: vi.fn(), clearWatch: vi.fn() };

function position(longitude: number, latitude: number) {
  act(() => report({ coords: { longitude, latitude } } as GeolocationPosition));
}

beforeEach(() => {
  vi.useFakeTimers();
  socket.connected = true;
  socket.id = "socket-1";
  socket.timeout.mockReturnValue(socket);
  geolocation.watchPosition.mockImplementation((success, error) => { report = success; reportError = error; return 42; });
  vi.stubGlobal("navigator", { geolocation });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("live location updates", () => {
  it("sends the first reading, coalesces rapid movement and skips saved coordinates", () => {
    render(<GeoUpdater userId="user-1" socketId="socket-1" />);
    position(78.532, 25.431);
    expect(socket.emit).toHaveBeenLastCalledWith("location:update", { longitude: 78.532, latitude: 25.431 }, expect.any(Function));
    act(() => socket.emit.mock.calls[0][2](null, { ok: true }));
    position(79, 26);
    position(80, 27);
    expect(socket.emit).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(5000));
    expect(socket.emit).toHaveBeenLastCalledWith("location:update", { longitude: 80, latitude: 27 }, expect.any(Function));
    act(() => socket.emit.mock.calls[1][2](null, { ok: true }));
    position(80, 27);
    act(() => vi.advanceTimersByTime(10000));
    expect(socket.emit).toHaveBeenCalledTimes(2);
  });

  it("retries failed writes with the newest reading and avoids offline buffering", () => {
    render(<GeoUpdater userId="user-1" socketId="socket-1" />);
    position(0, 0);
    act(() => socket.emit.mock.calls[0][2](new Error("timeout")));
    socket.connected = false;
    position(1, 2);
    act(() => vi.advanceTimersByTime(5000));
    expect(socket.emit).toHaveBeenCalledOnce();
    socket.connected = true;
    act(() => vi.advanceTimersByTime(5000));
    expect(socket.emit).toHaveBeenLastCalledWith("location:update", { longitude: 1, latitude: 2 }, expect.any(Function));
  });

  it("cleans up watches, timers and late callbacks on logout/account changes", () => {
    const view = render(<GeoUpdater userId="user-1" socketId="socket-1" />);
    const previousReport = report;
    view.rerender(<GeoUpdater userId="user-2" socketId="socket-2" />);
    expect(geolocation.clearWatch).toHaveBeenCalledWith(42);
    act(() => previousReport({ coords: { longitude: 1, latitude: 2 } } as GeolocationPosition));
    position(3, 4); // New identity cannot send through an old socket ID.
    view.unmount();
    position(5, 6);
    act(() => vi.advanceTimersByTime(15000));
    expect(socket.emit).not.toHaveBeenCalled();
    expect(geolocation.clearWatch).toHaveBeenCalledTimes(2);
  });

  it("does not invent a location if permission is denied or geolocation is unsupported", () => {
    const view = render(<GeoUpdater userId="user-1" socketId="socket-1" />);
    act(() => reportError({ code: 1, message: "Permission denied" } as GeolocationPositionError));
    act(() => vi.advanceTimersByTime(15000));
    expect(socket.emit).not.toHaveBeenCalled();
    view.unmount();
    vi.stubGlobal("navigator", {});
    render(<GeoUpdater userId="user-1" socketId="socket-1" />);
    expect(geolocation.watchPosition).toHaveBeenCalledOnce();
  });
});
