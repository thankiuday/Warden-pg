import { z } from "zod";

export const indianPhoneSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");

export const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "PIN must be exactly 4 digits");

export const recoveryCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Recovery code must be 6 digits");

export const utrSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^\d{12}$/, "UTR must be a valid 12-digit transaction reference");

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Invalid identifier");

export const monthKeySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must be in YYYY-MM format");

export const loginSchema = z.object({
  phone: indianPhoneSchema,
  pin: pinSchema,
});

export const recoveryRequestSchema = z.object({
  phone: indianPhoneSchema,
});

export const recoveryConfirmSchema = z.object({
  phone: indianPhoneSchema,
  code: recoveryCodeSchema,
  newPin: pinSchema,
});

export const pinResetByStaffSchema = z.object({
  newPin: pinSchema,
});

export const pinChangeSchema = z
  .object({
    currentPin: pinSchema,
    newPin: pinSchema,
  })
  .refine((data) => data.currentPin !== data.newPin, {
    message: "New PIN must be different from your current PIN",
    path: ["newPin"],
  });

export const softDeleteAccountSchema = z.object({
  reason: z.string().trim().max(300).optional().default(""),
});

export const permanentDeleteAccountSchema = z.object({
  confirm: z.literal("DELETE", {
    errorMap: () => ({ message: 'Type "DELETE" to confirm permanent deletion.' }),
  }),
});

export const createBuildingSchema = z.object({
  name: z.string().trim().min(2, "Building name must be at least 2 characters").max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{1,12}$/, "Code must be 1-12 uppercase letters, digits, or hyphens"),
  address: z.string().trim().max(300).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  landmark: z.string().trim().max(120).optional().default(""),
  totalFloors: z.coerce.number().int().min(1).max(30).default(1),
  genderPolicy: z.enum(["BOYS", "GIRLS", "CO_LIVING"]).default("CO_LIVING"),
  notes: z.string().trim().max(400).optional().default(""),
  wifiSsid: z.string().trim().max(100).optional().default(""),
  wifiPassword: z.string().trim().max(100).optional().default(""),
  electricityRateRupees: z.union([z.coerce.number().min(0).max(100), z.literal(""), z.null()]).optional(),
  electricityFreeUnitsPerRoom: z.union([z.coerce.number().min(0).max(1000), z.literal(""), z.null()]).optional(),
  electricitySharingPolicy: z.enum(["EQUAL_ROOMMATES", "PRORATA_DAYS", ""]).optional().default(""),
  utilityBillingCycle: z.enum(["BI_MONTHLY", "MONTHLY"]).optional().default("BI_MONTHLY"),
  houseRules: z.array(z.string().trim().max(300)).max(50).optional(),
});

export const updateBuildingSchema = createBuildingSchema.partial().extend({
  status: z.enum(["ACTIVE", "MAINTENANCE", "ARCHIVED"]).optional(),
});

export const createRoomWithBedsSchema = z.object({
  floor: z.coerce.number().int().min(0).max(30),
  roomNumber: z.string().trim().min(1).max(20),
  sharingType: z.enum(["SINGLE", "DOUBLE", "TRIPLE", "QUAD", "DORM"]).default("DOUBLE"),
  roomType: z.enum(["AC", "NON_AC"]).default("NON_AC"),
  baseRentRupees: z.coerce.number().min(0).max(500000),
  bedCount: z.coerce.number().int().min(1).max(20).optional(),
  attachedBathroom: z.boolean().optional().default(true),
  hasBalcony: z.boolean().optional().default(false),
  notes: z.string().trim().max(300).optional().default(""),
});

export const bulkCreateRoomsSchema = z.object({
  floor: z.coerce.number().int().min(0).max(30),
  prefix: z.string().trim().max(10).optional().default(""),
  startNumber: z.coerce.number().int().min(1).max(9999),
  count: z.coerce.number().int().min(1).max(50),
  padLength: z.coerce.number().int().min(0).max(4).optional().default(0),
  sharingType: z.enum(["SINGLE", "DOUBLE", "TRIPLE", "QUAD", "DORM"]).default("DOUBLE"),
  roomType: z.enum(["AC", "NON_AC"]).default("NON_AC"),
  baseRentRupees: z.coerce.number().min(0).max(500000),
  dormBedCount: z.coerce.number().int().min(2).max(16).optional().default(6),
  attachedBathroom: z.boolean().optional().default(true),
  hasBalcony: z.boolean().optional().default(false),
});

