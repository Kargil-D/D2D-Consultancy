# Online payments (Omniware payment links)

Staff create secure payment links from **Sales → Payments** (or a booking's **Payments** tab →
*Create payment link*). The customer pays on Omniware's hosted page; we never see card data.

## Flow
1. `POST /api/admin/payment-links` → `getpaymentrequesturl` (guide §4) → link stored in `payment_gateway_transactions`.
2. Customer pays → Omniware posts the result to `/api/payments/omniware/return` (browser) and
   `/api/payments/omniware/callback` (server-to-server, guide §12).
3. Both verify the SHA-512 hash (Appendix 2), confirm a success with `paymentstatus` (§6), then — once
   only — add a `BookingCustomerPayment` + timeline entry. Ad-hoc links (no booking) are just marked Paid.
4. Customer lands on `/payment/result`.

Code: `src/lib/omniware.ts` (gateway client), `src/services/paymentGatewayService.ts` (all logic).

## Environment variables
| Variable | Notes |
|---|---|
| `OMNIWARE_API_URL` | `{pg_api_url}` from Omniware, e.g. `pgbiz.omniware.in` |
| `OMNIWARE_API_KEY` | From the Omniware portal |
| `OMNIWARE_SALT` | Secret — server only, never in client code |
| `OMNIWARE_MODE` | `TEST` (default) or `LIVE` |
| `APP_BASE_URL` | Public site URL used for the return URL, e.g. `https://d2dholidays.com` |

Without the first three, creating a link returns "Online payment is not configured yet".

## Omniware dashboard setup
- **Payment Callback URL:** `https://<site>/api/payments/omniware/callback`
- **IP whitelisting:** the `paymentstatus` API only answers whitelisted server IPs. Until our IP is
  whitelisted, hash-verified callbacks are still accepted, but "Check status" will report an error.

## Database
Migration `prisma/migrations/20261129100000_payment_gateway_transactions` — apply with
`npx prisma migrate deploy` before using the feature.
