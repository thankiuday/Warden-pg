"use client";

import { z } from "zod";
import {
  collectDepositSchema,
  createAnnouncementSchema,
  createBedSchema,
  createClaimSchema,
  createExpenseSchema,
  createTicketSchema,
  indianPhoneSchema,
  loginSchema,
  meterReadingSchema,
  onboardTenantSchema,
  pinSchema,
  recoveryConfirmSchema,
  recoveryRequestSchema,
  refundDepositSchema,
  reserveBedSchema,
} from "@/lib/validators.js";

export const upiIdSchema = z
  .string()
  .trim()
  .regex(/^[\w.\-]{2,}@[a-zA-Z0-9.\-]{2,}$/, "Enter a valid UPI ID (e.g. name@okicici)");

export const upiReceiverSchema = z.object({
  receiverName: z.string().trim().min(2, "Account holder name must be at least 2 characters").max(100),
  upiId: upiIdSchema,
});

export const tenantProfileSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").or(z.literal("")),
  occupation: z.string().trim().max(120, "Occupation is too long").optional(),
  guardianName: z.string().trim().min(2, "Guardian name must be at least 2 characters").max(100),
  guardianPhone: indianPhoneSchema,
  permanentAddress: z.string().trim().min(5, "Address must be at least 5 characters").max(300),
});

export const onboardingIdentitySchema = z.object({
  name: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
  phone: indianPhoneSchema,
  email: z.string().trim().email("Enter a valid email address").or(z.literal("")),
  pin: pinSchema,
});

export const onboardingGuardianSchema = z.object({
  guardianName: z.string().trim().min(2, "Guardian name must be at least 2 characters").max(100),
  guardianPhone: indianPhoneSchema,
  permanentAddress: z.string().trim().min(5, "Permanent address must be at least 5 characters").max(300),
});

export function digitsOnly(value, maxLength) {
  const clean = String(value ?? "").replace(/\D/g, "");
  return typeof maxLength === "number" ? clean.slice(0, maxLength) : clean;
}

export function validateSchema(schema, input) {
  const parsed = schema.safeParse(input);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }
  const errors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path?.[0] ? String(issue.path[0]) : "_form";
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }
  return { valid: false, data: null, errors };
}

export {
  collectDepositSchema,
  createAnnouncementSchema,
  createBedSchema,
  createClaimSchema,
  createExpenseSchema,
  createTicketSchema,
  indianPhoneSchema,
  loginSchema,
  meterReadingSchema,
  onboardTenantSchema,
  pinSchema,
  recoveryConfirmSchema,
  recoveryRequestSchema,
  refundDepositSchema,
  reserveBedSchema,
};