export const updateRoomEntitySchema = z.object({
  roomNumber: z.string().trim().min(1).max(20).optional(),
  floor: z.coerce.number().int().min(0).max(30).optional(),
  sharingType: z.enum(["SINGLE", "DOUBLE", "TRIPLE", "QUAD", "DORM"]).optional(),
  roomType: z.enum(["AC", "NON_AC"]).optional(),
  baseRentRupees: z.coerce.number().min(0).max(500000).optional(),
  applyRentToCurrentTenants: z.boolean().optional().default(false),
  attachedBathroom: z.boolean().optional(),
  hasBalcony: z.boolean().optional(),
  status: z.enum(["ACTIVE", "MAINTENANCE", "INACTIVE"]).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const createBedSchema = z.object({
  buildingId: z.string().optional(),
  roomId: z.string().optional(),
  floor: z.coerce.number().int().min(0).max(30),
  roomNumber: z.string().trim().min(1).max(20),
  bedNumber: z.string().trim().min(1).max(20),
  sharingType: z.enum(["SINGLE", "DOUBLE", "TRIPLE", "QUAD", "DORM"]),
  roomType: z.enum(["AC", "NON_AC"]).default("NON_AC"),
  baseRentRupees: z.coerce.number().min(0).max(500000),
  status: z.enum(["VACANT", "MAINTENANCE"]).optional(),
});

export const reserveBedSchema = z.object({
  bedId: z.string().min(1),
  reservedForName: z.string().trim().min(2).max(100),
  reservedForPhone: indianPhoneSchema,
  advanceAmountRupees: z.coerce.number().min(0).max(500000),
  expectedCheckInDate: z.string().min(8),
  reservationNotes: z.string().trim().max(300).optional(),
});

export const onboardTenantSchema = z.object({
  bedId: z.string().min(1),
  name: z.string().trim().min(2).max(100),
  phone: indianPhoneSchema,
  email: z.string().trim().email("Enter a valid email").or(z.literal("")).optional(),
  pin: pinSchema,
  occupation: z.string().trim().max(120).optional(),
  guardianName: z.string().trim().min(2).max(100),
  guardianPhone: indianPhoneSchema,
  permanentAddress: z.string().trim().min(5).max(300),
  kycIdNumber: z.string().trim().min(4).max(30).optional(),
  policeVerificationStatus: z.enum(["PENDING", "SUBMITTED", "VERIFIED", "REJECTED"]).optional(),
  joiningDate: z.string().min(8),
  monthlyRentRupees: z.coerce.number().min(500).max(500000),
  collectDeposit: z.boolean().optional(),
  securityDepositRupees: z.coerce.number().min(0).max(1000000),
  depositCollectedNow: z.boolean().optional().default(true),
  depositPaymentMode: z.enum(["UPI", "CASH", "BANK_TRANSFER"]).optional().default("UPI"),
  depositReceivedBy: z.enum(["OWNER", "WARDEN"]).optional().default("OWNER"),
  depositPaymentRef: z.string().trim().max(60).optional().default(""),
  depositTerms: z.string().trim().max(300).optional().default(""),
  billingCycleType: z.enum(["FIXED_FIRST", "ROLLING_ANNIVERSARY"]).default("ROLLING_ANNIVERSARY"),
  advanceAdjustedRupees: z.coerce.number().min(0).max(500000).optional(),
  initialPaymentStatus: z.enum(["UNPAID", "PAID", "PARTIAL"]).optional().default("UNPAID"),
  initialPaymentAmountRupees: z.coerce.number().min(0).max(500000).optional(),
  initialPaymentMode: z.enum(["UPI", "CASH"]).optional().default("UPI"),
  initialPaymentReceivedBy: z.enum(["OWNER", "WARDEN"]).optional().default("OWNER"),
  initialPaymentUtr: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^\d{12}$/, "UTR must be a valid 12-digit transaction reference")
    .optional()
    .default(""),
});

export const shiftRoomSchema = z.object({
  targetBedId: z.string().min(1),
  effectiveDate: z.string().min(8),
  newMonthlyRentRupees: z.coerce.number().min(0).max(500000).optional(),
  reason: z.string().trim().max(300).optional(),
});

export const checkoutTenantSchema = z.object({
  checkoutDate: z.string().min(8),
  advanceAdjustmentRupees: z.coerce.number().min(0).max(500000).default(0),
  damagesRupees: z.coerce.number().min(0).max(500000).default(0),
  noticePenaltyRupees: z.coerce.number().min(0).max(500000).default(0),
  refundPaidNow: z.boolean().optional().default(true),
  refundMode: z.enum(["UPI", "CASH", "BANK_TRANSFER"]).optional().default("UPI"),
  refundUtr: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(400).optional(),
  agreedRefundNotes: z.string().trim().max(400).optional(),
});

export const collectDepositSchema = z.object({
  amountRupees: z.coerce.number().min(1).max(1000000),
  paymentMode: z.enum(["UPI", "CASH", "BANK_TRANSFER"]).default("UPI"),
  receivedBy: z.enum(["OWNER", "WARDEN"]).default("OWNER"),
  paymentRef: z.string().trim().max(60).optional().default(""),
  terms: z.string().trim().max(300).optional(),
  collectedDate: z.string().optional(),
  note: z.string().trim().max(300).optional().default(""),
});

export const refundDepositSchema = z.object({
  refundMode: z.enum(["UPI", "CASH", "BANK_TRANSFER"]).default("UPI"),
  refundUtr: z.string().trim().max(60).optional().default(""),
  refundDate: z.string().optional(),
  notes: z.string().trim().max(300).optional().default(""),
});

export const createClaimSchema = z.object({
  subscriptionId: z.string().min(1),
  amountRupees: z.coerce.number().positive().max(500000),
  paidTo: z.enum(["OWNER", "WARDEN"]),
  receiverId: z.string().optional(),
  utrNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^\d{12}$/, "UTR must be a valid 12-digit transaction reference")
    .optional()
    .default(""),
});

