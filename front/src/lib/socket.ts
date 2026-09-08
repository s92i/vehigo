import { io, type Socket } from "socket.io-client";

export type IdentityResponse =
  | { ok: true; userId: string; socketId: string }
  | { ok: false; message: string };

export type LocationUpdate = { longitude: number; latitude: number };
export type LocationResponse = { ok: true } | { ok: false; message: string };

interface ClientToServerEvents {
  identity: (
    data: { userId: string },
    acknowledge: (response: IdentityResponse) => void,
  ) => void;
  "location:update": (
    data: LocationUpdate,
    acknowledge: (response: LocationResponse) => void,
  ) => void;
}

export type AppSocket = Socket<Record<string, never>, ClientToServerEvents>;

let socket: AppSocket | null = null;

export const getSocket = () => {
  if (typeof window === "undefined") {
    throw new Error("The socket client can only be used in the browser.");
  }

  if (!socket) {
    const url = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL?.trim() ||
      (process.env.NODE_ENV === "development" ? "http://localhost:8000" : "");

    if (!url) {
      throw new Error("Set NEXT_PUBLIC_SOCKET_SERVER_URL to the socket server URL.");
    }

    socket = io(url, {
      autoConnect: false,
      // The server verifies the existing Auth.js session cookie.
      withCredentials: true,
    });
  }
  return socket;
};
