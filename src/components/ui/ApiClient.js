"use client";

export class ApiClientError extends Error {
  constructor(message, status = 400, errorCode = "ERROR", fieldErrors = null) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
    this.fieldErrors = fieldErrors;
  }
}

const DEFAULT_TIMEOUT_MS = 20_000;
let isRedirectingToLogin = false;

function isPlainJsonObject(value) {
  if (!value || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export async function apiFetch(url, options = {}) {
  const { body, headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS, signal: userSignal, ...rest } = options;

  const finalHeaders = { ...headers };
  let finalBody = body;

  if (isPlainJsonObject(body) || Array.isArray(body)) {
    const hasContentType = Object.keys(finalHeaders).some(
      (k) => k.toLowerCase() === "content-type"
    );
    if (!hasContentType) {
      finalHeaders["Content-Type"] = "application/json";
    }
    finalBody = JSON.stringify(body);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const onUserAbort = () => controller.abort();
  if (userSignal) {
    if (userSignal.aborted) controller.abort();
    else userSignal.addEventListener("abort", onUserAbort, { once: true });
  }

  let res;
  try {
    res = await fetch(url, {
      ...rest,
      headers: finalHeaders,
      body: finalBody,
      credentials: "same-origin",
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new ApiClientError(
        "Request timed out. Please check your connection and try again.",
        0,
        "TIMEOUT"
      );
    }
    if (err?.name === "AbortError") {
      throw new ApiClientError("Request cancelled.", 0, "ABORTED");
    }
    throw new ApiClientError(
      "Network unavailable. Please check your internet connection.",
      0,
      "NETWORK_ERROR"
    );
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (userSignal) userSignal.removeEventListener("abort", onUserAbort);
  }

  if (res.status === 204) {
    return null;
  }

  let json = null;
  try {
    json = await res.json();
  } catch {
    if (!res.ok) {
      throw new ApiClientError("Unexpected server response. Please retry.", res.status, "HTTP_ERROR");
    }
    return null;
  }

  if (!res.ok || json?.success === false) {
    const isAuthCredentialEndpoint =
      url.includes("/api/auth/login") ||
      url.includes("/api/auth/logout") ||
      url.includes("/api/auth/recovery/");
    const shouldRedirectToLogin =
      !isAuthCredentialEndpoint &&
      (res.status === 401 ||
        (url.includes("/api/auth/me") && json?.errorCode === "ACCOUNT_INACTIVE"));
    if (
      shouldRedirectToLogin &&
      typeof window !== "undefined" &&
      window.location.pathname !== "/login" &&
      !isRedirectingToLogin
    ) {
      isRedirectingToLogin = true;
      const next = `${window.location.pathname}${window.location.search}`;
      const qs = next && next.startsWith("/") && !next.startsWith("//")
        ? `?next=${encodeURIComponent(next)}`
        : "";
      window.location.href = `/login${qs}`;
    }
    const friendlyFallback =
      res.status === 401
        ? "Invalid credentials or session expired. Please sign in again."
        : res.status === 403
          ? "You do not have permission to perform this action."
          : res.status === 404
            ? "The requested record could not be found."
            : res.status === 429
              ? "Too many requests. Please wait a moment and try again."
              : res.status >= 500
                ? "Something went wrong on our side. Please try again in a moment."
                : "Could not complete this action. Please check your details and try again.";

    throw new ApiClientError(
      json?.message || friendlyFallback,
      res.status,
      json?.errorCode || "API_ERROR",
      json?.errors || json?.issues || null
    );
  }

  return json.data;
}
