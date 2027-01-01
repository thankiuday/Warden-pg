import { z } from "zod";
import { AppError, handleApiError, okResponse } from "@/lib/apiResponse.js";
import { checkRateLimit } from "@/lib/rateLimit.js";
import { requireRole } from "@/lib/rbac.js";
import { getEffectiveSettingsForBuilding } from "@/lib/services/buildingService.js";
import {
  BURST_RATE_LIMIT,
  EMERGENCY_NUMBER,
  getAssistantConfig,
  getAssistantDailyKey,
  HOURLY_RATE_LIMIT,
  MAX_MESSAGE_LENGTH,
} from "@/lib/assistant/config.js";
import {
  detectUrgentSafetyIssue,
  normalizeHistoryForModel,
  sanitizeUserMessageForModel,
} from "@/lib/assistant/safety.js";
import { buildCallStaffCardForTenant, executeTenantTool } from "@/lib/assistant/tools.js";
import { buildWardooSystemPrompt, runWardooConversation } from "@/lib/assistant/openrouter.js";

export const dynamic = "force-dynamic";

const historyItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  // Old history turns are truncated cleanly rather than rejected
  content: z.string(),
});

const chatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Please enter a question.")
    .max(MAX_MESSAGE_LENGTH, `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`),
  history: z.array(historyItemSchema).optional().default([]),
});

export async function POST(request) {
  const startedAt = Date.now();
  try {
    // 1. Strictly TENANT only + existing auth, session revocation, tokenVersion, and CSRF checks
    const { user: actor } = await requireRole(request, ["TENANT"]);

    // 2. Feature flag & server config check
    const cfg = getAssistantConfig();
    if (!cfg.configured) {
      throw new AppError(
        "Wardoo AI is currently unavailable. Please use the portal tabs or contact your Warden.",
        503,
        "FEATURE_DISABLED"
      );
    }

    // 3. Per-user burst, hourly, and IST daily caps
    const userIdStr = String(actor._id);
    const burst = checkRateLimit(`wardoo-min:${userIdStr}`, BURST_RATE_LIMIT);
    if (!burst.allowed) {
      throw new AppError(
        `Too many messages. Please wait ${burst.retryAfterSeconds}s and try again.`,
        429,
        "RATE_LIMITED"
      );
    }

    const hourly = checkRateLimit(`wardoo-hr:${userIdStr}`, HOURLY_RATE_LIMIT);
    if (!hourly.allowed) {
      throw new AppError(
        `You've reached the hourly limit for Wardoo AI. Please try again in ${Math.ceil(hourly.retryAfterSeconds / 60)} min.`,
        429,
        "RATE_LIMITED"
      );
    }

    const dailyKey = getAssistantDailyKey(userIdStr);
    const daily = checkRateLimit(dailyKey, {
      maxRequests: cfg.dailyLimit,
      windowMs: 24 * 60 * 60 * 1000,
    });
    if (!daily.allowed) {
      throw new AppError(
        `You've reached today's Wardoo AI limit (${cfg.dailyLimit} messages). It resets tomorrow — please use the portal tabs or contact your Warden.`,
        429,
        "DAILY_LIMIT_REACHED"
      );
    }

    // 4. Parse & validate request body (new message max 600 chars; old history truncated safely)
    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      throw new AppError("Invalid JSON request body.", 400, "INVALID_JSON");
    }

    const parsed = chatRequestSchema.parse(rawBody);
    const deadlineAt = startedAt + cfg.timeoutMs;

    // 5. Urgent phrase pre-check (specific phrases only; never single words like help/gas/bijli/paani/police)
    const urgent = detectUrgentSafetyIssue(parsed.message);
    const safeHistory = normalizeHistoryForModel(parsed.history);
    const safeUserMessage = sanitizeUserMessageForModel(parsed.message, MAX_MESSAGE_LENGTH);

    // Fetch policy number for prompt (notice period) & urgent call-staff card up front
    const [settings, urgentStaffRes] = await Promise.all([
      getEffectiveSettingsForBuilding(actor.currentBuildingId).catch(() => null),
      urgent
        ? buildCallStaffCardForTenant(actor, { roleFilter: "ALL", urgent: true }).catch(() => null)
        : Promise.resolve(null),
    ]);

    const initialCards = urgentStaffRes?.card
      ? [urgentStaffRes.card]
      : urgent
        ? [
            {
              type: "call_staff",
              urgent: true,
              emergencyNumber: EMERGENCY_NUMBER,
              title: "Call Staff / Emergency Now",
              contacts: [],
            },
          ]
        : [];

    const systemPrompt = buildWardooSystemPrompt({
      urgent,
      policyNoticePeriodDays: Number(settings?.noticePeriodDays ?? 30),
    });

    // 6. Execute OpenRouter tool-calling loop within single 25s server deadline
    try {
      const result = await runWardooConversation({
        cfg,
        systemPrompt,
        history: safeHistory,
        userMessage: safeUserMessage,
        initialCards,
        urgent,
        deadlineAt,
        executeTool: ({ toolName, rawArgs }) =>
          executeTenantTool({ toolName, rawArgs, actor }),
      });

      if (result.fallbackCount > 0) {
        console.info("[WARDOO_AI_FAILOVER]", {
          modelUsed: result.modelUsed,
          attemptedModels: result.attemptedModels,
          fallbackCount: result.fallbackCount,
          latencyMs: Date.now() - startedAt,
        });
      }

      return okResponse({
        reply: result.reply,
        cards: result.cards,
        urgent,
        emergencyNumber: urgent ? EMERGENCY_NUMBER : null,
        remainingToday: daily.remaining,
        truncated: result.truncated,
      });
    } catch (aiErr) {
      // Log safe metadata only — NEVER log message content, replies, or tool payloads
      console.error("[WARDOO_AI_ERROR]", {
        code: aiErr?.errorCode || "UNKNOWN",
        status: aiErr?.statusCode || 500,
        urgent,
        latencyMs: Date.now() - startedAt,
      });

      // On urgent emergencies, ALWAYS deliver the call-staff card + 112 fallback even if AI fails
      if (urgent) {
        return okResponse({
          reply: `Please stay safe! For any immediate danger, call ${EMERGENCY_NUMBER} right now. Use the Call-Staff card above to contact PG staff immediately.`,
          cards: initialCards,
          urgent: true,
          emergencyNumber: EMERGENCY_NUMBER,
          remainingToday: daily.remaining,
          degraded: true,
        });
      }

      throw aiErr;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
