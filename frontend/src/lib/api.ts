export interface AuthUser {
  id: string;
  email: string;
  name: string;
  created_at: string;
}

export interface AuthResponse {
  user: AuthUser;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export function getApiBaseUrl(): string {
  return import.meta.env.VITE_APP_BACKEND_URL?.trim().replace(/\/$/, "") || "/api";
}

const BASE_URL = getApiBaseUrl();
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

let onAuthenticationFailure: (() => void) | null = null;
let refreshInFlight: Promise<boolean> | null = null;

export function configureAuthenticationFailureHandler(handler: (() => void) | null): void {
  onAuthenticationFailure = handler;
}

type ApiFetchOptions = RequestInit & {
  skipAuthFailureRedirect?: boolean;
};

function makeUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

async function rawFetch(path: string, options: ApiFetchOptions = {}): Promise<Response> {
  const { skipAuthFailureRedirect: _, ...requestOptions } = options;
  const headers = new Headers(requestOptions.headers);
  if (requestOptions.body && !(requestOptions.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(makeUrl(path), {
    ...requestOptions,
    headers,
    credentials: "include",
  });
}

/** Fetch an API response, refreshing an expired access token at most once. */
export async function apiFetch(path: string, options: ApiFetchOptions = {}): Promise<Response> {
  const { skipAuthFailureRedirect = false, ...requestOptions } = options;
  const response = await rawFetch(path, requestOptions);
  if (response.status !== 401 || path.startsWith("/auth/")) return response;

  const refresh = async () => {
    try {
      const refreshResponse = await rawFetch("/auth/refresh", { method: "POST" });
      if (!refreshResponse.ok) return false;
      return true;
    } catch {
      return false;
    }
  };
  if (!refreshInFlight) {
    refreshInFlight = refresh().finally(() => { refreshInFlight = null; });
  }
  if (await refreshInFlight) {
    const retry = await rawFetch(path, requestOptions);
    if (retry.status !== 401) return retry;
  }

  if (!skipAuthFailureRedirect) onAuthenticationFailure?.();
  return response;
}

async function readResponse<T>(response: Response, fallback: string): Promise<T> {
  const contentType = response.headers.get("content-type") || "";
  let data: unknown = null;
  if (contentType.includes("application/json")) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else if (response.status >= 500) {
    throw new ApiError(`Server Error (${response.status}). Please try again.`, response.status);
  }

  if (!response.ok) {
    const message = typeof data === "object" && data !== null && "detail" in data
      ? String((data as { detail: unknown }).detail)
      : fallback;
    throw new ApiError(message, response.status, data);
  }
  return data as T;
}

async function apiRequest<T>(path: string, options: ApiFetchOptions = {}, fallback = "Request failed"): Promise<T> {
  return readResponse<T>(await apiFetch(path, options), fallback);
}

// Auth API calls
export function apiSignUp(name: string, email: string, password: string): Promise<AuthResponse> {
  return apiRequest<AuthResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
    skipAuthFailureRedirect: true,
  }, "Sign up failed");
}

export function apiSignIn(email: string, password: string): Promise<AuthResponse> {
  return apiRequest<AuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
    skipAuthFailureRedirect: true,
  }, "Sign in failed");
}

export async function apiLogout(): Promise<void> {
  await apiRequest<unknown>("/auth/logout", { method: "POST", skipAuthFailureRedirect: true }, "Sign out failed");
}

export async function apiGetMe(): Promise<AuthUser | null> {
  try {
    return await apiRequest<AuthUser>("/me", { skipAuthFailureRedirect: true }, "Unable to load your session");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

// Bias audit API
export async function apiBiasAudit(
  resumeText: string,
  jobDescription?: string | null,
  geminiApiKey?: string | null,
  modelName?: string
) {
  return apiRequest("/audit-bias", {
    method: "POST",
    body: JSON.stringify({ resumeText, jobDescription: jobDescription || null, geminiApiKey: geminiApiKey || null, modelName: modelName || DEFAULT_GEMINI_MODEL }),
  }, "Bias audit failed");
}

// Tailor Resume API
export async function apiTailorResume(
  resumeText: string,
  jobDescription: string,
  geminiApiKey?: string | null,
  modelName?: string
) {
  return apiRequest<{ tailoredResumeText: string }>("/tailor-resume", {
    method: "POST",
    body: JSON.stringify({ resumeText, jobDescription, geminiApiKey: geminiApiKey || null, modelName: modelName || DEFAULT_GEMINI_MODEL }),
  }, "Tailoring resume failed");
}

export async function apiResumeChat(params: {
  message: string;
  resumeText: string;
  jobDescription?: string | null;
  analysisResults: unknown;
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>;
  geminiApiKey: string;
  modelName?: string;
}) {
  const data = await apiRequest<{ message: string }>("/resume-chat", {
    method: "POST",
    body: JSON.stringify({
      resume: params.resumeText,
      jobDescription: params.jobDescription || null,
      analysisContext: params.analysisResults,
      messages: [...params.conversationHistory, { role: "user", content: params.message }],
      geminiApiKey: params.geminiApiKey,
      modelName: params.modelName || DEFAULT_GEMINI_MODEL,
    }),
  }, "Resume chat failed");
  return { reply: data.message };
}

export async function apiFetchAnalyses(mode?: string, limit = 100) {
  const params = new URLSearchParams();
  if (mode) params.set("mode", mode);
  params.set("limit", String(limit));
  return apiRequest(`/analyses?${params.toString()}`, {}, "Failed to fetch analyses");
}
