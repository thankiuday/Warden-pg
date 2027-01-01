import { z } from "zod";
import { handleApiError, okResponse } from "@/lib/apiResponse.js";
import { requireAuth } from "@/lib/rbac.js";
import { PushSubscription } from "@/models/index.js";

const subscribeSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(6).max(200),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url().max(1000),
});

export async function POST(request) {
  try {
    const { user: actor } = await requireAuth(request);
    const body = await request.json();
    const parsed = subscribeSchema.parse(body);

    const sub = await PushSubscription.findOneAndUpdate(
      { endpoint: parsed.endpoint },
      {
        $set: {
          userId: actor._id,
          role: actor.role,
          keys: parsed.keys,
          userAgent: String(request.headers.get("user-agent") || "").slice(0, 300),
        },
      },
      { upsert: true, new: true }
    );

    return okResponse({ subscribed: true, id: String(sub._id) }, "Push notifications enabled", 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request) {
  try {
    const { user: actor } = await requireAuth(request);
    const body = await request.json();
    const { endpoint } = unsubscribeSchema.parse(body);

    await PushSubscription.deleteOne({ endpoint, userId: actor._id });
    return okResponse({ unsubscribed: true }, "Push notifications disabled");
  } catch (err) {
    return handleApiError(err);
  }
}
