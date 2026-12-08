import { z } from "zod";

/** UI checkbox → Omniware payment_options codes. "Card" offers the card tab plus debit-card-with-PIN. */
export const PAYMENT_METHOD_CODES = {
  UPI: ["upi"],
  Card: ["cc", "dp"],
  NetBanking: ["nb"],
  Wallet: ["w"],
} as const;
export type PaymentMethodKey = keyof typeof PAYMENT_METHOD_CODES;

/** Omniware accepts expiry_in_minutes between 15 and 10080 (7 days). */
export const LINK_VALIDITY_MINUTES = [15, 60, 24 * 60, 3 * 24 * 60, 7 * 24 * 60] as const;

const trimmed = (max: number) => z.string().trim().min(1).max(max);

export const PaymentLinkCreateSchema = z.object({
  bookingId: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional().nullable()),
  customerName: trimmed(255),
  customerPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{8,20}$/, "Enter a valid phone number"),
  customerEmail: z.string().trim().email("Enter a valid email address").max(255),
  customerCity: trimmed(255),
  customerZip: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, "PIN code must be 6 digits"),
  amount: z.coerce.number().int("Amount must be in whole rupees").min(1, "Amount must be at least ₹1"),
  expiryInMinutes: z.coerce
    .number()
    .int()
    .refine((v) => (LINK_VALIDITY_MINUTES as readonly number[]).includes(v), "Choose a valid link validity"),
  description: trimmed(255),
  paymentMethods: z
    .array(z.enum(Object.keys(PAYMENT_METHOD_CODES) as [PaymentMethodKey, ...PaymentMethodKey[]]))
    .min(1, "Select at least one payment method"),
  sendEmail: z.boolean().default(false),
});

export type PaymentLinkCreateInput = z.infer<typeof PaymentLinkCreateSchema>;
