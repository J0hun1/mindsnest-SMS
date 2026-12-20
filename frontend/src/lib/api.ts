export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") || "/api/v1";

export const SYNAPSE_APP_URL =
  import.meta.env.VITE_SYNAPSE_APP_URL || "https://app.mnrcdavao.com";

export interface ApiErrorPayload {
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let inMemoryAccessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

/**
 * Single-flight refresh helper: prevents concurrent 401 retries from racing
 * against rotated refresh tokens (which would trigger reuse detection).
 */
async function attemptSingleFlightRefresh(): Promise<string | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const resp = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (!resp.ok) {
        inMemoryAccessToken = null;
        return null;
      }
      const data = (await resp.json()) as { access_token?: string };
      const nextToken = data.access_token ?? null;
      inMemoryAccessToken = nextToken;
      return nextToken;
    } catch {
      inMemoryAccessToken = null;
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

interface ApiFetchOptions extends RequestInit {
  skipAuthRefresh?: boolean;
}

export async function apiFetch<T>(path: string, init: ApiFetchOptions = {}): Promise<T> {
  const { skipAuthRefresh = false, ...fetchInit } = init;

  const execute = async (tokenOverride?: string | null): Promise<Response> => {
    const headers = new Headers(fetchInit.headers);
    const activeToken = tokenOverride !== undefined ? tokenOverride : inMemoryAccessToken;
    if (activeToken) {
      headers.set("Authorization", `Bearer ${activeToken}`);
    }
    if (!(fetchInit.body instanceof FormData) && fetchInit.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    return fetch(`${API_BASE_URL}${path}`, {
      ...fetchInit,
      headers,
      credentials: "include",
    });
  };

  let response = await execute();

  if (
    response.status === 401 &&
    !skipAuthRefresh &&
    !path.startsWith("/auth/refresh") &&
    !path.startsWith("/auth/login")
  ) {
    const renewedToken = await attemptSingleFlightRefresh();
    if (renewedToken) {
      response = await execute(renewedToken);
    }
  }

  if (!response.ok) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = (await response.json()) as ApiErrorPayload;
    } catch {
      // Non-JSON error response
    }
    throw new ApiError(
      response.status,
      payload?.error?.code ?? "REQUEST_FAILED",
      payload?.error?.message ?? response.statusText,
      payload?.error?.details,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function apiFetchBlob(
  path: string,
): Promise<{ blob: Blob; contentDisposition: string | null }> {
  const execute = async (tokenOverride?: string | null): Promise<Response> => {
    const headers = new Headers();
    const activeToken = tokenOverride !== undefined ? tokenOverride : inMemoryAccessToken;
    if (activeToken) {
      headers.set("Authorization", `Bearer ${activeToken}`);
    }
    return fetch(`${API_BASE_URL}${path}`, {
      method: "GET",
      headers,
      credentials: "include",
    });
  };

  let response = await execute();

  if (response.status === 401) {
    const renewedToken = await attemptSingleFlightRefresh();
    if (renewedToken) {
      response = await execute(renewedToken);
    }
  }

  if (!response.ok) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = (await response.json()) as ApiErrorPayload;
    } catch {
      // Non-JSON error response
    }
    throw new ApiError(
      response.status,
      payload?.error?.code ?? "REQUEST_FAILED",
      payload?.error?.message ?? response.statusText,
      payload?.error?.details,
    );
  }

  return {
    blob: await response.blob(),
    contentDisposition: response.headers.get("content-disposition"),
  };
}
