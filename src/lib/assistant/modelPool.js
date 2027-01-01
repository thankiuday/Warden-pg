import { MAX_MODEL_POOL_SIZE, OPENROUTER_FREE_ROUTER } from "./config.js";

const CATALOG_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const CATALOG_FETCH_TIMEOUT_MS = 4000;

const COOLDOWN_RATE_LIMIT_MS = 60_000; // 429
const COOLDOWN_NO_PROVIDER_MS = 5 * 60_000; // 404 / ZDR unavailable
const COOLDOWN_UPSTREAM_ERR_MS = 30_000; // 502 / 503 / timeout

const globalPoolState = globalThis;
if (!globalPoolState.__wardooModelPool) {
  globalPoolState.__wardooModelPool = {
    catalogCache: new Map(), // baseUrl -> { fetchedAt, models: [] }
    cooldowns: new Map(), // modelId -> expiresAtMs
  };
}

const PREFERRED_PREFIX_RANK = [
  "openrouter/free",
  "nvidia/",
  "z-ai/",
  "google/",
  "qwen/",
  "meta-llama/",
  "mistralai/",
  "deepseek/",
  "openai/",
];

function scoreFreeModel(m) {
  const id = String(m?.id || "");
  if (id === OPENROUTER_FREE_ROUTER) return 1000;
  let score = 0;
  const idx = PREFERRED_PREFIX_RANK.findIndex((p) => id.startsWith(p));
  if (idx !== -1) score += (PREFERRED_PREFIX_RANK.length - idx) * 20;
  const ctx = Number(m?.context_length || 0);
  if (ctx >= 100_000) score += 15;
  else if (ctx >= 32_000) score += 10;
  else if (ctx >= 8_000) score += 5;
  if (id.endsWith(":free")) score += 5;
  return score;
}

function isFreeAndToolCapable(m) {
  if (!m?.id || typeof m.id !== "string") return false;
  if (m.id === OPENROUTER_FREE_ROUTER) return true;
  const promptPrice = Number(m?.pricing?.prompt ?? NaN);
  const completionPrice = Number(m?.pricing?.completion ?? NaN);
  const isFree = promptPrice === 0 && completionPrice === 0;
  if (!isFree) return false;

  const params = Array.isArray(m?.supported_parameters) ? m.supported_parameters : [];
  if (!params.includes("tools")) return false;

  const modalities = Array.isArray(m?.architecture?.output_modalities)
    ? m.architecture.output_modalities
    : null;
  if (modalities && !modalities.includes("text")) return false;

  return true;
}

export function resetModelPoolState() {
  globalPoolState.__wardooModelPool.catalogCache.clear();
  globalPoolState.__wardooModelPool.cooldowns.clear();
}

export function markModelCooldown(modelId, { status = 0, errorCode = "", retryAfterHeader = "" } = {}) {
  if (!modelId) return;
  let durationMs = COOLDOWN_UPSTREAM_ERR_MS;

  if (status === 429 || errorCode === "ASSISTANT_UPSTREAM_BUSY") {
    const parsedRetry = Number(retryAfterHeader);
    if (Number.isFinite(parsedRetry) && parsedRetry > 0) {
      durationMs = Math.min(5 * 60_000, Math.max(15_000, Math.round(parsedRetry * 1000)));
    } else {
      durationMs = COOLDOWN_RATE_LIMIT_MS;
    }
  } else if (status === 404 || errorCode === "ASSISTANT_PROVIDER_UNAVAILABLE") {
    durationMs = COOLDOWN_NO_PROVIDER_MS;
  }

  globalPoolState.__wardooModelPool.cooldowns.set(modelId, Date.now() + durationMs);
}

export function getModelCooldownRemainingMs(modelId, now = Date.now()) {
  const expiresAt = globalPoolState.__wardooModelPool.cooldowns.get(modelId) || 0;
  return Math.max(0, expiresAt - now);
}

/**
 * Fetch and cache live ZDR + tool-capable FREE models from OpenRouter.
 * Always fails silently to [] if network/timeout fails so chat can proceed with configured/router models.
 */
export async function discoverFreeZdrToolModels({
  cfg,
  deadlineAt = Date.now() + CATALOG_FETCH_TIMEOUT_MS,
  fetchFn = fetch,
} = {}) {
  const cacheKey = cfg.baseUrl;
  const cached = globalPoolState.__wardooModelPool.catalogCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CATALOG_CACHE_TTL_MS) {
    return cached.models;
  }

  const remainingMs = Math.min(CATALOG_FETCH_TIMEOUT_MS, deadlineAt - Date.now());
  if (remainingMs <= 400) return cached?.models || [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), remainingMs);

  try {
    const res = await fetchFn(`${cfg.baseUrl}/models?zdr=true`, {
      method: "GET",
      headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
      signal: controller.signal,
    });
    if (!res.ok) return cached?.models || [];
    const json = await res.json().catch(() => null);
    const list = Array.isArray(json?.data) ? json.data : [];

    const filtered = list
      .filter(isFreeAndToolCapable)
      .sort((a, b) => scoreFreeModel(b) - scoreFreeModel(a))
      .map((m) => m.id);

    const deduped = Array.from(new Set(filtered)).slice(0, 12);
    globalPoolState.__wardooModelPool.catalogCache.set(cacheKey, {
      fetchedAt: Date.now(),
      models: deduped,
    });
    return deduped;
  } catch {
    return cached?.models || [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Build an ordered pool of up to 5 candidate models:
 *   1. OPENROUTER_MODEL (primary, if set)
 *   2. OPENROUTER_FALLBACK_MODELS (explicit env override list)
 *   3. Auto-discovered live free ZDR + tools models (when autoFreeModels is enabled)
 *   4. Built-in OpenRouter free router ("openrouter/free") as safety net when autoFreeModels is enabled
 *
 * Models currently on cooldown are moved to the back (never fully dropped if all 5 are cooling down).
 */
export async function resolveCandidateModels({
  cfg,
  deadlineAt,
  fetchFn = fetch,
} = {}) {
  const ordered = [];
  const add = (id) => {
    const clean = String(id || "").trim();
    if (!clean || ordered.includes(clean)) return;
    if (ordered.length < MAX_MODEL_POOL_SIZE) ordered.push(clean);
  };

  if (cfg.model) add(cfg.model);
  for (const m of cfg.fallbackModels || []) {
    add(m);
  }

  if (cfg.autoFreeModels && ordered.length < MAX_MODEL_POOL_SIZE) {
    const discovered = await discoverFreeZdrToolModels({ cfg, deadlineAt, fetchFn });
    for (const m of discovered) {
      add(m);
    }
    add(OPENROUTER_FREE_ROUTER);
  }

  // Fallback safety net if pool somehow ended empty
  if (ordered.length === 0) add(OPENROUTER_FREE_ROUTER);

  const now = Date.now();
  const healthy = [];
  const cooling = [];
  for (const id of ordered) {
    const rem = getModelCooldownRemainingMs(id, now);
    if (rem === 0) healthy.push(id);
    else cooling.push({ id, rem });
  }
  cooling.sort((a, b) => a.rem - b.rem);

  // Try healthy models first; if all 5 are cooling down, try the ones expiring soonest
  return [...healthy, ...cooling.map((c) => c.id)].slice(0, MAX_MODEL_POOL_SIZE);
}
