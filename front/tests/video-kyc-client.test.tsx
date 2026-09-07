// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgoraVideoRoom from "@/features/video-kyc/components/AgoraVideoRoom";
import VideoKycExperience from "@/features/video-kyc/components/VideoKycExperience";
import type {
  VideoCallCredentials,
  VideoKycSession,
} from "@/features/video-kyc/types";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createMicrophoneAndCameraTracks: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock("agora-rtc-sdk-ng", () => ({
  default: {
    createClient: mocks.createClient,
    createMicrophoneAndCameraTracks: mocks.createMicrophoneAndCameraTracks,
    setLogLevel: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  },
}));

vi.mock("axios", () => ({
  default: {
    get: mocks.get,
    post: mocks.post,
    isCancel: (error: unknown) =>
      error instanceof Error && error.name === "CanceledError",
    isAxiosError: (error: unknown) =>
      Boolean(error && typeof error === "object" && "isAxiosError" in error),
  },
}));

vi.mock("@/redux/store", () => ({ useAppDispatch: () => mocks.dispatch }));
vi.mock("@/redux/userSlice", () => ({
  setUserData: (payload: unknown) => ({ type: "user/setUserData", payload }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function makeTrack() {
  const track = {
    enabled: true,
    play: vi.fn(),
    stop: vi.fn(),
    close: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
    setEnabled: vi.fn(async (enabled: boolean) => {
      track.enabled = enabled;
    }),
  };
  return track;
}

function makeClient() {
  const listeners = new Map<string, (...args: unknown[]) => unknown>();
  const client = {
    connectionState: "DISCONNECTED",
    remoteUsers: [],
    on: vi.fn((event: string, callback: (...args: unknown[]) => unknown) => {
      listeners.set(event, callback);
    }),
    removeAllListeners: vi.fn(() => {
      listeners.clear();
    }),
    join: vi.fn(async () => {
      client.connectionState = "CONNECTED";
      return "partner-example";
    }),
    publish: vi.fn().mockResolvedValue(undefined),
    leave: vi.fn(async () => {
      client.connectionState = "DISCONNECTED";
    }),
    subscribe: vi.fn().mockResolvedValue(undefined),
    renewToken: vi.fn().mockResolvedValue(undefined),
    emit: async (event: string, ...args: unknown[]) => {
      await listeners.get(event)?.(...args);
    },
  };
  return client;
}

const credentials: VideoCallCredentials = {
  appId: "a".repeat(32),
  roomId: "vehigo-kyc-partner-example",
  userId: "partner-example",
  userName: "Test Partner",
  token: "initial-test-token",
  expiresAt: 2_000_000_000,
};

const activeSession: VideoKycSession = {
  call: credentials,
  partner: {
    id: "partner-example",
    name: "Test Partner",
    email: "partner@example.test",
  },
  rejectionReason: null,
  requesterRole: "admin",
  status: "pending",
};

let audio: ReturnType<typeof makeTrack>;
let video: ReturnType<typeof makeTrack>;
let clients: ReturnType<typeof makeClient>[];

beforeEach(() => {
  vi.clearAllMocks();
  audio = makeTrack();
  video = makeTrack();
  clients = [];
  mocks.createClient.mockImplementation(() => {
    const client = makeClient();
    clients.push(client);
    return client;
  });
  mocks.createMicrophoneAndCameraTracks
    .mockReset()
    .mockResolvedValue([audio, video]);
  mocks.get.mockReset().mockResolvedValue({ data: activeSession });
  mocks.post.mockReset().mockResolvedValue({ data: {} });
  Object.defineProperty(window, "isSecureContext", {
    configurable: true,
    value: true,
  });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn() },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderRoom(
  overrides: Partial<React.ComponentProps<typeof AgoraVideoRoom>> = {},
) {
  const props = {
    call: credentials,
    remoteName: "Vehigo reviewer",
    refreshCredentials: vi
      .fn()
      .mockResolvedValue({ ...credentials, token: "fresh-test-token" }),
    onJoin: vi.fn(),
    onLeave: vi.fn(),
    ...overrides,
  };
  return { ...render(<AgoraVideoRoom {...props} />), props };
}

async function joinRoom() {
  fireEvent.click(
    await screen.findByRole("button", { name: "Join verification" }),
  );
  await screen.findByRole("button", { name: "Leave call" });
}

describe("Agora verification room", () => {
  it("shows only the expected partner to a reviewer, even if another admin opens the room", async () => {
    renderRoom({
      remoteUserId: "partner-expected",
      call: { ...credentials, userId: "admin-reviewer" },
      refreshCredentials: vi.fn().mockResolvedValue({ ...credentials, userId: "admin-reviewer" }),
    });
    await joinRoom();
    const otherAdmin = {
      uid: "admin-other",
      hasVideo: true,
      videoTrack: makeTrack(),
    };
    await act(async () => {
      await clients[0].emit("user-joined", otherAdmin);
      await clients[0].emit("user-published", otherAdmin, "video");
    });
    expect(clients[0].subscribe).not.toHaveBeenCalled();
    const partner = {
      uid: "partner-expected",
      hasVideo: true,
      videoTrack: makeTrack(),
    };
    await act(async () => {
      await clients[0].emit("user-published", partner, "video");
    });
    expect(partner.videoTrack.play).toHaveBeenCalledOnce();
  });

  it("previews locally and obtains fresh authorization only when Join is selected", async () => {
    const { props } = renderRoom();
    await screen.findByRole("button", { name: "Join verification" });
    expect(video.play).toHaveBeenCalledOnce();
    expect(clients[0].join).not.toHaveBeenCalled();
    expect(clients[0].publish).not.toHaveBeenCalled();
    expect(props.refreshCredentials).not.toHaveBeenCalled();

    await joinRoom();

    expect(props.refreshCredentials).toHaveBeenCalledOnce();
    expect(clients[0].join).toHaveBeenCalledWith(
      credentials.appId,
      credentials.roomId,
      "fresh-test-token",
      credentials.userId,
    );
    expect(clients[0].publish).toHaveBeenCalledWith([audio, video]);
    expect(props.onJoin).toHaveBeenCalledOnce();
  });

  it("closes devices that finish opening after the component unmounts", async () => {
    const permission = deferred<[typeof audio, typeof video]>();
    mocks.createMicrophoneAndCameraTracks.mockReturnValueOnce(
      permission.promise,
    );
    const view = renderRoom();
    await waitFor(() =>
      expect(mocks.createMicrophoneAndCameraTracks).toHaveBeenCalledOnce(),
    );

    view.unmount();
    await act(async () => {
      permission.resolve([audio, video]);
      await permission.promise;
    });

    expect(audio.close).toHaveBeenCalledOnce();
    expect(video.close).toHaveBeenCalledOnce();
    expect(video.play).not.toHaveBeenCalled();
    expect(clients[0].join).not.toHaveBeenCalled();
    await waitFor(() => expect(clients[0].leave).toHaveBeenCalledOnce());
  });

  it("joins with preview devices off and publishes each only when enabled", async () => {
    renderRoom();
    await screen.findByRole("button", { name: "Join verification" });
    fireEvent.click(screen.getByRole("button", { name: "Mute microphone" }));
    await screen.findByRole("button", { name: "Turn microphone on" });
    fireEvent.click(screen.getByRole("button", { name: "Turn camera off" }));
    await screen.findByRole("button", { name: "Turn camera on" });

    await joinRoom();

    expect(clients[0].publish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Turn microphone on" }));
    await waitFor(() =>
      expect(clients[0].publish).toHaveBeenCalledWith([audio]),
    );
    await screen.findByRole("button", { name: "Mute microphone" });
    fireEvent.click(screen.getByRole("button", { name: "Turn camera on" }));
    await waitFor(() =>
      expect(clients[0].publish).toHaveBeenCalledWith([video]),
    );
    expect(clients[0].publish).toHaveBeenCalledTimes(2);
  });

  it("leaves a connection that resolves after unmount without publishing devices", async () => {
    const connection = deferred<string>();
    const view = renderRoom();
    await screen.findByRole("button", { name: "Join verification" });
    clients[0].join.mockReturnValueOnce(connection.promise);
    fireEvent.click(screen.getByRole("button", { name: "Join verification" }));
    await waitFor(() => expect(clients[0].join).toHaveBeenCalledOnce());

    view.unmount();
    await act(async () => {
      connection.resolve(credentials.userId);
      await connection.promise;
    });

    expect(audio.close).toHaveBeenCalledOnce();
    expect(video.close).toHaveBeenCalledOnce();
    expect(clients[0].publish).not.toHaveBeenCalled();
    await waitFor(() => expect(clients[0].leave).toHaveBeenCalledOnce());
  });

  it("renews expiring access without replacing devices or rejoining the call", async () => {
    const { props } = renderRoom();
    await joinRoom();
    vi.mocked(props.refreshCredentials).mockResolvedValueOnce({
      ...credentials,
      token: "renewed-test-token",
    });

    await act(async () => {
      await clients[0].emit("token-privilege-will-expire");
    });

    await waitFor(() =>
      expect(clients[0].renewToken).toHaveBeenCalledWith("renewed-test-token"),
    );
    expect(clients[0].join).toHaveBeenCalledOnce();
    expect(mocks.createMicrophoneAndCameraTracks).toHaveBeenCalledOnce();
    expect(audio.close).not.toHaveBeenCalled();
  });

  it("rejoins and republishes on expired access, preserving the device preview", async () => {
    renderRoom();
    await joinRoom();

    await act(async () => {
      await clients[0].emit("token-privilege-did-expire");
    });

    await waitFor(() => expect(clients[0].join).toHaveBeenCalledTimes(2));
    expect(clients[0].publish).toHaveBeenCalledTimes(2);
    expect(clients[0].leave).toHaveBeenCalledOnce();
    expect(mocks.createMicrophoneAndCameraTracks).toHaveBeenCalledOnce();
    expect(audio.close).not.toHaveBeenCalled();
  });

  it("ends capture when the server no longer authorizes renewal", async () => {
    const refreshCredentials = vi
      .fn()
      .mockResolvedValueOnce(credentials)
      .mockResolvedValueOnce(null);
    const onLeave = vi.fn();
    renderRoom({ refreshCredentials, onLeave });
    await joinRoom();

    await act(async () => {
      await clients[0].emit("token-privilege-will-expire");
    });

    await waitFor(() => expect(onLeave).toHaveBeenCalledOnce());
    expect(audio.close).toHaveBeenCalledOnce();
    expect(video.close).toHaveBeenCalledOnce();
    expect(clients[0].renewToken).not.toHaveBeenCalled();
    expect(clients[0].leave).toHaveBeenCalledOnce();
  });

  it("shows actionable permission feedback and can rebuild the preview", async () => {
    mocks.createMicrophoneAndCameraTracks.mockRejectedValueOnce({
      code: "PERMISSION_DENIED",
    });
    renderRoom();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Allow both in your browser site settings",
    );

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await screen.findByRole("button", { name: "Join verification" });
    expect(mocks.createMicrophoneAndCameraTracks).toHaveBeenCalledTimes(2);
    expect(clients[0].leave).toHaveBeenCalledOnce();
    expect(clients[1].join).not.toHaveBeenCalled();
  });

  it("does not play a remote subscription that resolves after that participant leaves", async () => {
    renderRoom();
    await joinRoom();
    const subscription = deferred<void>();
    const remoteVideo = makeTrack();
    const remote = {
      uid: "admin-example",
      hasVideo: true,
      videoTrack: remoteVideo,
    };
    clients[0].subscribe.mockReturnValueOnce(subscription.promise);
    let publishing: Promise<void>;
    await act(async () => {
      publishing = clients[0].emit("user-published", remote, "video");
    });
    await act(async () => {
      await clients[0].emit("user-left", remote);
    });
    await act(async () => {
      subscription.resolve();
      await publishing;
    });

    expect(remoteVideo.play).not.toHaveBeenCalled();
    expect(remoteVideo.stop).toHaveBeenCalled();
    expect(screen.getByText("Waiting for Vehigo reviewer")).toBeTruthy();
  });
});

describe("verification workflow", () => {
  it.each(["approved", "rejected"] as const)(
    "receives a polled %s decision and closes the partner's devices",
    async (status) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      mocks.get.mockImplementation(
        async (
          url: string,
          options?: { params?: { credentials?: boolean } },
        ) => ({
          data:
            url === "/api/user/me"
              ? { id: "partner-example" }
              : options?.params?.credentials === false
                ? {
                    ...activeSession,
                    requesterRole: "partner",
                    status,
                    call: null,
                  }
                : { ...activeSession, requesterRole: "partner" },
        }),
      );
      render(<VideoKycExperience />);
      await act(async () => {
        await vi.dynamicImportSettled();
        await vi.advanceTimersByTimeAsync(0);
      });
      fireEvent.click(
        screen.getByRole("button", { name: "Join verification" }),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByRole("button", { name: "Leave call" })).toBeTruthy();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });

      expect(
        screen.getByRole("heading", {
          name:
            status === "approved"
              ? "Verification approved"
              : "Another call is required",
        }),
      ).toBeTruthy();
      expect(audio.close).toHaveBeenCalledOnce();
      expect(video.close).toHaveBeenCalledOnce();
      expect(clients[0].renewToken).not.toHaveBeenCalled();
      expect(mocks.dispatch).toHaveBeenCalled();
    },
  );

  it("allows recovery if a retry succeeds but loading its new credentials fails", async () => {
    mocks.get.mockResolvedValueOnce({
      data: {
        ...activeSession,
        requesterRole: "partner",
        status: "rejected",
        call: null,
      },
    });
    render(<VideoKycExperience />);
    const retryButton = await screen.findByRole("button", {
      name: "Request another call",
    });
    mocks.get.mockRejectedValueOnce(new Error("Network interrupted"));

    fireEvent.click(retryButton);

    const rejoinButton = await screen.findByRole("button", {
      name: "Rejoin call",
    });
    await screen.findByRole("alert");
    expect(screen.queryByText("Loading secure verification…")).toBeNull();
    fireEvent.click(rejoinButton);
    await screen.findByRole("button", { name: "Join verification" });
    expect(mocks.post).toHaveBeenCalledOnce();
    expect(mocks.post).toHaveBeenCalledWith("/api/video-kyc/session", {
      action: "retry",
    });
  });

  it("closes capture when an admin submits a rejection", async () => {
    mocks.post.mockResolvedValue({
      data: {
        status: "rejected",
        rejectionReason: "Please show the original document.",
      },
    });
    render(<VideoKycExperience partnerId="partner-example" />);
    await joinRoom();
    fireEvent.change(
      screen.getByRole("textbox", { name: "Video KYC rejection reason" }),
      { target: { value: "Please show the original document." } },
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Request another KYC call" }),
    );

    await screen.findByRole("heading", { name: "Another call is required" });
    expect(
      screen.queryByRole("region", { name: "Video verification room" }),
    ).toBeNull();
    await waitFor(() => expect(audio.close).toHaveBeenCalledOnce());
    await waitFor(() => expect(video.close).toHaveBeenCalledOnce());
    await waitFor(() => expect(clients[0].leave).toHaveBeenCalledOnce());
  });

  it("can leave and rejoin using fresh credentials and a new preview", async () => {
    render(<VideoKycExperience partnerId="partner-example" />);
    await joinRoom();
    fireEvent.click(screen.getByRole("button", { name: "Leave call" }));
    await screen.findByRole("heading", { name: "Call ended" });
    expect(audio.close).toHaveBeenCalledOnce();
    const replacementAudio = makeTrack();
    const replacementVideo = makeTrack();
    mocks.createMicrophoneAndCameraTracks.mockResolvedValueOnce([
      replacementAudio,
      replacementVideo,
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Rejoin call" }));

    await screen.findByRole("button", { name: "Join verification" });
    expect(mocks.createMicrophoneAndCameraTracks).toHaveBeenCalledTimes(2);
    expect(clients[1].join).not.toHaveBeenCalled();
    await joinRoom();
    expect(clients[1].publish).toHaveBeenCalledWith([
      replacementAudio,
      replacementVideo,
    ]);
    expect(mocks.get).toHaveBeenCalledTimes(4);
  });

  it("does not reopen a rejected call when an earlier token refresh finishes late", async () => {
    const refresh = deferred<{ data: VideoKycSession }>();
    mocks.post.mockResolvedValue({
      data: {
        status: "rejected",
        rejectionReason: "Please show the original document.",
      },
    });
    render(<VideoKycExperience partnerId="partner-example" />);
    await joinRoom();
    mocks.get.mockReturnValueOnce(refresh.promise);
    await act(async () => {
      await clients[0].emit("token-privilege-will-expire");
    });
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(3));
    fireEvent.change(
      screen.getByRole("textbox", { name: "Video KYC rejection reason" }),
      { target: { value: "Please show the original document." } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Request another KYC call" }),
    );
    await screen.findByRole("heading", { name: "Another call is required" });

    await act(async () => {
      refresh.resolve({ data: activeSession });
      await refresh.promise;
    });

    expect(
      screen.getByRole("heading", { name: "Another call is required" }),
    ).toBeTruthy();
    expect(mocks.createMicrophoneAndCameraTracks).toHaveBeenCalledOnce();
    expect(clients[0].renewToken).not.toHaveBeenCalled();
  });
});
