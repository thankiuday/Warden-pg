import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db.js";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth.js";
import { assertSameOrigin } from "@/lib/rbac.js";
import { handleApiError } from "@/lib/apiResponse.js";
import { Session } from "@/models/index.js";

export async function POST(request) {
  try {
    assertSameOrigin(request);
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value || null;
    if (token) {
      const payload = await verifySessionToken(token);
      if (payload?.jti) {
        await connectDB();
        await Session.updateOne(
          { jti: payload.jti, revokedAt: null },
          { $set: { revokedAt: new Date() } }
        );
      }
    }

    const res = NextResponse.json({
      success: true,
      message: "Logged out successfully",
      errorCode: null,
      data: null,
    });
    res.cookies.set(SESSION_COOKIE_NAME, "", {
      ...buildSessionCookieOptions(0),
      maxAge: 0,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