export const createExpenseSchema = z.object({
  billingMonth: monthKeySchema.optional(),
  amountRupees: z.coerce.number().min(1).max(1000000),
  category: z.enum(["MAINTENANCE", "WATER_UTILITIES", "GROCERIES_MESS", "HOUSEKEEPING", "OTHER"]),
  paidFrom: z.enum(["WARDEN_CASH", "OWNER_DIRECT", "PG_BANK"]).default("WARDEN_CASH"),
  note: z.string().trim().min(3).max(400),
});

export const createTicketSchema = z.object({
  category: z.enum(["MAINTENANCE", "FOOD_MESS", "BILLING_QUERY", "LEAVE_NOTICE", "DIRECT_OWNER"]),
  urgency: z.enum(["NORMAL", "URGENT"]).default("NORMAL"),
  subject: z.string().trim().min(3).max(140),
  description: z.string().trim().min(5).max(2000),
});

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(140),
  message: z.string().trim().min(5).max(2000),
  priority: z.enum(["INFO", "URGENT"]).default("INFO"),
  isPinned: z.boolean().default(false),
  expiresAt: z.string().nullable().optional(),
});

export const meterReadingSchema = z.object({
  roomNumber: z.string().trim().min(1).max(20),
  billingMonth: monthKeySchema,
  periodStart: monthKeySchema.optional(),
  periodEnd: monthKeySchema.optional(),
  entryMode: z.enum(["METER_DIFF", "DIRECT_UNITS"]).optional().default("METER_DIFF"),
  currentReading: z.coerce.number().min(0).optional(),
  previousReading: z.coerce.number().min(0).optional(),
  unitsConsumed: z.coerce.number().min(0).optional(),
  ratePerUnitRupees: z.coerce.number().min(0).max(100).optional(),
  isMeterReset: z.preprocess((v) => v === true || v === "true", z.boolean()).default(false),
  resetBaseReading: z.coerce.number().min(0).default(0),
  approveImmediately: z.preprocess((v) => v === true || v === "true", z.boolean()).optional().default(false),
  notes: z.string().trim().max(300).optional().default(""),
});

