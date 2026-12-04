# Moffin Main Backend — Complete QA API Documentation

> **Document Purpose:** Production-verified API specification for QA testing across every route in `Main Backend`, derived directly from `src/app.ts`, all 9 route modules (`src/routes/*.ts`), all 15 controllers (`src/controllers/*.ts`), all middleware guards (`src/middleware/*.ts`), and service validators (`src/services/*.ts`).
> Every mounted endpoint, dual-mount prefix (`/api/vendors` & `/api/auth/vendor`, `/api/client` & `/api/auth/client`, `/api/client` & `/api/fcfs`), and path alias is documented with exact headers, path/query params, request bodies, multipart fields, expected success JSON/binary responses, and error cases.

---

## Table of Contents

1. [Global Base URLs, Limits & Response Standards](#1-global-base-urls-limits--response-standards)
2. [Authentication & Header Matrix](#2-authentication--header-matrix)
3. [Multipart File Upload Rules](#3-multipart-file-upload-rules)
4. [Database & Request Enum Reference](#4-database--request-enum-reference)
5. [Health Check Endpoints (`/api`)](#5-health-check-endpoints-api)
6. [Vendor Authentication Endpoints (`/api/vendors`, `/api/auth/vendor`)](#6-vendor-authentication-endpoints-apivendors-apiauthvendor)
7. [Vendor Portal Endpoints (`/api/vendors`)](#7-vendor-portal-endpoints-apivendors)
8. [Client Portal Endpoints (`/api/client`, `/api/auth/client`)](#8-client-portal-endpoints-apiclient-apiauthclient)
9. [FCFS Allocation Endpoints (`/api/fcfs`, `/api/client`)](#9-fcfs-allocation-endpoints-apifcfs-apiclient)
10. [Notifications & Push Endpoints (`/api/notifications`)](#10-notifications--push-endpoints-apinotifications)
11. [Website Public & App Download Endpoints (`/api/website`)](#11-website-public--app-download-endpoints-apiwebsite)
12. [Blogger CMS Endpoints (`/api/blogger`)](#12-blogger-cms-endpoints-apiblogger)
13. [Super Admin & Admin Endpoints (`/api/admin`)](#13-super-admin--admin-endpoints-apiadmin)
14. [Socket.IO Real-Time Events](#14-socketio-real-time-events)

---

## 1. Global Base URLs, Limits & Response Standards

| Configuration | Value |
| --- | --- |
| **Base URL** | `http://localhost:<PORT>` / `http://127.0.0.1:<PORT>` / `http://<LAN_IP>:<PORT>` (`PORT` env required) |
| **Global Prefix** | `/api` |
| **JSON & Form Body Limit** | `10mb` (`express.json`, `express.urlencoded({ extended: true })`) |
| **CORS** | `https://www.mofinn.net`, `https://mofinn.net`, `CORS_ALLOWED_ORIGINS`, `ADMIN_WEB_URL`, `CLIENT_URL`, `http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost:3001`, `http://127.0.0.1:3001` (all origins allowed when `NODE_ENV !== "production"`), `credentials: true` |
| **Trust Proxy** | Enabled (`app.set("trust proxy", 1)`) |
| **Global Rate Limit (`/api`)** | `1000` requests / `15 min` -> `429: { "success": false, "message": "Too many requests, please try again later." }` |
| **Route-Specific Limiters** | `POST /api/admin/login`: `30 / 15m`; `POST /api/blogger/login`: `30 / 15m`; `POST /api/website/inquiries` & `/reviews`: `40 / 15m`; `POST /api/notifications/broadcast`, `/admin/broadcast`, `/send`: `120 / 15m` |

### Standard Envelopes
**`sendSuccess(res, status, message, data)` envelope:**
```json
{
  "success": true,
  "message": "<message>",
  "data": {}
}
```
**Global Error Envelope (`errorHandler`):**
```json
{
  "success": false,
  "message": "<error message>",
  "data": {}
}
```
*(Note: `data` key is only included when `AppError.details` is supplied. Unmatched routes return `404`: `{ "success": false, "message": "Route not found: <METHOD> <originalUrl>" }`.)*

**UUID Path Parameter Guard (`validateUuidParam`):**
When attached to a route param (`id`, `vendorId`, `clientId`, `documentId`, `bankAccountId`, `walletSubId`, `postId`, `reviewId`, `inquiryId`, `bloggerId`, `uploadId`), any non-UUID value immediately returns:
- `400 Bad Request`: `{ "success": false, "message": "Invalid <paramName> identifier." }`

---

## 2. Authentication & Header Matrix

| Middleware Guard | Accepted Credentials / Headers | Expected Auth Errors |
| --- | --- | --- |
| **None (Public)** | Standard `Content-Type: application/json` (or omit on GET) | N/A |
| **`authenticateVendor`** | `Authorization: Bearer <vendor_jwt>` (`role: "vendor"`) | `401` missing/invalid/expired token; `403` wrong role / inactive account / email not verified (`data: { requiresEmailVerification: true, email }`); `404` vendor missing |
| **`authenticateClient`** | `Authorization: Bearer <client_jwt>` (`role: "client"`) | `401` missing/invalid/expired/missing record; `403` wrong role / `blocked` / `inactive` |
| **`authenticateClientOrAdmin`** | Tries `parseAdminFromRequest` first, falls back to `authenticateClient` | `401` missing/invalid; `403` inactive/blocked/unauthorized; `401` if admin token has `purpose: "superadmin_otp_challenge"` |
| **`authenticateBlogger`** | `Authorization: Bearer <blogger_jwt>` **OR** `Cookie: moffin_blogger_token=<jwt>` (`role: "blogger"`) | `401` missing/invalid token; `403` non-blogger role / suspended (`!isActive`); `404` missing blogger |
| **`authenticatePushUser`** | `Authorization: Bearer <jwt>` **OR** `Cookie: moffin_admin_token=<jwt>` (`vendor`, `client`, `admin`, `super_admin`, or Supabase Admin JWT mapped in `AdminAccount`) | `401` missing/expired; `403` unverified vendor / blocked or inactive client / deactivated admin / unsupported role |
| **`authenticateAdmin`** | **Option A:** `x-admin-api-key: <ADMIN_API_KEY>` + optional `x-admin-role: super_admin \| admin` (defaults `"admin"`)<br>**Option B:** `Authorization: Bearer <token>` (local JWT or Supabase Auth access token)<br>**Option C:** `Cookie: moffin_admin_token=<token>` | `401` missing/invalid/expired or OTP pending; `403` non-admin / inactive / missing PG `AdminAccount` |
| **`requireSuperAdmin`** | Same credentials as `authenticateAdmin`, plus resolved `admin.role === "super_admin"` | Same as above + `403`: `"Forbidden. SuperAdmin access required."` |

---

## 3. Multipart File Upload Rules

| Middleware | Field Name | Allowed Types | Max Size | Error Behavior |
| --- | --- | --- | --- | --- |
| `uploadOptionalProfilePhoto` | `profilePhoto` | Images (`jpeg, jpg, pjpeg, png, webp, heic, heif, heic-sequence, heif-sequence, gif, avif`) | `10 MB` | `400` invalid MIME/size |
| `uploadOptionalWalletQr` | `qrCode` | Images (same list) | `10 MB` | `400` invalid MIME/size |
| `uploadOptionalPaymentProof` | `paymentProof` | Images + `application/pdf` (`.pdf`) | `10 MB` | `400` invalid MIME/size |
| `uploadOptionalBlogCover` | `coverImage` | Images (same list) | `10 MB` | `400` invalid MIME/size |
| `uploadOptionalVendorDocument` | `document` | Images + `application/pdf` (`.pdf`) | `10 MB` | `400` invalid MIME/size |
| `uploadOptionalNotificationImage` | `image` | Images (same list) | `5 MB` | `400` invalid MIME/size |
| `uploadAppBuildFile` | `appBuild` | Extensions `.apk`, `.aab`, `.ipa`, `.zip` (stored on disk `uploads/app-builds/`) | `250 MB` | `400` invalid extension or >250 MB |
| `uploadAppBuildChunk` | `chunk` | Binary build chunk (`chunkIndex`: `0..totalChunks-1`) | `10 MB` (4 MB chunks sent by UI) | `400` missing/corrupt chunk or >10 MB |

---

## 4. Database & Request Enum Reference

- **`VendorVerificationStatus`**: `pending`, `approved`, `rejected`
- **`VendorDocumentStatus`**: `pending`, `approved`, `rejected`
- **`CommissionMode`**: `AUTO`, `MANUAL`
- **`DestinationType`**: `bank`, `wallet`
- **`PaymentMethodType`**: `bank`, `wallet`, `both`, `WALLET`, `BANK_TRANSFER`, `GOOGLE_PAY`
- **`WalletTransactionType`**: `CREDIT_TOPUP`, `DEBIT_CLIENT_TRANSACTION`, `COMMISSION_CREDIT`, `WITHDRAWAL`, `ADJUSTMENT`
- **`TopUpRequestStatus`**: `PENDING_ADMIN_RESPONSE`, `AWAITING_PAYMENT`, `PAYMENT_SUBMITTED`, `COMPLETED`, `APPROVED`, `REJECTED`, `CANCELLED`
- **`PaymentConfirmationStatus`**: `PAYMENT_SUBMITTED`, `APPROVED`, `REJECTED`
- **`VendorWithdrawalStatus`**: `PENDING_ADMIN_PAYMENT`, `PAYMENT_SENT_BY_ADMIN`, `APPROVED`, `REJECTED`
- **`ClientTransactionStatus`**: `PENDING`, `ASSIGNED`, `ALLOCATED`, `AWAITING_PAYMENT`, `PAYMENT_PENDING`, `PAYMENT_SUBMITTED`, `PAYMENT_CONFIRMED`, `AWAITING_VENDOR_VERIFICATION`, `VERIFICATION`, `APPROVED`, `REJECTED`, `COMPLETED`, `FAILED`, `REFUNDED`, `CANCELLED`
- **`ClientAccountStatus`**: `active`, `inactive`, `blocked`
- **`InquiryStatus`**: `new`, `contacted`, `qualified`, `closed`
- **`BlogPostStatus`**: `draft`, `published`, `archived`
- **`ReviewStatus`**: `pending`, `approved`, `rejected`
- **`PushPlatform`**: `ios`, `android`, `web`
- **`PushNotificationCategory`**: `payment`, `admin_response`, `withdrawal`, `kyc`, `account`, `tier`, `announcement`, `wallet`, `maintenance`, `promotion`, `system`
- **`BroadcastType`**: `GENERAL_ANNOUNCEMENT`, `MAINTENANCE_ALERT`, `IMPORTANT_UPDATE`, `PROMOTIONAL_NOTIFICATION`, `WALLET_INFORMATION`, `ACCOUNT_UPDATE`, `SYSTEM_NOTIFICATION`
- **`BroadcastAudienceType`**: `ALL_USERS`, `ALL_VENDORS`, `ALL_CLIENTS`, `SPECIFIC_VENDOR`, `SPECIFIC_CLIENT`, `MULTIPLE_USERS`, `FILTERED_USERS`
- **`BroadcastStatus`**: `DRAFT`, `SCHEDULED`, `PROCESSING`, `SENT`, `PARTIALLY_FAILED`, `FAILED`, `CANCELLED`

---

## 5. Health Check Endpoints (`/api`)

### 5.1 `GET /api/health`
- **Auth:** Public | **Rate Limit:** Global (`1000 / 15m`)
- **Headers:** None required
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "Moffin Main Backend is running",
  "environment": "development",
  "port": 5000
}
```

### 5.2 `GET /api/health/database`
- **Auth:** Public
- **Response `200 OK`:** `{ "success": true, "message": "PostgreSQL database connection is healthy" }`
- **Error `503 Service Unavailable`:** `{ "success": false, "message": "PostgreSQL database connection failed" }`

---

## 6. Vendor Authentication Endpoints (`/api/vendors`, `/api/auth/vendor`)

All endpoints in Section 6 are mounted on **both** `/api/vendors/*` and `/api/auth/vendor/*`.

### 6.1 Get Country Codes
- **`GET /api/vendors/country-codes`**
- **`GET /api/auth/vendor/country-codes`**
- **Auth:** Public
- **Query Params:** `search` (optional substring match by country name / ISO / dial code)
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "Country codes retrieved successfully",
  "data": {
    "count": 1,
    "countries": [{ "name": "India", "iso2": "IN", "dialCode": "+91", "flag": "🇮🇳" }]
  }
}
```

### 6.2 Register Vendor (Email OTP Verification Required)
- **`POST /api/vendors/register`**, **`POST /api/vendors/signup`**
- **`POST /api/auth/vendor/register`**, **`POST /api/auth/vendor/signup`**
- **Auth:** Public
- **Content-Type:** `multipart/form-data` (optional file `profilePhoto`) OR `application/json`
- **Request Body:**
  - `firstName` (string, required)
  - `lastName` (string, required)
  - `email` (string, valid email, required)
  - `password` (string, min 6 chars, required)
  - `mobileNumber` (string, required; resolved with country dial code)
  - `countryCode` (string, optional, e.g. `"+91"`), `countryIso` (string, optional, e.g. `"IN"`)
  - `whatsappNumber`, `whatsappCountryCode`, `whatsappCountryIso` (strings, optional)
  - `telegramId` (string, optional)
  - `profilePhoto` (image file or URL string, optional), `document` (URL string, optional)
- **Response `201 Created`:**
```json
{
  "success": true,
  "message": "Verification OTP sent to your email address. Please enter the OTP to verify your account.",
  "data": {
    "requiresEmailVerification": true,
    "email": "vendor@example.com",
    "vendor": { "id": "uuid", "firstName": "...", "isEmailVerified": false, "..." : "..." },
    "expiresInSeconds": 600,
    "resendCooldownSeconds": 45
  }
}
```
- **Errors:** `400` missing/invalid fields or password `< 6` chars; `409` verified email or mobile already exists; `502` SMTP email dispatch failed (rolls back newly created record).

### 6.3 Verify Registration OTP
- **`POST /api/vendors/verify-otp`**, **`POST /api/vendors/verify-email`**
- **`POST /api/auth/vendor/verify-otp`**, **`POST /api/auth/vendor/verify-email`**
- **Auth:** Public
- **Request Body:** `{ "email": "vendor@example.com", "otp": "123456" }` (`otp` must match `/^\d{6}$/`)
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "Email verified successfully. Account activated.",
  "data": { "token": "<vendor_jwt>", "vendor": { "...SafeVendor" } }
}
```
- **Errors:** `400` invalid/expired/already-verified/wrong OTP; `403` inactive account; `404` unknown email; `429` max attempts (`env.otpMaxAttempts`) exceeded.

### 6.4 Resend Registration OTP
- **`POST /api/vendors/resend-otp`**, **`POST /api/auth/vendor/resend-otp`**
- **Auth:** Public
- **Request Body:** `{ "email": "vendor@example.com" }`
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "A new verification OTP has been sent to your email address.",
  "data": { "email": "vendor@example.com", "expiresInSeconds": 600, "resendCooldownSeconds": 45 }
}
```
- **Errors:** `400` invalid email or already verified; `403` deactivated; `404` not found; `429` cooldown (`45s`); `502` SMTP error.

### 6.5 Vendor Password Login
- **`POST /api/vendors/login`**, **`POST /api/auth/vendor/login`**
- **Auth:** Public
- **Request Body:** `{ "email": "vendor@example.com", "password": "..." }`
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "Login successful",
  "data": { "token": "<vendor_jwt>", "vendor": { "...SafeVendor" } }
}
```
- **Errors:** `400` missing fields; `401` invalid credentials; `403` deactivated account OR unverified email (`{ "success": false, "message": "...", "data": { "requiresEmailVerification": true, "email": "..." } }`).

### 6.6 Request Login OTP (Passwordless)
- **`POST /api/vendors/login-otp/request`**, **`POST /api/vendors/login/otp/request`**
- **`POST /api/auth/vendor/login-otp/request`**, **`POST /api/auth/vendor/login/otp/request`**
- **Auth:** Public
- **Request Body:** `{ "email": "vendor@example.com" }`
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "Login OTP sent to your email address.",
  "data": { "email": "vendor@example.com", "expiresInSeconds": 600, "resendCooldownSeconds": 45 }
}
```
- **Errors:** `403` deactivated or unverified email (`data: { requiresEmailVerification: true, email }`); `404` not found; `429` cooldown; `502` SMTP error.

### 6.7 Verify Login OTP
- **`POST /api/vendors/login-otp/verify`**, **`POST /api/vendors/login/otp/verify`**
- **`POST /api/auth/vendor/login-otp/verify`**, **`POST /api/auth/vendor/login/otp/verify`**
- **Auth:** Public
- **Request Body:** `{ "email": "vendor@example.com", "otp": "123456" }`
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "Login with OTP successful",
  "data": { "token": "<vendor_jwt>", "vendor": { "...SafeVendor" } }
}
```
- **Errors:** `400` wrong/expired OTP; `403` inactive/unverified; `404` not found; `429` max attempts exceeded.

### 6.8 Get Authenticated Vendor (`/me`)
- **`GET /api/vendors/me`**, **`GET /api/auth/vendor/me`**
- **Auth:** `authenticateVendor` (`Authorization: Bearer <vendor_jwt>`)
- **Response `200 OK`:** `{ "success": true, "message": "Vendor profile retrieved successfully", "data": { "vendor": { "...SafeVendor" } } }`

### 6.9 Upload/Update Vendor Profile Photo
- **`PATCH /api/vendors/me/profile-photo`**, **`POST /api/vendors/me/profile-photo`**
- **`PATCH /api/auth/vendor/me/profile-photo`**, **`POST /api/auth/vendor/me/profile-photo`**
- **Auth:** `authenticateVendor`
- **Content-Type:** `multipart/form-data`
- **Form Field:** `profilePhoto` (image file required, max 10MB)
- **Response `200 OK`:**
```json
{
  "success": true,
  "message": "Profile photo uploaded to Cloudinary and stored successfully.",
  "data": { "vendor": { "...SafeVendor" }, "profilePhoto": "https://res.cloudinary.com/..." }
}
```
- **Errors:** `400` missing image / unsupported file type; `401` unauthenticated; `404` vendor missing.

---

## 7. Vendor Portal Endpoints (`/api/vendors`)

*(Unless marked Public, all Section 7 routes require `Authorization: Bearer <vendor_jwt>`.)*

### 7.1 Geolocation & Profile
1. **`GET /api/vendors/detect-country`** *(Public)*
   - **Query Params:** `lat`, `lon` (or `lng`), `timezone`
   - **Response `200 OK` (`sendSuccess`):**
     `data: { country: { name, iso2, dialCode, flag }, detectionMethod: "gps_coordinates"|"proxy_header"|"ip_geolocation"|"timezone"|"accept_language"|"default_fallback", ip, timezone, city, region }`
2. **`GET /api/vendors/profile`** *(Vendor)*
   - **Response `200 OK` (`sendSuccess`):** `data: { vendor: { ...SafeVendor, bankAccounts, wallets, documents, tierAchievements, financialWallet, requiredSilverVAchievements: 2, currentTierName, currentTierDisplayName, commissionMode, effectiveCommissionRate, manualCommissionRate, manualCommissionReason, totalMonthlyTopUp } }`
3. **`PUT /api/vendors/profile`** & **`PUT /api/vendors/me`** *(Vendor)*
   - **Content-Type:** `multipart/form-data` (optional file `profilePhoto`) or `application/json`
   - **Body:** Optional `firstName` (non-empty), `lastName` (non-empty), `mobileNumber`, `countryCode`, `countryIso`, `whatsappNumber`, `whatsappCountryCode`, `whatsappCountryIso`, `telegramId`, `profilePhoto` (URL or `""`)
   - **Response `200 OK` (`sendSuccess`):** `data: { vendor: { ...full profile with relations } }`
   - **Errors:** `400` empty name / invalid phone; `404` not found; `409` mobile conflict with another vendor.

### 7.2 Verification Documents
4. **`GET /api/vendors/documents`** *(Vendor)*
   - **Response `200 OK` (`sendSuccess`):** `data: { documents: VendorDocument[] }`
5. **`POST /api/vendors/documents`** *(Vendor)*
   - **Content-Type:** `multipart/form-data` (`document` image/PDF, max 10MB) OR `application/json`
   - **Body:** `documentType` (default `"identity"`), `title` (default `documentType`), `notes?`, `fileUrl?` (required if no uploaded file)
   - **Response `201 Created` (`sendSuccess`):** `data: { document: VendorDocument }`
   - **Errors:** `400` missing file & `fileUrl`, or invalid file type.
6. **`DELETE /api/vendors/documents/:documentId`** *(Vendor, UUID param `documentId`)*
   - **Response `200 OK` (`sendSuccess`):** `data: { deletedId: "<uuid>" }`
   - **Errors:** `400` invalid UUID; `404` document not found.

### 7.3 Vendor Bank Accounts
7. **`POST /api/vendors/bank-accounts`** *(Vendor)*
   - **Body (all 5 required):** `{ accountNumber, ifscCode, bankName, accountHolderName, branchName, isDefault? }`
   - **Response `201 Created` (`sendSuccess`):** `data: { bankAccount, bankAccounts }`
   - **Errors:** `400` missing required fields.
8. **`GET /api/vendors/bank-accounts`** *(Vendor)*
   - **Response `200 OK` (`sendSuccess`):** `data: { bankAccounts }`
9. **`PUT /api/vendors/bank-accounts/:bankAccountId`** *(Vendor, UUID param `bankAccountId`)*
   - **Body:** Any of `{ accountNumber, ifscCode, bankName, accountHolderName, branchName, isDefault }`
   - **Response `200 OK` (`sendSuccess`):** `data: { bankAccount, bankAccounts }` (`404` if missing)
10. **`DELETE /api/vendors/bank-accounts/:bankAccountId`** *(Vendor, UUID param `bankAccountId`)*
    - **Response `200 OK` (`sendSuccess`):** `data: { bankAccounts }` (`404` if missing; auto-promotes oldest remaining if default deleted)
11. **`PATCH /api/vendors/bank-accounts/:bankAccountId/default`** *(Vendor, UUID param `bankAccountId`)*
    - **Response `200 OK` (`sendSuccess`):** `data: { bankAccount, bankAccounts }` (`404` if missing)

### 7.4 Vendor Wallets / UPI
12. **`POST /api/vendors/wallets`** *(Vendor)*
    - **Content-Type:** `multipart/form-data` (optional `qrCode` image) OR `application/json`
    - **Body:** `{ walletName (req), walletId (req), qrCode?, isDefault? }`
    - **Response `201 Created` (`sendSuccess`):** `data: { wallet, wallets }`
13. **`GET /api/vendors/wallets`** *(Vendor)*
    - **Response `200 OK` (`sendSuccess`):** `data: { wallets }`
14. **`PUT /api/vendors/wallets/:walletSubId`** *(Vendor, UUID param `walletSubId`)*
    - **Content-Type:** `multipart/form-data` (optional `qrCode`) OR JSON `{ walletName?, walletId?, qrCode?, isDefault? }`
    - **Response `200 OK` (`sendSuccess`):** `data: { wallet, wallets }` (`404` if missing)
15. **`DELETE /api/vendors/wallets/:walletSubId`** *(Vendor, UUID param `walletSubId`)*
    - **Response `200 OK` (`sendSuccess`):** `data: { wallets }` (`404` if missing)
16. **`PATCH /api/vendors/wallets/:walletSubId/default`** *(Vendor, UUID param `walletSubId`)*
    - **Response `200 OK` (`sendSuccess`):** `data: { wallet, wallets }` (`404` if missing)

### 7.5 Top-Ups & Payment Proof Confirmations
17. **`POST /api/vendors/topups`** *(Vendor)*
    - **Body:** `{ requestedAmount (>0, req), preferredPaymentMethod? ("bank"|"wallet"|"both", default "bank"), requestedDestinationIds?|selectedDestinationIds?, selectedBankAccountId?, selectedBankAccountIds?, selectedWalletId?, selectedWalletIds?, notes? }`
    - **Response `201 Created` (`sendSuccess`):** `data: { topUpRequestId, topUpId, requestedAmount, preferredPaymentMethod, countryIso, countryCode, countryName, requestedDestinationIds, status: "PENDING_ADMIN_RESPONSE", createdAt }`
    - **Errors:** `400` invalid amount/method, inactive destination, country/method mismatch; `404` inactive vendor.
18. **`GET /api/vendors/topups`** *(Vendor)*
    - **Query Params:** `page` (default `1`), `limit` (default `10`, max `100`), `status` (`all` or `TopUpRequestStatus`)
    - **Response `200 OK` (`sendSuccess`):** `data: { topUps, pagination: { total, page, limit, totalPages } }`
19. **`GET /api/vendors/topups/check-transaction-id`** *(Vendor)*
    - **Query Params:** `transactionId` (required)
    - **Response `200 OK` (`sendSuccess`):** `data: { isUnique: boolean, message: string }` (`400` if blank)
20. **`GET /api/vendors/topups/:id`** *(Vendor, UUID param `id`)*
    - **Response `200 OK` (`sendSuccess`):** `data: { topUp }` (`404` if missing)
21. **`POST /api/vendors/topups/:id/confirm-payment`** & **`POST /api/vendors/topups/:id/payment-confirmation`** *(Vendor, UUID param `id`)*
    - **Content-Type:** `multipart/form-data`
    - **Form Fields:** `paymentProof` (file image/PDF, **required**), `amountPaid` (>0, req), `paymentDestinationId` (req), `transactionId` (UTR, unique, req), `paymentMethod?` (`"bank"|"wallet"`), `transactionDate?` (ISO string), `note?`
    - **Response `201 Created` (`sendSuccess`):** `data: { confirmationId, id, status: "PAYMENT_SUBMITTED", amountPaid, transactionId, paymentProof }`
    - **Errors:** `400` missing proof/fields, duplicate `transactionId`, invalid destination, invalid top-up status; `404` top-up missing; `409` already submitted for single/split allocation.
22. **`GET /api/vendors/payment-confirmations`** *(Vendor)*
    - **Query Params:** `page` (default `1`), `limit` (default `10`, max `100`), `status` (`all` or `PaymentConfirmationStatus`)
    - **Response `200 OK` (`sendSuccess`):** `data: { confirmations, pagination }`
23. **`GET /api/vendors/payment-confirmations/:id`** *(Vendor, UUID param `id`)*
    - **Response `200 OK` (`sendSuccess`):** `data: { confirmation }` (`404` if missing)

### 7.6 Wallet, Overview Stats & Destinations
24. **`GET /api/vendors/wallet`** *(Vendor)*
    - **Response `200 OK` (`sendSuccess`):** `data: { wallet: { walletId, vendorId, balance, lockedBalance, availableBalance, totalDeposited, totalWithdrawn, totalCommissionEarned, commissionBalance, totalClientTransacted, currency, isActive } }`
25. **`GET /api/vendors/wallet/overview-stats`** *(Vendor)*
    - **Query Params:** `timeframe` (`today|week|month|year|all`, default `"month"`)
    - **Response `200 OK` (`sendSuccess`):** `data: { stats: { totalTopUp, totalDeposit, totalWithdraw, totalCommission, commissionBalance, totalCommissionEarned, walletBalance, availableBalance, timeframe } }`
26. **`GET /api/vendors/wallet/transactions`** & **`GET /api/vendors/wallet/ledger`** *(Vendor)*
    - **Query Params:** `page` (default `1`), `limit` (default `20`, max `100`), `transactionType` (`all`, `COMMISSION`, single or CSV of `CREDIT_TOPUP,DEBIT_CLIENT_TRANSACTION,COMMISSION_CREDIT,WITHDRAWAL,ADJUSTMENT`), `timeframe|period` (`today|this_week|week|this_month|month|last_month|this_year|year|all`), `month` (`1..12`), `year` (`2020..2100`)
    - **Response `200 OK` (`sendSuccess`):** `data: { transactions, pagination: { total, page, limit, totalPages, hasMore } }`
27. **`GET /api/vendors/commission-transactions`** *(Vendor)*
    - **Query Params:** `page` (default `1`), `limit` (default `10`, max `100`), `type` (`all|earned|credit|commission_credit|withdrawn|debit|withdrawal`), `timeframe|period|month|year`
    - **Response `200 OK` (`sendSuccess`):** `data: { transactions, summary: { periodEarned, periodWithdrawn, periodNet, commissionBalance, totalCommissionEarned, totalWithdrawn }, pagination }`
28. **`GET /api/vendors/fcfs-status`** *(Vendor)*
    - **Response `200 OK` (`sendSuccess`):** `data: { status: { priorityPosition, aheadInQueue, totalVendorsInQueue, isQueueActive, lastAllocatedAt, consecutiveSkips, totalAllocatedTransactions, totalAllocatedVolume, availableBalance } }`
29. **`GET /api/vendors/payment-destinations`** *(Vendor)*
    - **Query Params:** `type|method` (`bank|wallet`), `countryIso`, `countryCode`, `includeAllCountries` (`"true"`), `search`
    - **Response `200 OK` (`sendSuccess`):** `data: { vendorCountry, destinations, banks, wallets }`

### 7.7 Tiers, Progress & Movements
30. **`GET /api/vendors/tiers`** *(Vendor)*
    - **Query Params:** `divisionGroup` (forced `isActive: true` for vendors)
    - **Response `200 OK` (`sendSuccess`):** `data: { tiers }`
31. **`GET /api/vendors/tier-progress`** *(Vendor)*
    - **Response `200 OK` (`sendSuccess`):** `data: { progress, vendorId, year, month, monthLabel, totalMonthlyTopUp, currentTier, currentTierName, nextTier, nextTierName, amountToNextTier, progressPercentage, isMaxTier, commissionMode, effectiveCommissionRate, manualCommissionRate, manualCommissionReason, commission, silverVAchievementCount, requiredSilverVAchievements, isWithdrawalEligible, withdrawalUnlockedAt, withdrawalEligibility, lastUpdatedAt }`
32. **`GET /api/vendors/monthly-history`** *(Vendor)*
    - **Response `200 OK` (`sendSuccess`):** `data: { history: VendorMonthlyTier[] }`
33. **`GET /api/vendors/tier-movements`** *(Vendor)*
    - **Response `200 OK` (`sendSuccess`):** `data: { movements: TierMovementLog[] }` *(latest 50)*

### 7.8 Incoming Client Payments
34. **`GET /api/vendors/payment-requests`** & **`GET /api/vendors/incoming-payments`** *(Vendor)*
    - **Query Params:** `page` (default `1`), `limit` (default `20`, max `100`), `status` (`all` or `ClientTransactionStatus`)
    - **Response `200 OK` (`sendSuccess`):** `data: { transactions, pagination }`
35. **`GET /api/vendors/payment/:paymentId`** & **`GET /api/vendors/payment-requests/:paymentId`** *(Vendor; accepts UUID or `CTX-...` code)*
    - **Response `200 OK` (`sendSuccess`):** `data: { transaction }` (`404` if not found/unauthorized)
36. **`POST /api/vendors/payment/:paymentId/approve`** & **`POST /api/vendors/payment-requests/:paymentId/approve`** *(Vendor)*
    - **Body:** None required
    - **Response `200 OK` *(direct JSON, NOT double-wrapped)*:**
```json
{
  "success": true,
  "message": "Payment verified and approved successfully. Funds settled atomically.",
  "data": {
    "transactionId": "CTX-...",
    "externalTransactionId": "UTR123",
    "status": "APPROVED",
    "approvedAmount": 5000,
    "commissionPercentage": 1.5,
    "commissionAmount": 75,
    "clientNewBalance": 5000,
    "vendorCommissionBalance": 75,
    "approvedAt": "2026-..."
  }
}
```
    - **Errors:** `400` already approved/rejected or invalid status; `404` not found; `409` concurrent approval conflict.
37. **`POST /api/vendors/payment/:paymentId/reject`** & **`POST /api/vendors/payment-requests/:paymentId/reject`** *(Vendor)*
    - **Body:** `{ reason? | rejectionReason? }`
    - **Response `200 OK` *(direct JSON)*:**
```json
{
  "success": true,
  "message": "Payment rejected successfully. Reserved vendor funds restored.",
  "data": {
    "transactionId": "CTX-...",
    "status": "REJECTED",
    "rejectionReason": "...",
    "rejectedAt": "2026-..."
  }
}
```
    - **Errors:** `400` already settled/rejected; `404` not found; `409` concurrent conflict.

### 7.9 Vendor Commission Withdrawals
38. **`GET /api/vendors/withdrawals/eligibility`** *(Vendor)*
    - **Response `200 OK` (`sendSuccess`):** `data: { eligibility: { silverVAchievementCount, requiredAchievements: 2, remainingAchievements, isWithdrawalEligible, withdrawalUnlockedAt, eligibilityStatusLabel, eligibilityBannerMessage, achievements, minWithdrawalAmount: 25000, commissionBalance, availableWalletBalance, pendingReservedAmount, eligibleWithdrawalAmount, hasVerifiedBankAccount, isVendorVerified, canSubmitWithdrawal, statusMessage } }`
39. **`POST /api/vendors/withdrawals`** *(Vendor)*
    - **Body:** `{ amount (>=25000, req), destinationType ("bank"|"wallet", req), selectedAccountId?, isManualDestination?, destinationDetails?, notes? }`
    - **Response `201 Created` (`sendSuccess`):** `data: { withdrawal }` *(Status `PENDING_ADMIN_PAYMENT`)*
    - **Errors:** `400` `< ₹25,000`, invalid destination/bank details, insufficient available commission balance; `403` inactive/unverified KYC/not 2x Silver V eligible; `404` vendor/selected account missing.
40. **`GET /api/vendors/withdrawals`** *(Vendor)*
    - **Query Params:** `page` (default `1`), `limit` (default `20`, max `100`), `status`
    - **Response `200 OK` (`sendSuccess`):** `data: { withdrawals, summary, eligibility, pagination }`
41. **`GET /api/vendors/withdrawals/:id`** *(Vendor; accepts UUID or `WTH-...` code)*
    - **Response `200 OK` (`sendSuccess`):** `data: { withdrawal }` (`404` if missing)
42. **`POST /api/vendors/withdrawals/:id/approve`** *(Vendor)*
    - **Response `200 OK` (`sendSuccess`):** `data: { withdrawal, withdrawalId, status: "APPROVED", amount, commissionBalance, totalWithdrawn, settledAt }`
    - **Errors:** `400` status not `PAYMENT_SENT_BY_ADMIN` or insufficient commission balance; `404` missing; `409` race conflict.
43. **`POST /api/vendors/withdrawals/:id/reject`** *(Vendor)*
    - **Body:** `{ rejectionReason? }`
    - **Response `200 OK` (`sendSuccess`):** `data: { withdrawal }`
    - **Errors:** `400` already `APPROVED` or `REJECTED`; `404` missing; `409` race conflict.

---

## 8. Client Portal Endpoints (`/api/client`, `/api/auth/client`)

**Every endpoint below is dual-mounted on BOTH `/api/client/*` and `/api/auth/client/*`.** *(Unless marked Public, all require `Authorization: Bearer <client_jwt>`.)*

1. **Client Registration (Public):**
   - **`POST /api/client/register`**, **`POST /api/auth/client/register`**
   - **Body:** `{ firstName (req), lastName (req), email (req), password (>=6, req), mobile|mobileNumber (req), whatsappNumber?, alternativeMobileNumber?, platformUrl?, businessType?, telegramIds? (array or CSV string) }`
   - **Response `201 Created` (`sendSuccess`):** `data: { token, client }`
   - **Errors:** `400` validation error; `409` email or mobile already exists.
2. **Client Login (Public):**
   - **`POST /api/client/login`**, **`POST /api/auth/client/login`**
   - **Body:** `{ email, password }`
   - **Response `200 OK` (`sendSuccess`):** `data: { token, client }`
   - **Errors:** `400` missing credentials; `401` wrong credentials; `403` blocked/inactive account.
3. **Get Client Profile:**
   - **`GET /api/client/profile`**, **`GET /api/client/me`**
   - **`GET /api/auth/client/profile`**, **`GET /api/auth/client/me`**
   - **Response `200 OK` (`sendSuccess`):** `data: { client: { ...SafeClient, bankAccounts, wallets, totalEarnings, totalWithdrawn } }`
4. **Update Client Profile:**
   - **`PUT /api/client/profile`**, **`PUT /api/client/me`**
   - **`PUT /api/auth/client/profile`**, **`PUT /api/auth/client/me`**
   - **Body:** Optional `{ firstName, lastName, whatsappNumber, alternativeMobileNumber, platformUrl, businessType, telegramIds }`
   - **Response `200 OK` (`sendSuccess`):** `data: { client }`
5. **Client Bank Accounts CRUD:**
   - **`GET /api/client/bank-accounts`**, **`GET /api/auth/client/bank-accounts`** -> `200`: `data: { bankAccounts }`
   - **`POST /api/client/bank-accounts`**, **`POST /api/auth/client/bank-accounts`** -> Body `{ accountNumber, ifscCode, bankName, accountHolderName, branchName?, isDefault? }` -> `201`: `data: { bankAccount, bankAccounts }`
   - **`PUT /api/client/bank-accounts/:bankAccountId`**, **`PUT /api/auth/client/bank-accounts/:bankAccountId`** -> Body `{ accountNumber?, ifscCode?, bankName?, accountHolderName?, branchName?, isActive?, isDefault? }` -> `200`: `data: { bankAccount, bankAccounts }`
   - **`DELETE /api/client/bank-accounts/:bankAccountId`**, **`DELETE /api/auth/client/bank-accounts/:bankAccountId`** -> `200`: `data: { bankAccounts }`
   - **`PATCH /api/client/bank-accounts/:bankAccountId/default`**, **`PATCH /api/auth/client/bank-accounts/:bankAccountId/default`** -> `200`: `data: { bankAccount, bankAccounts }`
   - **`PATCH /api/client/bank-accounts/:bankAccountId/toggle`**, **`PATCH /api/auth/client/bank-accounts/:bankAccountId/toggle`** -> `200`: `data: { bankAccount, bankAccounts }`
6. **Client Wallets CRUD:**
   - **`GET /api/client/wallets`**, **`GET /api/auth/client/wallets`** -> `200`: `data: { wallets }`
   - **`POST /api/client/wallets`**, **`POST /api/auth/client/wallets`** -> `multipart/form-data` (`qrCode` image optional) or JSON `{ walletName, walletId, qrCode?, isDefault? }` -> `201`: `data: { wallet, wallets }`
   - **`PUT /api/client/wallets/:walletId`**, **`PUT /api/auth/client/wallets/:walletId`** -> `multipart/form-data` (`qrCode` optional) or JSON `{ walletName?, walletId?, qrCode?, isActive?, isDefault? }` -> `200`: `data: { wallet, wallets }`
   - **`DELETE /api/client/wallets/:walletId`**, **`DELETE /api/auth/client/wallets/:walletId`** -> `200`: `data: { wallets }`
   - **`PATCH /api/client/wallets/:walletId/default`**, **`PATCH /api/auth/client/wallets/:walletId/default`** -> `200`: `data: { wallet, wallets }`
   - **`PATCH /api/client/wallets/:walletId/toggle`**, **`PATCH /api/auth/client/wallets/:walletId/toggle`** -> `200`: `data: { wallet, wallets }`
7. **Client Balance & Transactions:**
   - **`GET /api/client/balance`**, **`GET /api/auth/client/balance`** -> Query `page`, `limit` -> `200` (`sendSuccess`): `data: { balance, totalEarnings, totalWithdrawn, currency: "INR", client: { id, name, email }, ledger: { transactions, pagination } }`
   - **`GET /api/client/transactions`**, **`GET /api/auth/client/transactions`** -> Query `page` (20, max 100), `limit`, `status` -> `200` (`sendSuccess`): `data: { transactions, pagination }`
8. **Client Payment Request & List:**
   - **`POST /api/client/payment-request`**, **`POST /api/client/payment-requests`**
   - **`POST /api/auth/client/payment-request`**, **`POST /api/auth/client/payment-requests`**
   - **Headers:** Optional `x-idempotency-key`
   - **Body:** `{ amount (>0, req), paymentMethod ("bank"|"wallet"|"both", req), clientReference?, idempotencyKey? }`
   - **Response `200 OK` (`sendSuccess`):** `data: { transactionId, amount, paymentMethod, status: "ASSIGNED", paymentDetails, tierAtTransaction, commissionPercentage, commissionAmount, transaction }`
   - **Error `422 Unprocessable Entity`:** When no eligible vendor has balance: `{ "success": false, "message": "No eligible vendor is currently available for this payment request", "data": { "status": "PENDING" } }`
   - **`GET /api/client/payment-requests`**, **`GET /api/auth/client/payment-requests`** -> Query `page`, `limit`, `status` -> `200` (`sendSuccess`): `data: { transactions, pagination }`
9. **Client Submit External UTR / Payment Proof:**
   - **`POST /api/client/payment/submit`**, **`POST /api/client/payment-submit`**
   - **`POST /api/auth/client/payment/submit`**, **`POST /api/auth/client/payment-submit`**
   - **Body:** `{ paymentRequestId | transactionIdInternal | id (req), amount (>0, <= allocated, req), transactionId (unique UTR, req), paymentMethod? ("wallet"|"bank"), walletId? (req if wallet), bankId? (req if bank) }`
   - **Response `200 OK` *(direct JSON)*:**
```json
{
  "success": true,
  "message": "Payment details submitted successfully. Awaiting vendor verification.",
  "data": {
    "transactionId": "CTX-...",
    "externalTransactionId": "UTR123",
    "amount": 5000,
    "paymentMethod": "wallet",
    "status": "AWAITING_VENDOR_VERIFICATION",
    "submittedAt": "2026-..."
  }
}
```
   - **Errors:** `400` invalid amount / method / mismatched walletId or bankId / already settled/rejected; `404` not found; `409` duplicate `externalTransactionId`.
10. **Client Withdrawals:**
    - **`POST /api/client/withdrawals`**, **`POST /api/auth/client/withdrawals`** -> Body `{ amount (>=25000, req), destinationType ("bank"|"wallet", req), selectedAccountId?, isManualDestination?, destinationDetails?, notes? }` -> `201` (`sendSuccess`): `data: { withdrawal }`
    - **`GET /api/client/withdrawals`**, **`GET /api/auth/client/withdrawals`** -> Query `page`, `limit`, `status` -> `200` (`sendSuccess`): `data: { withdrawals, summary: { currentBalance, totalSettledAmount, totalPendingAmount, totalSentAmount }, pagination }`
    - **`GET /api/client/withdrawals/:id`**, **`GET /api/auth/client/withdrawals/:id`** -> `200` (`sendSuccess`): `data: { withdrawal }`
    - **`POST /api/client/withdrawals/:id/approve`**, **`POST /api/auth/client/withdrawals/:id/approve`** -> `200` (`sendSuccess`): `data: { receipt: { receiptNumber, withdrawalId, clientId, clientName, clientEmail, requestedAmount, adminCommissionDeducted, totalVendorCommission, totalCombinedCommission, netAmountReceived, destinationType, destinationDetails, transactionId, paymentProof, status: "APPROVED", settledAt, balanceAfter }, withdrawal }`
    - **`POST /api/client/withdrawals/:id/reject`**, **`POST /api/auth/client/withdrawals/:id/reject`** -> Body `{ rejectionReason? }` -> `200` (`sendSuccess`): `data: { withdrawal }`

---

## 9. FCFS Allocation Endpoints (`/api/fcfs`, `/api/client`)

**All routes below are dual-mounted on BOTH `/api/fcfs/*` and `/api/client/*`, protected by `authenticateClientOrAdmin`.**

1. **Allocate Transaction to Next Eligible Vendor in Queue:**
   - **`POST /api/fcfs/transactions/allocate`**, **`POST /api/fcfs/allocate`**
   - **`POST /api/client/transactions/allocate`**, **`POST /api/client/allocate`**
   - **Body:** `{ clientId (optional if client token; must match own ID if client; required for admin), requestedAmount (>0, req), paymentMethod? ("bank"|"wallet"|"both", default "wallet"), clientReference?, idempotencyKey? }`
   - **Response `200 OK` (`sendSuccess`):** `data: { assigned: true, status: "ASSIGNED", transaction, vendor: { id, firstName, lastName }, wallet, paymentDetails }`
   - **Errors:** `400` invalid amount or no eligible vendor in FCFS queue; `403` client trying to allocate for another `clientId`; `404` client missing.
2. **Submit Payment Details (Client or Admin):**
   - **`POST /api/fcfs/payments/submit`**, **`POST /api/client/payments/submit`**
   - **Body:** `{ clientId?, paymentRequestId, amount, transactionId, paymentMethod?, walletId?, bankId? }`
   - **Response `200 OK` *(direct JSON)*:** Same as Section 8.9 (`status: "AWAITING_VENDOR_VERIFICATION"`).
3. **Get Client Balance & Ledger:**
   - **`GET /api/fcfs/clients/:clientId/balance`**, **`GET /api/client/clients/:clientId/balance`**
   - **Auth Rule:** Client may only view own `:clientId` (`403` otherwise); Admin/SuperAdmin may view any `:clientId`.
   - **Query Params:** `page`, `limit`
   - **Response `200 OK` (`sendSuccess`):** `data: { balance, totalEarnings, totalWithdrawn, currency, client, ledger: { transactions, pagination } }`

---

## 10. Notifications & Push Endpoints (`/api/notifications`)

### 10.1 User Push Token & Inbox (`authenticatePushUser`: Vendor / Client / Admin JWT or `moffin_admin_token` cookie)

1. **`POST /api/notifications/register-token`**
   - **Body:** `{ expoPushToken ("ExponentPushToken[...]" or "ExpoPushToken[...]", req), platform? ("ios"|"android"|"web"), deviceId?, deviceName?, appVersion? }`
   - **Response `200 OK` *(custom JSON)*:** `{ "success": true, "message": "Push notification device token registered successfully.", "data": { "device": { id, ownerRole, platform, deviceId, deviceName, appVersion, isActive, lastRegisteredAt, updatedAt } } }`
2. **`DELETE /api/notifications/unregister-token`**
   - **Token Source:** `req.body.expoPushToken` OR query `?expoPushToken=` OR header `x-expo-push-token`
   - **Response `200 OK`:** `{ "success": true, "message": "Push device token deactivated for current account.", "data": { "unregistered": boolean, "updatedCount": number } }`
3. **`GET /api/notifications/`**
   - **Query Params:** `page` (default `1`), `limit` (default `25`, max `100`), `category` (`PushNotificationCategory`), `unreadOnly` (`"true"`)
   - **Response `200 OK`:** `{ "success": true, "data": { notifications, unreadCount, activeDevicesCount, pagination } }`
4. **`GET /api/notifications/unread-count`**
   - **Response `200 OK`:** `{ "success": true, "data": { "unreadCount": number } }`
5. **`PATCH /api/notifications/read-all`**
   - **Response `200 OK`:** `{ "success": true, "data": { "updatedCount": number, "unreadCount": 0 } }`
6. **`GET /api/notifications/:id`** *(UUID param `id`)*
   - **Response `200 OK`:** `{ "success": true, "data": { notification } }` (`400` bad UUID, `404` not found)
7. **`PATCH /api/notifications/:id/read`** *(UUID param `id`)*
   - **Response `200 OK`:** `{ "success": true, "data": { notification, unreadCount } }`
8. **`DELETE /api/notifications/:id`** *(UUID param `id`)*
   - **Response `200 OK`:** `{ "success": true, "message": "Notification deleted successfully.", "data": { "deleted": true, "id": "<uuid>", "unreadCount": number } }`

### 10.2 Super Admin Broadcast & Receipt Operations (`authenticateAdmin` + `requireSuperAdmin`)

9. **`POST /api/notifications/broadcast`** & **`POST /api/notifications/admin/broadcast`** *(`broadcastLimiter`: 120 / 15m)*
   - **Body:** `{ title (min 3, req), message|body (min 3, req), broadcastType|type?, category?, audienceType? ("ALL_USERS"|"ALL_VENDORS"|"ALL_CLIENTS"|"SPECIFIC_VENDOR"|"SPECIFIC_CLIENT"|"MULTIPLE_USERS"|"FILTERED_USERS"), targetUserIds?, targetVendorIds?, targetClientIds?, targets?, userId?, ownerRole?, targetRoles?, audienceFilters?: { targetRole?, verificationStatus?, isActive?, tierName?, isWithdrawalEligible?, countryIso?, clientStatus?, businessType? }, priority? ("default"|"normal"|"high"), deepLinkScreen|screen?, imageUrl?, scheduledAt? (ISO), sendNow?, idempotencyKey?, processSynchronously? (bool) }`
   - **Response `201 Created`** *(if `status === "SCHEDULED"`)* or **`202 Accepted`** *(if `PROCESSING`/`SENT`/deduplicated)*: `{ "success": true, "message": "...", "data": { broadcast, deduplicated?, dispatchSummary? } }`
   - **Errors:** `400` short title/message, invalid `audienceType`, invalid `scheduledAt`, or 0 matched recipients.
10. **`POST /api/notifications/send`** *(`broadcastLimiter`: 120 / 15m)*
    - **Body:** `{ title (req), body|message (req), userId (UUID, req unless targets[]) OR targets: [{ ownerRole?, userId }], ownerRole? ("vendor"|"client"|"admin"), category?, type?, screen?, imageUrl?, idempotencyKey?, data? }`
    - **Response `200 OK`:** `{ "success": true, "data": { notificationId, pushDispatched, failedCount } }` *(or `{ targetedUsers, pushDispatched, failedCount }` when `targets[]` sent)*
11. **`POST /api/notifications/admin/check-receipts`**
    - **Body:** `{ ticketIds?: string[] }`
    - **Response `200 OK`:** `{ "success": true, "data": { checkedCount, okCount, errorCount, deactivatedCount } }`

---

## 11. Website Public & App Download Endpoints (`/api/website`)

1. **`GET /api/website/public`** *(Public)*
   - **Response `200 OK` (`sendSuccess`):** `data: { settings: { ...WebsiteSettings, appBuildAvailable: boolean }, blogs: BlogPost[] (published, max 12), reviews: WebsiteReview[] (approved customer_story, max 24) }`
2. **`GET /api/website/app-build`** *(Public)*
   - **Response `200 OK` (`sendSuccess`):** `data: { available, fileName, version, sizeBytes, mimeType, notes, uploadedAt, downloadPath: "/api/website/app-download"|null }`
3. **`GET /api/website/app-download`** *(Public)*
   - **Response `200 OK` *(Binary stream)*:** Sets headers `Cross-Origin-Resource-Policy: cross-origin`, `Cache-Control: no-store, max-age=0`, `Content-Type: <mimeType>`, optional `X-App-Version: <version>`, `Content-Disposition: attachment; filename="..."` via `res.download`.
   - **Error `404 Not Found`:** `{ "success": false, "message": "No app build is currently available for download." }`
4. **`GET /api/website/blogs`** *(Public)*
   - **Query Params:** `category`, `search`
   - **Response `200 OK` (`sendSuccess`):** `data: { blogs: BlogPost[] }` *(published only)*
5. **`GET /api/website/blogs/:slug`** *(Public)*
   - **Response `200 OK` (`sendSuccess`):** `data: { post }` *(includes approved `reviews`, increments `viewsCount`; `404` if missing/not published)*
6. **`POST /api/website/inquiries`** *(Public, `publicSubmissionLimiter`: 40 / 15m)*
   - **Body:** `{ fullName (min 2 chars, req), email (valid, req), phone?, company?, industry?, country?, selectedProducts?: string[], monthlyVolume?, notes?, sourcePage? }`
   - **Response `201 Created` (`sendSuccess`):** `data: { inquiry }`
7. **`POST /api/website/reviews`** *(Public, `publicSubmissionLimiter`: 40 / 15m)*
   - **Body:** `{ reviewerName (req), quote (min 10 chars, req), companyName?, roleOrLocation?, rating? (clamped 1..5, default 5), reviewType? ("customer_story"|"article_review"), blogPostId? }`
   - **Response `201 Created` (`sendSuccess`):** `data: { review }` *(created with `status: "pending"`)*

---

## 12. Blogger CMS Endpoints (`/api/blogger`)

1. **`POST /api/blogger/login`** *(Public, `bloggerAuthLimiter`: 30 / 15m)*
   - **Body:** `{ email, password }`
   - **Response `200 OK` (`sendSuccess`):** Sets HttpOnly cookie `moffin_blogger_token` (7d) & returns `data: { token, blogger }` (`401` invalid creds, `403` suspended).
2. **`POST /api/blogger/logout`** *(Public)*
   - **Response `200 OK` (`sendSuccess`):** Clears cookie `moffin_blogger_token`, `data: {}`.
3. **`GET /api/blogger/dashboard`** *(`authenticateBlogger`)*
   - **Response `200 OK` (`sendSuccess`):** `data: { blogger, posts, reviews, stats: { totalPosts, publishedPosts, draftPosts, totalReviews, pendingReviews, approvedReviews } }`
4. **`POST /api/blogger/posts`** *(`authenticateBlogger`)*
   - **Body:** `{ title (min 4 chars, req), slug?, status? ("draft"|"published"|"archived"), authorName?, category?, excerpt?, content?, coverImage?, readTime?, metaTitle?, metaDescription?, focusKeyword?, metaKeywords?, canonicalUrl?, ogTitle?, ogDescription?, ogImage?, noIndex? }`
   - **Response `201 Created` (`sendSuccess`):** `data: { post }`
5. **`PATCH /api/blogger/posts/:postId`** *(`authenticateBlogger`, UUID param `postId`)*
   - **Body:** Partial post fields (`status` validated against `draft|published|archived`)
   - **Response `200 OK` (`sendSuccess`):** `data: { post }` (`404` if missing)
6. **`DELETE /api/blogger/posts/:postId`** *(`authenticateBlogger`, UUID param `postId`)*
   - **Response `200 OK` (`sendSuccess`):** `data: { deletedId }` (`404` if missing)
7. **`POST /api/blogger/upload-image`** *(`authenticateBlogger`)*
   - **Content-Type:** `multipart/form-data`, required field `coverImage` (image max 10MB)
   - **Response `201 Created` (`sendSuccess`):** `data: { url, publicId }`
8. **`PATCH /api/blogger/reviews/:reviewId`** *(`authenticateBlogger`, UUID param `reviewId`)*
   - **Body:** `{ status ("pending"|"approved"|"rejected"), bloggerNote? }`
   - **Response `200 OK` (`sendSuccess`):** `data: { review }` (`400` bad status, `404` not found)

---

## 13. Super Admin & Admin Endpoints (`/api/admin`)

### 13.1 Admin Auth & Dashboard
1. **`POST /api/admin/login`** *(Public, `adminAuthLimiter`: 30 / 15m)*
   - **Body:** `{ email, password }` *(SuperAdmin authenticated against Supabase Auth + PostgreSQL `AdminAccount`)*
   - **Response `200 OK` (`sendSuccess`):** Sets HttpOnly cookies `moffin_admin_token` & `moffin_admin_refresh`; `data: { token, refreshToken, expiresIn, admin }` (`401` bad creds, `403` inactive or `role !== "super_admin"`).
2. **`POST /api/admin/refresh`** *(Public)*
   - **Input:** `{ refreshToken }` in body **OR** cookie `moffin_admin_refresh`
   - **Response `200 OK` (`sendSuccess`):** Updates cookies & returns `data: { token, refreshToken, expiresIn, admin }` (`401` missing/expired, `403` inactive/non-superadmin).
3. **`POST /api/admin/logout`** *(Public)*
   - **Response `200 OK` (`sendSuccess`):** Clears `moffin_admin_token` & `moffin_admin_refresh`, `data: {}`.
4. **`GET /api/admin/me`** *(`SuperAdmin`)* -> `200` (`sendSuccess`): `data: { admin }`
5. **`GET /api/admin/dashboard-summary`** *(`SuperAdmin`)* -> `200` (`sendSuccess`): `data: { vendors, vendorWallets, clients, topUps, confirmations, transactions, withdrawals, profits, platform, timeline (14-day series), recentOrders, recentVendors, recentTopUps, recentAuditLogs }`

### 13.2 Vendor Management & KYC
6. **`GET /api/admin/vendors/pending`** *(`Admin`)* -> Query `page` (10, max 100), `limit` -> `200`: `data: { vendors, pagination }`
7. **`GET /api/admin/vendors`** *(`Admin`)* -> Query `page` (10), `limit`, `verificationStatus` (`pending|approved|rejected`), `isActive` (`true|false`), `search` -> `200`: `data: { vendors, pagination }`
8. **`GET /api/admin/vendors/:vendorId`** *(`Admin`, UUID)* -> `200`: `data: { vendor }`
9. **`PATCH /api/admin/vendors/:vendorId/approve`** *(`SuperAdmin`, UUID)* -> Approves KYC, creates wallet & FCFS queue entry, notifies vendor -> `200`: `data: { vendor }`
10. **`PATCH /api/admin/vendors/:vendorId/reject`** *(`SuperAdmin`, UUID)* -> Body `{ rejectionReason (req) }` -> `200`: `data: { vendor }`
11. **`PATCH /api/admin/vendors/:vendorId/activate`** *(`SuperAdmin`, UUID)* -> Sets `isActive: true` on vendor & queue, notifies vendor -> `200`: `data: { vendor }`
12. **`PATCH /api/admin/vendors/:vendorId/deactivate`** *(`SuperAdmin`, UUID)* -> Sets `isActive: false` on vendor & queue, notifies vendor -> `200`: `data: { vendor }`
13. **`PATCH /api/admin/vendors/:vendorId/withdrawal-eligibility`** *(`SuperAdmin`, UUID)* -> Body `{ isWithdrawalEligible (bool), reason? }` -> `200`: `data: { vendor }`
14. **`PATCH /api/admin/vendors/:vendorId/documents/:documentId/review`** *(`SuperAdmin`, UUIDs)* -> Body `{ status ("approved"|"rejected"|"pending", req), notes? }` -> `200`: `data: { document }`

### 13.3 Top-Ups & Payment Confirmations
15. **`GET /api/admin/topups`** *(`Admin`)* -> Query `page` (20), `limit`, `status`, `vendorId` -> `200`: `data: { topUps, pagination }`
16. **`POST /api/admin/topups/:id/respond`** *(`Admin`, UUID)*
    - **Body:** Any of `selectedDestinationIds|selectedDestinations|destinationIds|paymentDestinationId|destinationId` (at least 1 active destination ID required, unless provided via `destinationAllocations|allocations: [{ destinationId, amount }]`), `approvedAmount?`, `adminMessage|adminNotes|notes?`
    - **Response `200 OK` (`sendSuccess`):** `data: { topUpRequestId, topUpId, status: "AWAITING_PAYMENT", approvedAmount, selectedDestinations, assignedDestinations, destinationAllocations, adminResponse }`
    - **Errors:** `400` status not `PENDING_ADMIN_RESPONSE`/`AWAITING_PAYMENT`, missing/inactive destinations, split sum != `approvedAmount`.
17. **`GET /api/admin/payment-confirmations`** *(`Admin`)* -> Query `page` (20), `limit`, `status` -> `200`: `data: { confirmations, pagination }`
18. **`POST /api/admin/payment-confirmations/:id/approve`** & **`POST /api/admin/topups/:id/approve`** *(`SuperAdmin`, UUID confirmation ID)*
    - **Response `200 OK` (`sendSuccess`):** `data: { status: "APPROVED", creditedAmount, vendorId, walletBalance, availableBalance, transactionNumber, outboxKeys }` *(Note: credits wallet atomically, moves vendor to end of FCFS queue, recalculates tier, triggers `Wallet Top-up Successful` notification.)*
19. **`POST /api/admin/payment-confirmations/:id/reject`** & **`POST /api/admin/topups/:id/reject`** *(`SuperAdmin`, UUID confirmation ID)*
    - **Body:** `{ rejectionReason (required) }`
    - **Response `200 OK` (`sendSuccess`):** `data: { confirmationId, status: "REJECTED", rejectionReason }`

### 13.4 Company Payment Destinations
20. **`GET /api/admin/payment-destinations`** *(`Admin`)* -> Query `isActive`, `type` (`all|bank|wallet`), `countryIso`, `countryCode`, `search`, optional `page`, `limit` -> `200`: `data: { destinations, pagination?, stats? }`
21. **`POST /api/admin/payment-destinations`** *(`SuperAdmin`)* -> `multipart/form-data` (`qrCode` image optional) or JSON `{ type|destinationType ("bank"|"wallet", req), name?, bankName?, accountNumber?, branchName?, ifscCode?, accountHolderName?, walletName?, walletId?, qrCode?, minAmount?, maxAmount?, dailyLimit?, instructions?, countryName?, countryIso?, countryCode?, dialCodeDisplay?, sourceTag?, isActive? }` -> `201`: `data: { destination }`
22. **`POST /api/admin/payment-destinations/seed-catalog`** *(`SuperAdmin`)* -> `200`: `data: { deletedCount, insertedCount }`
23. **`GET /api/admin/payment-destinations/:id`** *(`Admin`, UUID)* -> `200`: `data: { destination }` (`404` if missing)
24. **`PATCH /api/admin/payment-destinations/:id`** *(`SuperAdmin`, UUID)* -> `multipart/form-data` (`qrCode` optional) or partial JSON -> `200`: `data: { destination }`
25. **`PATCH /api/admin/payment-destinations/:id/toggle`** *(`SuperAdmin`, UUID)* -> `200`: `data: { destination }`
26. **`DELETE /api/admin/payment-destinations/:id`** *(`SuperAdmin`, UUID)* -> Soft-deactivates if referenced by confirmations, else hard deletes -> `200`: `{ success: true, message: "Payment destination deleted successfully", data: {} }`

### 13.5 Vendor Wallets & FCFS Queue Monitoring
27. **`GET /api/admin/vendors/:vendorId/wallet`** *(`Admin`, UUID)* -> `200`: `data: { wallet }`
28. **`GET /api/admin/vendors/:vendorId/transactions`** *(`Admin`, UUID)* -> Query same as Section 7.6 (`page`, `limit`, `transactionType`, `timeframe`, `period`, `month`, `year`) -> `200`: `data: { transactions, pagination }`
29. **`GET /api/admin/fcfs/vendors`** *(`Admin`)* -> Query `isActive`, `page` (50, max 200), `limit` -> `200`: `data: { queue, pagination }`
30. **`PATCH /api/admin/fcfs/reorder`** *(`SuperAdmin`)* -> Body `{ vendorOrder: string[] }` OR `{ vendorId, newPriorityPosition (>=1) }` -> `200`: `data: { data: { vendorOrder } | FcfsQueue }`
31. **`GET /api/admin/fcfs/transactions`** *(`Admin`)* -> Query `page` (20), `limit`, `vendorId`, `clientId` -> `200`: `data: { transactions, pagination }`

### 13.6 Tiers & Manual Commission Overrides
32. **`GET /api/admin/tiers/analytics`** *(`Admin`)* -> Query `year`, `month` -> `200`: `data: { analytics }`
33. **`POST /api/admin/tiers/run-monthly-reset`** *(`SuperAdmin`)* -> Body `{ year?, month? }` -> `200`: `data: { year, month, monthLabel, closedCount, totalCycleVolume }`
34. **`GET /api/admin/tiers`** *(`Admin`)* -> Query `isActive`, `divisionGroup` -> `200`: `data: { tiers }`
35. **`POST /api/admin/tiers`** *(`SuperAdmin`)* -> Body `{ name?, displayName?, divisionGroup (req), minTopUp|minAmount, maxTopUp|maxAmount, commissionRate|commissionPercentage (0..100), level?, orderPriority|priorityRank?, icon?, description?, isActive? }` -> `201`: `data: { tier }` (`400` overlapping active range or duplicate `displayName`)
36. **`GET /api/admin/tiers/:id`** *(`Admin`, UUID)* -> `200`: `data: { tier }`
37. **`PATCH /api/admin/tiers/:id`** *(`SuperAdmin`, UUID)* -> Partial tier payload -> `200`: `data: { tier }`
38. **`DELETE /api/admin/tiers/:id`** *(`SuperAdmin`, UUID)* -> `200`: `sendSuccess(200, "Tier \"...\" deleted successfully")`
39. **`GET /api/admin/vendors/:vendorId/tier-progress`** *(`Admin`, UUID)* -> `200`: `data: { progress, ...progress }`
40. **`GET /api/admin/vendors/:vendorId/monthly-history`** *(`Admin`, UUID)* -> `200`: `data: { history }`
41. **`GET /api/admin/vendors/:vendorId/tier-movements`** *(`Admin`, UUID)* -> `200`: `data: { movements }`
42. **`POST /api/admin/vendors/:vendorId/manual-commission`** *(`SuperAdmin`, UUID)* -> Body `{ commissionRate|rate|manualCommissionRate (0..100, req), reason? }` -> `200`: `data: { commissionMode: "MANUAL", effectiveCommissionRate, manualCommissionRate, manualCommissionReason, currentTierId, currentTierName, currentTierDisplayName }`
43. **`DELETE /api/admin/vendors/:vendorId/manual-commission`** *(`SuperAdmin`, UUID)* -> `200`: `data: { commissionMode: "AUTO", effectiveCommissionRate, currentTierId, currentTierName, currentTierDisplayName }`

### 13.7 Vendor Commission Withdrawals (Admin)
44. **`GET /api/admin/withdrawals`** *(`Admin`)* -> Query `page` (20), `limit`, `status` (`all` or `VendorWithdrawalStatus`), `search` -> `200`: `data: { withdrawals, stats, pagination }`
45. **`GET /api/admin/withdrawals/:id`** *(`Admin`; UUID or `WTH-...` code)* -> `200`: `data: { withdrawal }`
46. **`POST /api/admin/withdrawals/:id/send-payment`** *(`SuperAdmin`)* -> `multipart/form-data` (optional `paymentProof` image/PDF) or JSON `{ transactionId (UTR, req), paymentProof?, adminNotes? }` -> `200`: `data: { withdrawal }` *(sets `PAYMENT_SENT_BY_ADMIN` and emits `Withdrawal Approved` + `Withdrawal Processing`)*
47. **`POST /api/admin/withdrawals/:id/reject`** *(`SuperAdmin`)* -> Body `{ rejectionReason? }` -> `200`: `data: { withdrawal }` *(emits `Withdrawal Request Rejected`)*

### 13.8 Clients, Client Withdrawals, Legacy Payments, Profits & Audit Logs
48. **`GET /api/admin/clients/stats`** *(`Admin`)* -> `200`: `data: { totalClients, activeClients, inactiveClients, blockedClients, verifiedClients, unverifiedClients }`
49. **`GET /api/admin/clients`** *(`Admin`)* -> Query `page` (20), `limit`, `status` (`active|inactive|blocked|verified|unverified`), `search`, `sortBy`, `sortOrder` (`asc|desc`) -> `200`: `data: { clients, pagination }`
50. **`GET /api/admin/clients/transactions`** & **`GET /api/admin/client-transactions`** *(`Admin`)* -> Query `page` (20), `limit`, `search`, `status`, `clientId`, `vendorId`, `sortBy`, `sortOrder` -> `200`: `data: { transactions, summary, pagination }`
51. **`GET /api/admin/clients/:clientId`** *(`Admin`, UUID)* -> `200`: `data: { client, financialSummary, recentTransactions }`
52. **`PATCH /api/admin/clients/:clientId/status`** *(`SuperAdmin`, UUID)* -> Body `{ status? ("active"|"inactive"|"blocked"), isActive?, isBlocked?, isVerified?, reason? }` -> `200`: `data: { client }`
53. **`GET /api/admin/legacy-payments`** *(`Admin`)* -> Latest 100 `LegacyClientPayment` rows -> `200`: `{ success: true, message: "Legacy client payments retrieved successfully", data: { payments, count } }`
54. **`GET /api/admin/client-withdrawals`** *(`Admin`)* -> Query `page` (20), `limit`, `status`, `search` -> `200`: `data: { withdrawals, stats, pagination }`
55. **`GET /api/admin/client-withdrawals/:id`** *(`Admin`; UUID or `CWTH-...` code)* -> `200`: `data: { withdrawal, client, clientFinancials, transactionHistory }`
56. **`POST /api/admin/client-withdrawals/:id/send-payment`** *(`SuperAdmin`)* -> `multipart/form-data` (optional `paymentProof` image/PDF) or JSON `{ transactionId (req), adminCommission?, adminCommissionPercentage?, vendorCommissionDeducted?, paymentProof?, adminNotes? }` -> `200`: `data: { withdrawal }` *(validates `vendorComm + adminComm < requestedAmount`)*
57. **`GET /api/admin/profits`** *(`Admin`)* -> Query `page` (20), `limit`, `search`, `clientId`, `status` -> `200`: `data: { summary, clientBreakdown, profitLedger, pagination }`
58. **`GET /api/admin/audit-logs`** *(`Admin`)* -> Query `page`, `limit` (100, max 250), `actorRole`, `search` -> **`200 OK` *(direct JSON)*:** `{ "success": true, "count": number, "data": { logs, count, pagination } }`

### 13.9 Website CMS & App Build Management (`SuperAdmin`)
59. **`GET /api/admin/website/overview`** -> `200`: `data: { settings, inquiries, bloggers, blogs, reviews, summary }`
60. **`PATCH /api/admin/website/inquiries/:inquiryId`** *(UUID)* -> Body `{ status? ("new"|"contacted"|"qualified"|"closed"), adminNotes? }` -> `200`: `data: { inquiry }`
61. **`DELETE /api/admin/website/inquiries/:inquiryId`** *(UUID)* -> `200`: `data: { deletedId }`
62. **`PUT /api/admin/website/settings`** -> Body `{ instagramUrl?, threadsUrl?, linkedinUrl?, facebookUrl?, twitterUrl?, supportPhone?, supportEmail?, officeLocation? }` -> `200`: `data: { settings }`
63. **`POST /api/admin/website/app-build`** -> `multipart/form-data` field `appBuild` (`.apk,.aab,.ipa,.zip`, max `250 MB`), optional `version` (<=40 chars), `notes` (<=500 chars). Replaces and deletes previous build file on disk -> `200`: `data: { settings, replacedPreviousBuild }`
64. **`POST /api/admin/website/app-build/init`** -> Starts a chunked build upload session (used by browser UI to stay under upstream proxy body limits). Body `{ fileName (req), fileSize (int >0 <=250MB, req), chunkSize? (default 4MB, max 10MB), totalChunks?, version?, notes? }` -> `201`: `data: { uploadId, chunkSize, totalChunks, fileSize, maxBytes }`
65. **`POST /api/admin/website/app-build/chunk/:uploadId`** *(UUID)* -> Uploads one binary chunk (`multipart/form-data` field `chunk`, max `10 MB`) with `chunkIndex` (`0..totalChunks-1`) in form body or query -> `200`: `data: { uploadId, chunkIndex, receivedBytes, totalChunks }`
66. **`POST /api/admin/website/app-build/complete/:uploadId`** *(UUID)* -> Verifies & assembles all uploaded chunks on disk, commits `WebsiteSettings`, deletes previous build file + temp chunks. Optional body `{ version?, notes? }` -> `200`: `data: { settings, replacedPreviousBuild }`
67. **`DELETE /api/admin/website/app-build/chunk/:uploadId`** *(UUID)* -> Aborts an in-progress chunked upload session and removes temporary chunks -> `200`: `data: { uploadId, deleted }`
68. **`DELETE /api/admin/website/app-build`** -> Clears DB build metadata & deletes stored build file on disk -> `200`: `data: { settings }`
69. **`POST /api/admin/website/bloggers`** -> Body `{ name (>=2, req), email (req), password (>=6, req), bio? }` -> `201`: `data: { blogger }` (`409` duplicate email)
70. **`PATCH /api/admin/website/bloggers/:bloggerId/status`** *(UUID)* -> Body `{ isActive (bool) }` -> `200`: `data: { blogger }`
71. **`PATCH /api/admin/website/bloggers/:bloggerId/password`** *(UUID)* -> **Body:** `{ "password": "<new >=6 chars>" }` *(Note for QA: controller reads `req.body.password`, NOT `newPassword`)* -> `200`: `data: { reset: true }`
72. **`PATCH /api/admin/website/reviews/:reviewId`** *(UUID)* -> Body `{ status? ("pending"|"approved"|"rejected"), bloggerNote? }` -> `200`: `data: { review }`
73. **`DELETE /api/admin/website/reviews/:reviewId`** *(UUID)* -> `200`: `data: { deletedId }`

### 13.10 Admin Broadcast Notifications & Delivery Analytics (`SuperAdmin`)
74. **`GET /api/admin/notifications/recipients`** -> Query `role` (`all|vendor|client`), `search`, `limit` (`5..50`, default `30`) -> `200`: `{ success: true, data: { vendors, clients } }`
75. **`GET /api/admin/notifications/broadcasts`** -> Query `page` (15), `limit`, `status` (`all` or `BroadcastStatus`), `type` (`all` or `BroadcastType`), `search` -> `200`: `{ success: true, data: { broadcasts, stats, pagination } }`
76. **`GET /api/admin/notifications/broadcasts/:id`** *(UUID)* -> `200`: `{ success: true, data: { broadcast, readStats: { readCount, unreadCount, totalInAppCreated }, deliveryBreakdown, deliveryLogs } }`
77. **`POST /api/admin/notifications/broadcasts`** -> Same body & `201`/`202` response as `POST /api/notifications/broadcast` (no extra `broadcastLimiter` on `/admin/notifications/broadcasts`)
78. **`POST /api/admin/notifications/broadcasts/:id/cancel`** *(UUID)* -> Cancels `SCHEDULED` broadcast -> `200`: `{ success: true, message: "Scheduled broadcast notification cancelled.", data: { broadcast } }`
79. **`POST /api/admin/notifications/broadcasts/:id/retry`** *(UUID)* -> Retries up to 500 failed delivery logs (`retryCount < 3`) -> `200`: `{ success: true, message: "...", data: { broadcast, retriedCount, succeededCount, stillFailedCount } }`
80. **`POST /api/admin/notifications/upload-image`** -> `multipart/form-data` field `image` (max 5MB) -> `201`: `{ success: true, message: "Broadcast notification image uploaded successfully.", data: { imageUrl, publicId } }`
81. **`POST /api/admin/notifications/check-receipts`** -> Same as `POST /api/notifications/admin/check-receipts` -> `200`: `{ success: true, data: { checkedCount, okCount, errorCount, deactivatedCount } }`

---

## 14. Socket.IO Real-Time Events

Handshake supports `auth.token`, `Authorization: Bearer <token>`, cookies `moffin_admin_token` / `moffin_blogger_token`, `x-admin-api-key` + `x-admin-role`, or `auth.publicWebsite: true`:

| Event Names | Triggered By |
| --- | --- |
| `topup:updated`, `confirmation:updated`, `destination:updated` | Top-up creation/response, proof submission/approve/reject, destination CRUD |
| `withdrawal:updated`, `wallet:updated`, `queue:updated`, `tier:updated` | Vendor/Client withdrawals, FCFS allocation, payment settlement, manual/auto tier changes |
| `vendor:updated`, `client:updated`, `client_payment:updated` | Account KYC/status updates, client payment submission/approval/rejection |
| `website:inquiry_updated`, `website:settings_updated`, `website:blog_updated`, `website:review_updated`, `website:blogger_updated` | Website CMS, app build, inquiries, blogs, reviews, bloggers |
| `notification:new`, `notification:unread_count`, `broadcast:updated` | Real-time push/in-app notification & broadcast status updates |
