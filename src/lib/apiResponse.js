import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(message, statusCode = 400, errorCode = "BAD_REQUEST", details = null) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
  }
}

export function okResponse(data = null, message = "Success", status = 200) {
  return NextResponse.json(
    {
      success: true,
      message,
      errorCode: null,
      data,
    },
    { status }
  );
}

export function errorResponse(
  message = "Something went wrong",
  status = 400,
  errorCode = "ERROR",
  data = null
) {
  return NextResponse.json(
    {
      success: false,
      message,
      errorCode,
      data,
    },
    { status }
  );
}

/**
 * Centralized API error handler. Never leaks stack traces or internal DB details to clients.
 */
export function handleApiError(err) {
  if (err instanceof AppError) {
    return errorResponse(err.message, err.statusCode, err.errorCode, err.details);
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues?.[0];
    const field = firstIssue?.path?.join(".") || "input";
    return errorResponse(
      firstIssue ? `${field}: ${firstIssue.message}` : "Validation failed",
      400,
      "VALIDATION_ERROR",
      { issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }
    );
  }

  // Mongoose duplicate key error
  if (err && err.code === 11000) {
    const keys = Object.keys(err.keyPattern || {});
    if (keys.includes("utrNumber")) {
      return errorResponse(
        "This 12-digit UTR number has already been submitted.",
        409,
        "DUPLICATE_UTR"
      );
    }
    if (keys.includes("phone")) {
      return errorResponse("This mobile number is already registered.", 409, "DUPLICATE_PHONE");
    }
    if (keys.includes("currentTenantId") || keys.includes("bedNumber")) {
      return errorResponse("This bed is already occupied or reserved.", 409, "BED_CONFLICT");
    }
    return errorResponse("A conflicting duplicate record already exists.", 409, "DUPLICATE_RECORD");
  }

  // Mongoose validation error
  if (err && err.name === "ValidationError") {
    const first = Object.values(err.errors || {})[0];
    return errorResponse(first?.message || "Invalid data provided.", 400, "VALIDATION_ERROR");
  }

  // Mongoose CastError (invalid ObjectId)
  if (err && err.name === "CastError") {
    return errorResponse("Invalid resource identifier.", 400, "INVALID_ID");
  }

  console.error("[API_UNHANDLED_ERROR]", err?.message || err);
  return errorResponse(
    "Unable to process request right now. Please try again.",
    500,
    "INTERNAL_SERVER_ERROR"
  );
}
