import { getEnv } from "../env.js";
import { getIstCalendarParts } from "../ist.js";

export const ASSISTANT_NAME = "Wardoo AI";
export const EMERGENCY_NUMBER = "112";

export const MAX_MESSAGE_LENGTH = 600;
export const MAX_HISTORY_TURNS = 8;
export const MAX_HISTORY_ITEM_LENGTH = 600;
export const MAX_TOOL_ROUNDS = 3;
export const MAX_TOOL_CALLS_PER_ROUND = 4;

export const DEFAULT_MAX_OUTPUT_TOKENS = 800;
export const HARD_MAX_OUTPUT_TOKENS = 1200;
export const DEFAULT_SERVER_DEADLINE_MS = 25_000;
export const CLIENT_TIMEOUT_MS = 30_000;

export const BURST_RATE_LIMIT = { maxRequests: 10, windowMs: 60_000 };
export const HOURLY_RATE_LIMIT = { maxRequests: 30, windowMs: 60 * 60_000 };
export const DEFAULT_DAILY_LIMIT = 50;

export const MAX_MODEL_POOL_SIZE = 5;
export const OPENROUTER_FREE_ROUTER = "openrouter/free";
export const OPENROUTER_PROVIDER_OPTIONS = Object.freeze({
  data_collection: "deny",
  zdr: true,
  require_parameters: true,
});

function clampInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function parseModelList(raw) {
  if (!raw) return [];
  return String(raw)
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

export function getAssistantConfig() {
  const { assistant, appUrl } = getEnv();
  const enabled = Boolean(assistant?.enabled);
  const apiKey = String(assistant?.apiKey || "").trim();
  const model = String(assistant?.model || "").trim();
  const fallbackModels = parseModelList(assistant?.fallbackModels);
  const baseUrl = String(assistant?.baseUrl || "https://openrouter.ai/api/v1").replace(/\/+$/, "");

  const autoFreeRaw = assistant?.autoFreeModels;
  const autoFreeExplicitTrue = String(autoFreeRaw || "").toLowerCase() === "true";
  const autoFreeExplicitFalse = String(autoFreeRaw || "").toLowerCase() === "false";
  const isFreePrimary = !model || model === OPENROUTER_FREE_ROUTER || model.endsWith(":free");
  // Default ON for :free / openrouter/free models (or when explicitly enabled); OFF for paid primary models.
  const autoFreeModels = autoFreeExplicitFalse
    ? false
    : autoFreeExplicitTrue || isFreePrimary;

  const configured = Boolean(
    enabled && apiKey && (model || fallbackModels.length > 0 || autoFreeExplicitTrue)
  );

  return {
    enabled,
    configured,
    apiKey,
    model,
    fallbackModels,
    autoFreeModels,
    baseUrl,
    appUrl: appUrl || "http://localhost:3000",
    maxTokens: clampInt(assistant?.maxTokens, DEFAULT_MAX_OUTPUT_TOKENS, 128, HARD_MAX_OUTPUT_TOKENS),
    dailyLimit: clampInt(assistant?.dailyLimit, DEFAULT_DAILY_LIMIT, 1, 500),
    timeoutMs: clampInt(assistant?.timeoutMs, DEFAULT_SERVER_DEADLINE_MS, 2000, DEFAULT_SERVER_DEADLINE_MS),
  };
}

export function isAssistantConfigured() {
  return getAssistantConfig().configured;
}

export function getAssistantDailyKey(userId, now = new Date()) {
  const { dateKey } = getIstCalendarParts(now);
  return `wardoo-day:${userId}:${dateKey}`;
}
