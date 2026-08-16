import {
  Agent,
  fetch as undiciFetch,
  type RequestInfo as UndiciRequestInfo,
  type RequestInit as UndiciRequestInit,
} from "undici";

const googleOAuthDispatcher = new Agent({
  connect: {
    family: 4,
    timeout: 3_000,
  },
});

function isConnectTimeout(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("cause" in error)) {
    return false;
  }

  const { cause } = error;

  return (
    typeof cause === "object" &&
    cause !== null &&
    "code" in cause &&
    cause.code === "UND_ERR_CONNECT_TIMEOUT"
  );
}

function fetchWithGoogleDispatcher(
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): ReturnType<typeof fetch> {
  return undiciFetch(input as unknown as UndiciRequestInfo, {
    ...(init as unknown as UndiciRequestInit | undefined),
    dispatcher: googleOAuthDispatcher,
  }) as unknown as ReturnType<typeof fetch>;
}

/**
 * Keeps Google OAuth traffic on IPv4 for networks that advertise IPv6 without
 * routing it, bounds connection setup, and retries only before a connection is
 * established. The override stays scoped to this provider.
 */
export async function googleOAuthFetch(
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): ReturnType<typeof fetch> {
  const retryInput = input instanceof Request ? input.clone() : input;

  try {
    return await fetchWithGoogleDispatcher(input, init);
  } catch (error) {
    if (!isConnectTimeout(error)) {
      throw error;
    }

    // oauth4webapi uses replayable URLSearchParams for its token request body.
    return fetchWithGoogleDispatcher(retryInput, init);
  }
}
