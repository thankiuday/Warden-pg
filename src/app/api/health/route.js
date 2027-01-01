import mongoose from "mongoose";
import { connectDB } from "@/lib/db.js";
import { getEnv } from "@/lib/env.js";
import { okResponse, errorResponse } from "@/lib/apiResponse.js";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await connectDB();
    const isConnected = mongoose.connection.readyState === 1;
    return okResponse(
      {
        status: isConnected ? "ok" : "degraded",
        dbState: mongoose.connection.readyState,
        appVersion: getEnv().appVersion,
        timestamp: new Date().toISOString(),
      },
      "Service healthy"
    );
  } catch (err) {
    return errorResponse("Database connection unavailable", 503, "DB_UNAVAILABLE", {
      appVersion: getEnv().appVersion,
    });
  }
}
