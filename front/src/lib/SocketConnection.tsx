"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";
import GeoUpdater from "@/features/GeoUpdater";

/** Own the connection once, across every page and account role. */
export default function SocketConnection() {
  const { data: session, status } = useSession();
  const userId = status === "authenticated" ? session?.user?.id : undefined;
  const [confirmed, setConfirmed] = useState<{ userId: string; socketId: string } | null>(null);

  useEffect(() => {
    if (status === "loading") return;

    let socket: ReturnType<typeof getSocket>;
    try {
      socket = getSocket();
    } catch (error) {
      console.error("[socket] Configuration error:", error);
      return;
    }

    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    function onConnect() {
      clearTimeout(retryTimer);
      console.info("[socket] Connected:", socket.id);
      if (!userId) return;

      const connectionId = socket.id;

      // The connect event also fires after a network interruption/server restart.
      socket.timeout(5000).emit("identity", { userId }, (error, response) => {
        if (disposed || !socket.connected || socket.id !== connectionId) return;
        if (error) {
          console.error("[socket] Identity acknowledgement timed out.");
        } else if (!response.ok) {
          console.error("[socket] Identity rejected:", response.message);
        } else {
          console.info("[socket] Identity confirmed:", response.userId);
          setConfirmed({ userId: response.userId, socketId: response.socketId });
          return;
        }
        // Retry failed database writes and missing acknowledgements as well.
        retryTimer = setTimeout(onConnect, 5000);
      });
    }

    function onConnectError(error: Error) {
      console.error("[socket] Connection failed:", error.message);
      // Transport failures retry automatically; middleware failures do not.
      if (!socket.active && !disposed) {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => socket.connect(), 5000);
      }
    }

    function onDisconnect(reason: string) {
      clearTimeout(retryTimer);
      setConfirmed(null);
      console.info("[socket] Disconnected:", reason);
    }

    socket.on("connect", onConnect);
    socket.on("connect_error", onConnectError);
    socket.on("disconnect", onDisconnect);
    if (socket.connected) onConnect();
    else socket.connect();

    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      socket.off("connect", onConnect);
      socket.off("connect_error", onConnectError);
      socket.off("disconnect", onDisconnect);
      // Logout/account changes require a new, independently verified handshake.
      socket.disconnect();
    };
  }, [status, userId]);

  // Partners explicitly control location sharing in their availability settings.
  return session?.user?.role !== "partner" && confirmed && confirmed.userId === userId
    ? <GeoUpdater key={`${confirmed.userId}:${confirmed.socketId}`} userId={confirmed.userId} socketId={confirmed.socketId} />
    : null;
}
