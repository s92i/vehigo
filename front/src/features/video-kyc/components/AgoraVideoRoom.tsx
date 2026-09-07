"use client";

import type {
  ConnectionDisconnectedReason,
  ConnectionState,
  IAgoraRTC,
  IAgoraRTCClient,
  IAgoraRTCRemoteUser,
  ICameraVideoTrack,
  IMicrophoneAudioTrack,
} from "agora-rtc-sdk-ng";
import {
  Camera,
  CameraOff,
  LoaderCircle,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
  Volume2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { VideoCallCredentials } from "../types";

type Props = {
  call: VideoCallCredentials;
  remoteName: string;
  remoteUserId?: string;
  onJoin: () => void;
  onLeave: () => void;
  refreshCredentials: () => Promise<VideoCallCredentials | null>;
};

type Phase = "preparing" | "ready" | "joining" | "joined" | "error";
type RoomActions = {
  join: () => Promise<void>;
  leave: () => void;
  toggle: (device: "microphone" | "camera") => Promise<void>;
  resume: () => void;
};

class RoomError extends Error {}

function getRoomError(error: unknown) {
  if (error instanceof RoomError) return error.message;
  const details = error as {
    code?: string;
    name?: string;
    message?: string;
  } | null;
  const code =
    `${details?.code ?? ""} ${details?.name ?? ""} ${details?.message ?? ""}`.toUpperCase();
  if (/PERMISSION_DENIED|NOTALLOWED|SECURITYERROR/.test(code)) {
    return "Camera and microphone access is blocked. Allow both in your browser site settings, then try again.";
  }
  if (/NOT_READABLE|NOTREADABLE|TRACK_IS_DISABLED/.test(code)) {
    return "Your camera or microphone could not start. Close other apps or tabs using them, then try again.";
  }
  if (/DEVICE_NOT_FOUND|NOTFOUND|CONSTRAINT|OVERCONSTRAINED/.test(code)) {
    return "A working camera and microphone are required. Connect both devices, check your browser device settings, then try again.";
  }
  if (/WEB_SECURITY_RESTRICT|NOT_SUPPORTED/.test(code)) {
    return "Use a current browser over HTTPS (or localhost) to enable video verification.";
  }
  if (/UID_CONFLICT/.test(code)) {
    return "This verification is open in another tab or device. Close the other call, then try again here.";
  }
  if (/TOKEN|INVALID_APP_ID|CAN_NOT_GET_GATEWAY_SERVER/.test(code)) {
    return "The video room could not authorize your connection. Try again to request fresh access. If this continues, contact the verification team.";
  }
  return "The video connection was interrupted. Check your internet connection and camera permissions, then try again.";
}

export default function AgoraVideoRoom({
  call,
  remoteName,
  remoteUserId,
  onJoin,
  onLeave,
  refreshCredentials,
}: Props) {
  const localVideoRef = useRef<HTMLDivElement>(null);
  const remoteVideoRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onJoin, onLeave, refreshCredentials });
  const actionsRef = useRef<RoomActions | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>("preparing");
  const [error, setError] = useState<string | null>(null);
  const [microphoneOn, setMicrophoneOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);
  const [changingDevice, setChangingDevice] = useState(false);
  const [remote, setRemote] = useState({
    present: false,
    video: false,
    audio: false,
  });
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [connection, setConnection] = useState<ConnectionState>("DISCONNECTED");
  const { appId, roomId, userId } = call;

  useEffect(() => {
    callbacksRef.current = { onJoin, onLeave, refreshCredentials };
  }, [onJoin, onLeave, refreshCredentials]);

  useEffect(() => {
    let disposed = false;
    let stopped = false;
    let sdk: IAgoraRTC | null = null;
    let client: IAgoraRTCClient | null = null;
    let microphone: IMicrophoneAudioTrack | null = null;
    let camera: ICameraVideoTrack | null = null;
    let remoteUser: IAgoraRTCRemoteUser | null = null;
    let joinRequest: Promise<unknown> | null = null;
    let deviceOperation: Promise<void> | null = null;
    const publishedTracks = new Set<
      IMicrophoneAudioTrack | ICameraVideoTrack
    >();
    let joining = false;
    let joined = false;
    let refreshing = false;
    let needsRejoin = false;
    let reconnecting = false;
    let toggling = false;
    let teardown: Promise<void> | null = null;
    const active = () => !disposed && !stopped;
    // Only display the expected partner, or an authenticated reviewer. Another
    // admin opening this room must not be labelled as the partner under review.
    const isExpectedParticipant = (user: IAgoraRTCRemoteUser) =>
      typeof user.uid === "string" &&
      (remoteUserId
        ? user.uid === remoteUserId
        : user.uid.startsWith("admin-"));

    const handleAutoplayFailure = () => {
      if (active()) setAutoplayBlocked(true);
    };

    const stop = () => {
      if (teardown) return teardown;
      stopped = true;
      sdk?.off("autoplay-failed", handleAutoplayFailure);
      client?.removeAllListeners();
      for (const track of [microphone, camera]) {
        track?.removeAllListeners();
        track?.stop();
        track?.close();
      }
      microphone = null;
      camera = null;
      for (const user of client?.remoteUsers ?? []) {
        user.audioTrack?.stop();
        user.videoTrack?.stop();
      }
      // A join may resolve after unmount or a permission prompt. Leave again only
      // after it settles so a late connection cannot survive the component.
      teardown = (async () => {
        await joinRequest?.catch(() => undefined);
        await client?.leave().catch(() => undefined);
      })();
      return teardown;
    };

    const fail = (reason: unknown) => {
      if (!active()) return;
      setError(getRoomError(reason));
      setPhase("error");
      setChangingDevice(false);
      void stop();
    };

    const leave = () => {
      if (!active()) return;
      void stop();
      callbacksRef.current.onLeave();
    };

    const getCredentials = async () => {
      const credentials = await callbacksRef.current.refreshCredentials();
      if (!active()) return null;
      if (!credentials) {
        leave();
        return null;
      }
      if (
        credentials.appId !== appId ||
        credentials.roomId !== roomId ||
        credentials.userId !== userId
      ) {
        throw new RoomError(
          "Your verification room has changed. Return to verification and open the current room.",
        );
      }
      return credentials;
    };

    const connect = async (credentials: VideoCallCredentials) => {
      if (!client || !microphone || !camera || !active()) return;
      joinRequest = client.join(appId, roomId, credentials.token, userId);
      await joinRequest;
      if (!active()) return;
      // Agora rejects disabled tracks. A device turned off in the preview is
      // published for the first time only when the user turns it back on.
      const tracks = [microphone, camera].filter((track) => track.enabled);
      if (tracks.length) {
        await client.publish(tracks);
        tracks.forEach((track) => publishedTracks.add(track));
      }
      if (!active()) return;
      joined = true;
      setPhase("joined");
    };

    const join = async () => {
      if (!active() || joining || joined || !microphone || !camera) return;
      joining = true;
      setPhase("joining");
      try {
        // Always authorize at Join, even if this preview has been open for hours.
        const credentials = await getCredentials();
        if (!credentials || !active()) return;
        await connect(credentials);
        if (active()) callbacksRef.current.onJoin();
      } catch (reason) {
        fail(reason);
      } finally {
        joining = false;
      }
    };

    const refreshToken = async (expired: boolean) => {
      needsRejoin ||= expired;
      if (refreshing || !active()) return;
      refreshing = true;
      try {
        do {
          const credentials = await getCredentials();
          if (!credentials || !client || !active()) return;
          if (needsRejoin || client.connectionState === "DISCONNECTED") {
            needsRejoin = false;
            reconnecting = true;
            setPhase("joining");
            // Finish an in-flight device change before tearing down its current
            // publication, then preserve those device choices in the new join.
            await deviceOperation;
            if (!active()) return;
            setRemote({ present: false, video: false, audio: false });
            remoteUser = null;
            await client.leave();
            publishedTracks.clear();
            if (!active()) return;
            await connect(credentials);
            reconnecting = false;
          } else {
            await client.renewToken(credentials.token);
          }
          // Expiry can arrive while a renewal request is still in flight.
        } while (needsRejoin && active());
      } catch (reason) {
        fail(reason);
      } finally {
        refreshing = false;
        reconnecting = false;
      }
    };

    const handlePublished = async (
      user: IAgoraRTCRemoteUser,
      mediaType: "audio" | "video" | "datachannel",
    ) => {
      if (
        !active() ||
        !client ||
        mediaType === "datachannel" ||
        !isExpectedParticipant(user)
      )
        return;
      if (remoteUser && remoteUser.uid !== user.uid) return;
      remoteUser = user;
      setRemote((previous) => ({ ...previous, present: true }));
      try {
        await client.subscribe(user, mediaType);
        if (!active() || remoteUser?.uid !== user.uid) {
          user.audioTrack?.stop();
          user.videoTrack?.stop();
          return;
        }
        if (mediaType === "video" && user.hasVideo && remoteVideoRef.current) {
          user.videoTrack?.play(remoteVideoRef.current, { fit: "contain" });
          setRemote((previous) => ({ ...previous, video: true }));
        }
        if (mediaType === "audio" && user.hasAudio) {
          user.audioTrack?.play();
          setRemote((previous) => ({ ...previous, audio: true }));
        }
      } catch (reason) {
        // Unpublishing or leaving during subscribe is a normal remote action.
        if (
          remoteUser?.uid === user.uid &&
          (mediaType === "video" ? user.hasVideo : user.hasAudio)
        ) {
          fail(reason);
        }
      }
    };

    const handleConnection = (
      state: ConnectionState,
      _previous: ConnectionState,
      reason?: ConnectionDisconnectedReason,
    ) => {
      if (!active()) return;
      setConnection(state);
      if (state !== "DISCONNECTED" || reconnecting) return;
      if (reason === "TOKEN_EXPIRE") {
        void refreshToken(true);
      } else if (joined) {
        fail({ code: reason });
      }
    };

    const toggle = async (device: "microphone" | "camera") => {
      const track = device === "microphone" ? microphone : camera;
      if (!active() || toggling || joining || reconnecting || !track) return;
      toggling = true;
      setChangingDevice(true);
      deviceOperation = (async () => {
        try {
          const enabled = !track.enabled;
          await track.setEnabled(enabled);
          if (!active()) {
            track.close();
            return;
          }
          if (enabled && joined && client && !publishedTracks.has(track)) {
            await client.publish([track]);
            publishedTracks.add(track);
            if (!active()) return;
          }
          if (device === "microphone") setMicrophoneOn(enabled);
          else {
            setCameraOn(enabled);
            if (enabled && localVideoRef.current)
              camera?.play(localVideoRef.current);
          }
        } catch (reason) {
          fail(reason);
        } finally {
          toggling = false;
          if (active()) setChangingDevice(false);
        }
      })();
      await deviceOperation;
    };

    const resume = () => {
      if (!active()) return;
      setAutoplayBlocked(false);
      remoteUser?.audioTrack?.play();
      if (remoteVideoRef.current)
        remoteUser?.videoTrack?.play(remoteVideoRef.current, {
          fit: "contain",
        });
      if (camera?.enabled && localVideoRef.current)
        camera.play(localVideoRef.current);
    };

    const actions = { join, leave, toggle, resume };
    actionsRef.current = actions;

    const initialize = async () => {
      try {
        // Loading here keeps the browser-only SDK out of server rendering.
        const { default: AgoraRTC } = await import("agora-rtc-sdk-ng");
        if (!active()) return;
        setPhase("preparing");
        setError(null);
        setMicrophoneOn(true);
        setCameraOn(true);
        setChangingDevice(false);
        setAutoplayBlocked(false);
        setRemote({ present: false, video: false, audio: false });
        setConnection("DISCONNECTED");
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
          throw new RoomError(
            "Use a current browser over HTTPS (or localhost) to enable your camera and microphone.",
          );
        }
        sdk = AgoraRTC;
        sdk.setLogLevel(3);
        sdk.on("autoplay-failed", handleAutoplayFailure);
        client = sdk.createClient({ mode: "rtc", codec: "vp8" });
        client.on("user-published", handlePublished);
        client.on("user-joined", (user) => {
          if (
            !active() ||
            !isExpectedParticipant(user) ||
            (remoteUser && remoteUser.uid !== user.uid)
          )
            return;
          remoteUser = user;
          setRemote((previous) => ({ ...previous, present: true }));
        });
        client.on("user-unpublished", (user, mediaType) => {
          if (!active() || remoteUser?.uid !== user.uid) return;
          if (mediaType === "video") {
            user.videoTrack?.stop();
            setRemote((previous) => ({ ...previous, video: false }));
          } else if (mediaType === "audio") {
            user.audioTrack?.stop();
            setRemote((previous) => ({ ...previous, audio: false }));
          }
        });
        client.on("user-left", (user) => {
          if (!active() || remoteUser?.uid !== user.uid) return;
          user.audioTrack?.stop();
          user.videoTrack?.stop();
          remoteUser = null;
          setRemote({ present: false, video: false, audio: false });
        });
        client.on("connection-state-change", handleConnection);
        client.on(
          "token-privilege-will-expire",
          () => void refreshToken(false),
        );
        client.on("token-privilege-did-expire", () => void refreshToken(true));
        const tracks = await sdk.createMicrophoneAndCameraTracks(
          { AEC: true, ANS: true },
          { encoderConfig: "720p_1", facingMode: "user" },
        );
        if (!active()) {
          tracks.forEach((track) => track.close());
          return;
        }
        [microphone, camera] = tracks;
        for (const track of tracks) {
          track.on("track-ended", () => {
            fail(
              new RoomError(
                "Your camera or microphone was disconnected. Reconnect your devices and try again.",
              ),
            );
          });
        }
        if (localVideoRef.current) camera.play(localVideoRef.current);
        setPhase("ready");
      } catch (reason) {
        fail(reason);
      }
    };

    void initialize();
    return () => {
      disposed = true;
      if (actionsRef.current === actions) actionsRef.current = null;
      void stop();
    };
    // Tokens and parent callbacks change during polling; only room identity or
    // an explicit retry should replace the device and connection lifecycle.
  }, [appId, roomId, userId, remoteUserId, attempt]);

  const inCall = phase === "joined" || (phase === "joining" && remote.present);
  const busy = phase === "preparing" || phase === "joining";
  const controlsDisabled = busy || phase === "error" || changingDevice;
  const connectionLabel =
    connection === "RECONNECTING"
      ? "Reconnecting…"
      : phase === "joining"
        ? "Connecting…"
        : phase === "joined"
          ? "Connected"
          : "Camera preview";

  return (
    <section
      aria-label="Video verification room"
      className="overflow-hidden rounded-3xl bg-slate-950 text-white shadow-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck size={18} className="text-amber-300" /> Identity
          verification
        </span>
        <span
          className="flex items-center gap-2 text-xs text-slate-300"
          role="status"
        >
          <span
            className={`h-2 w-2 rounded-full ${phase === "joined" && connection === "CONNECTED" ? "bg-emerald-400" : "bg-amber-300"}`}
          />
          {phase === "error" ? "Call unavailable" : connectionLabel}
        </span>
      </div>

      <div className="relative min-h-[360px] sm:min-h-[440px]">
        <div
          ref={remoteVideoRef}
          className={`absolute inset-0 ${inCall ? "" : "invisible"}`}
        />
        {inCall && !remote.video && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 pb-24 text-center">
            <div className="rounded-full bg-slate-800 p-5">
              <CameraOff size={28} className="text-slate-400" />
            </div>
            <div>
              <p className="font-semibold">
                {remote.present ? remoteName : `Waiting for ${remoteName}`}
              </p>
              <p className="mt-2 text-sm text-slate-400">
                {remote.present
                  ? "Their camera is currently off."
                  : "Stay on this page. Their video will appear when they join."}
              </p>
            </div>
          </div>
        )}

        <div
          className={
            inCall
              ? "absolute bottom-4 right-4 z-10 h-28 w-36 overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-lg sm:h-36 sm:w-48"
              : "absolute inset-0 bg-slate-900"
          }
        >
          <div
            ref={localVideoRef}
            className={`absolute inset-0 ${cameraOn && phase !== "error" ? "" : "invisible"}`}
          />
          {!cameraOn && (
            <div className="absolute inset-0 grid place-items-center">
              <CameraOff size={28} className="text-slate-400" />
            </div>
          )}
          {phase !== "error" && (
            <span className="absolute bottom-3 left-3 z-10 max-w-[90%] truncate rounded-lg bg-slate-950/70 px-2 py-1 text-xs">
              {call.userName} (you){!microphoneOn && " · Mic off"}
            </span>
          )}
        </div>

        {busy && (
          <div className="absolute inset-0 z-20 grid place-items-center bg-slate-950/65 px-6">
            <div className="flex items-center gap-3 text-sm" role="status">
              <LoaderCircle size={20} className="animate-spin" />
              {phase === "preparing"
                ? "Allow camera and microphone to preview your video…"
                : "Connecting your verification call…"}
            </div>
          </div>
        )}
        {phase === "error" && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950 px-6 text-center">
            <TriangleAlert size={30} className="text-amber-300" />
            <p
              role="alert"
              className="mt-4 max-w-md text-sm leading-6 text-slate-300"
            >
              {error}
            </p>
            <button
              type="button"
              onClick={() => {
                setPhase("preparing");
                setError(null);
                setAttempt((value) => value + 1);
              }}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-amber-300 px-5 py-2.5 text-sm font-semibold text-slate-950"
            >
              <RotateCcw size={16} />
              Try again
            </button>
          </div>
        )}
        {inCall && remote.present && (
          <span className="absolute left-4 top-4 z-10 rounded-lg bg-slate-950/70 px-3 py-2 text-xs">
            {remoteName}
            {!remote.audio && " · Mic off"}
          </span>
        )}
      </div>

      {autoplayBlocked && phase !== "error" && (
        <div className="flex justify-center border-t border-white/10 px-4 py-3">
          <button
            type="button"
            onClick={() => actionsRef.current?.resume()}
            className="inline-flex items-center gap-2 rounded-full bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950"
          >
            <Volume2 size={18} />
            Enable call audio and video
          </button>
        </div>
      )}
      <div className="border-t border-white/10 px-4 py-5">
        {phase === "ready" && (
          <p className="mb-4 text-center text-sm text-slate-300">
            Check your camera and microphone, then join the verification call.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={controlsDisabled}
            aria-pressed={!microphoneOn}
            aria-label={microphoneOn ? "Mute microphone" : "Turn microphone on"}
            onClick={() => void actionsRef.current?.toggle("microphone")}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-medium disabled:opacity-40 ${microphoneOn ? "bg-slate-800 hover:bg-slate-700" : "bg-white text-slate-950"}`}
          >
            {microphoneOn ? <Mic size={18} /> : <MicOff size={18} />}
            <span className="hidden sm:inline">
              {microphoneOn ? "Mic on" : "Mic off"}
            </span>
          </button>
          <button
            type="button"
            disabled={controlsDisabled}
            aria-pressed={!cameraOn}
            aria-label={cameraOn ? "Turn camera off" : "Turn camera on"}
            onClick={() => void actionsRef.current?.toggle("camera")}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-medium disabled:opacity-40 ${cameraOn ? "bg-slate-800 hover:bg-slate-700" : "bg-white text-slate-950"}`}
          >
            {cameraOn ? <Camera size={18} /> : <CameraOff size={18} />}
            <span className="hidden sm:inline">
              {cameraOn ? "Camera on" : "Camera off"}
            </span>
          </button>
          {phase === "ready" && (
            <button
              type="button"
              disabled={changingDevice}
              onClick={() => void actionsRef.current?.join()}
              className="rounded-full bg-amber-300 px-6 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-200 disabled:opacity-40"
            >
              Join verification
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const actions = actionsRef.current;
              if (phase === "error" || !actions) callbacksRef.current.onLeave();
              else actions.leave();
            }}
            className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-4 py-3 text-sm font-medium hover:bg-rose-500"
          >
            <PhoneOff size={18} />
            {phase === "joined" ? "Leave call" : "Close"}
          </button>
        </div>
      </div>
    </section>
  );
}