export const buildingUtilityBillSchema = z
  .object({
    buildingId: objectIdSchema,
    billingCycle: z.enum(["BI_MONTHLY", "MONTHLY"]).default("BI_MONTHLY"),
    periodStart: monthKeySchema,
    periodEnd: monthKeySchema,
    totalUnits: z.union([z.coerce.number().min(0), z.literal(""), z.null()]).optional(),
    billAmountRupees: z.coerce.number().min(1, "Bill amount must be at least ₹1").max(10000000),
    dueDate: z.string().optional().default(""),
    status: z.enum(["UNPAID", "PAID"]).optional().default("UNPAID"),
    paymentRef: z.string().trim().max(80).optional().default(""),
    notes: z.string().trim().max(400).optional().default(""),
  })
  .refine((d) => d.periodEnd >= d.periodStart, {
    message: "End month must be the same or after start month",
    path: ["periodEnd"],
  });

export const updateUtilityBillSchema = z.object({
  totalUnits: z.union([z.coerce.number().min(0), z.literal(""), z.null()]).optional(),
  billAmountRupees: z.coerce.number().min(1).max(10000000).optional(),
  dueDate: z.string().optional(),
  status: z.enum(["UNPAID", "PAID"]).optional(),
  paymentRef: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(400).optional(),
});

export const createAcBillPaymentSchema = z.object({
  paymentScope: z.enum(["SELF", "ALL_ROOMMATES"]).default("SELF"),
  receiverId: z.string().optional(),
  utrNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^$|^\d{12}$/, "UTR must be a valid 12-digit transaction reference")
    .optional()
    .default(""),
});

export const settleWardenCashSchema = z.object({
  amountRupees: z.coerce
    .number({ invalid_type_error: "Enter a valid settlement amount" })
    .finite()
    .min(1, "Settlement amount must be at least ₹1")
    .max(500000, "Settlement amount cannot exceed ₹5,00,000"),
  referenceNumber: z.string().trim().max(64).optional().default(""),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Settlement idempotency key is required")
    .max(128),
  wardenId: objectIdSchema.nullable().optional(),
  note: z.string().trim().max(300).optional().default(""),
});

export const verifyDecisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  rejectionReason: z.string().trim().max(300).optional().default(""),
});

export const updateSettingsSchema = z.object({
  pgName: z.string().trim().min(2).max(120).optional(),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(80).optional(),
  contactPhone: z.string().trim().max(20).optional(),
  contactEmail: z.string().trim().email("Invalid email").or(z.literal("")).optional(),
  wifiSsid: z.string().trim().max(100).optional(),
  wifiPassword: z.string().trim().max(100).optional(),
  defaultBillingCycleType: z.enum(["FIXED_FIRST", "ROLLING_ANNIVERSARY"]).optional(),
  electricitySharingPolicy: z.enum(["EQUAL_ROOMMATES", "PRORATA_DAYS"]).optional(),
  houseRules: z.array(z.string().trim().max(300)).max(50).optional(),
  fixedBillingDay: z.coerce.number().int().min(1).max(28).optional(),
  paymentGraceDays: z.coerce.number().int().min(0).max(15).optional(),
  overdueRepeatDays: z.coerce.number().int().min(1).max(14).optional(),
  securityDepositEnabled: z.boolean().optional(),
  defaultSecurityDepositMonths: z.coerce.number().min(0).max(12).optional(),
  noticePeriodDays: z.coerce.number().int().min(0).max(180).optional(),
  noticePenaltyDays: z.coerce.number().int().min(0).max(180).optional(),
  electricityRateRupees: z.coerce.number().finite().min(0).max(100).optional(),
  electricityFreeUnitsPerRoom: z.coerce.number().finite().min(0).max(1000).optional(),
  allowPartialPayments: z.boolean().optional(),
  requirePaymentScreenshot: z.boolean().optional(),
  reminderDaysBeforeDue: z.coerce.number().int().min(1).max(15).optional(),
  emailNotificationsEnabled: z.boolean().optional(),
});
