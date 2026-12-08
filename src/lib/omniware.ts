import crypto from "crypto";
import { ApiError } from "@/lib/apiError";

/**
 * Thin server-only client for the Omniware payment gateway (see "Omniware Payment Gateway
 * Integration Guide" v2.0.1). Only the endpoints D2D actually uses are wrapped:
 *  - §4   getpaymentrequesturl   — two-step hosted payment page URL (no card data touches our servers)
 *  - §4.4 expirepaymentrequesturl — cancel a link before it expires on its own
 *  - §6   paymentstatus           — authoritative status lookup, used to confirm every success
 * Never import this from a "use client" file — it reads OMNIWARE_SALT, which must never reach a browser.
 */

export type OmniwareParams = Record<string, string | number | null | undefined>;

interface OmniwareConfig {
  baseUrl: string;
  apiKey: string;
  salt: string;
  mode: "TEST" | "LIVE";
}

export function isOmniwareConfigured(): boolean {
  return Boolean(process.env.OMNIWARE_API_URL && process.env.OMNIWARE_API_KEY && process.env.OMNIWARE_SALT);
}

function getConfig(): OmniwareConfig {
  const rawUrl = process.env.OMNIWARE_API_URL;
  const apiKey = process.env.OMNIWARE_API_KEY;
  const salt = process.env.OMNIWARE_SALT;
  if (!rawUrl || !apiKey || !salt) throw new ApiError(503, "Online payment is not configured yet. Please contact us to pay.");
  const withScheme = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  // Defaults to TEST so a half-configured environment can never take real money by accident.
  const mode = process.env.OMNIWARE_MODE?.toUpperCase() === "LIVE" ? "LIVE" : "TEST";
  return { baseUrl: withScheme.replace(/\/+$/, ""), apiKey, salt, mode };
}

/**
 * Appendix 2 hash: salt first, then every non-empty value in key-sorted order, pipe-joined,
 * SHA-512, upper-cased. Mirrors the reference PHP exactly — emptiness is checked on the raw value
 * but the trimmed value is what's appended. `hash` itself is never part of its own input.
 */
export function computeOmniwareHash(params: OmniwareParams, salt = getConfig().salt): string {
  let data = salt;
  for (const key of Object.keys(params).filter((k) => k !== "hash").sort()) {
    const value = params[key];
    if (value === null || value === undefined) continue;
    const str = String(value);
    if (str.length > 0) data += `|${str.trim()}`;
  }
  return crypto.createHash("sha512").update(data, "utf8").digest("hex").toUpperCase();
}

/** Checks the `hash` field Omniware attaches to a return-URL / webhook payload. A missing hash fails closed. */
export function verifyOmniwareResponseHash(payload: Record<string, string>): boolean {
  const received = payload.hash?.trim().toUpperCase();
  if (!received) return false;
  const expected = computeOmniwareHash(payload);
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Reads a return-URL / webhook body (form-encoded per the guide, JSON tolerated) into flat strings for hashing. */
export async function readGatewayPayload(req: Request): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const json = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    for (const [k, v] of Object.entries(json ?? {})) if (v !== null && v !== undefined) out[k] = String(v);
    return out;
  }
  const form = await req.formData().catch(() => null);
  form?.forEach((v, k) => {
    if (typeof v === "string") out[k] = v;
  });
  return out;
}

interface OmniwareError {
  error?: { code?: number | string; message?: string };
}

async function postForm<T>(path: string, params: OmniwareParams): Promise<T & OmniwareError> {
  const { baseUrl, apiKey } = getConfig();
  const body = new URLSearchParams();
  const withKey: OmniwareParams = { ...params, api_key: apiKey };
  for (const [k, v] of Object.entries(withKey)) {
    if (v !== null && v !== undefined && String(v).length > 0) body.set(k, String(v));
  }
  body.set("hash", computeOmniwareHash(withKey));

  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as (T & OmniwareError) | null;
  if (!json) throw new ApiError(502, `Payment gateway returned an unreadable response (HTTP ${res.status})`);
  return json;
}

function gatewayError(json: OmniwareError, fallback: string): ApiError {
  const msg = json.error?.message ?? fallback;
  return new ApiError(502, `Payment gateway: ${msg}`);
}

export interface PaymentRequestInput {
  orderId: string;
  amount: number;
  description: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  zipCode: string;
  returnUrl: string;
  expiryInMinutes: number;
  /** payment_options codes (cc, nb, w, atm, upi, dp) — also sets the tab order on the hosted page. */
  paymentOptions: string[];
  /** Echoed back unchanged in every response — we carry the bookingId here. */
  udf1?: string;
}

export interface PaymentRequestUrl {
  url: string;
  uuid: string;
}

/** §4 — asks Omniware for a hosted payment page URL the customer can open in any browser. */
export async function createPaymentRequestUrl(input: PaymentRequestInput): Promise<PaymentRequestUrl> {
  const { mode } = getConfig();
  const json = await postForm<{ data?: { url?: string; uuid?: string } }>("/v2/getpaymentrequesturl", {
    order_id: input.orderId,
    mode,
    amount: input.amount.toFixed(2),
    currency: "INR",
    description: input.description,
    name: input.name,
    email: input.email,
    phone: input.phone,
    city: input.city,
    country: "IND",
    zip_code: input.zipCode,
    return_url: input.returnUrl,
    return_url_failure: input.returnUrl,
    return_url_cancel: input.returnUrl,
    expiry_in_minutes: input.expiryInMinutes,
    payment_options: input.paymentOptions.join(","),
    udf1: input.udf1,
  });
  if (!json.data?.url || !json.data.uuid) throw gatewayError(json, "could not create a payment link");
  return { url: json.data.url, uuid: json.data.uuid };
}

/** §4.4 — expires a link created by createPaymentRequestUrl. */
export async function expirePaymentRequestUrl(uuid: string): Promise<void> {
  const json = await postForm<{ data?: { code?: string } }>("/v2/expirepaymentrequesturl", { uuid });
  if (json.data?.code !== "SUCCESS") throw gatewayError(json, "could not expire the payment link");
}

export interface OmniwareStatusRecord {
  transaction_id?: string;
  payment_mode?: string;
  payment_channel?: string;
  payment_datetime?: string;
  response_code?: number | string;
  response_message?: string;
  order_id?: string;
  amount?: string;
  amount_orig?: string;
}

/**
 * §6 — every attempt Omniware holds for this order_id. Requires our server's outbound IP to be
 * whitelisted by Omniware; otherwise this rejects with "Unauthorized". The response hash isn't
 * re-checked here — this is a direct TLS call to the gateway, not a payload relayed via a browser.
 * Returns [] when Omniware has no attempt for the order yet (codes 1028 / 1050).
 */
export async function fetchPaymentStatus(orderId: string): Promise<OmniwareStatusRecord[]> {
  const json = await postForm<{ data?: OmniwareStatusRecord[] }>("/v2/paymentstatus", { order_id: orderId });
  if (Array.isArray(json.data)) return json.data;
  const code = Number(json.error?.code);
  if (code === 1028 || code === 1050) return [];
  throw gatewayError(json, "could not fetch payment status");
}
