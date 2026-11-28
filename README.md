# Moffin Main Backend

Core TypeScript + Express API server connected to Supabase PostgreSQL via Prisma ORM (`@prisma/adapter-pg`) and Cloudinary.

## Stack

- Node.js & TypeScript (`ESM`)
- Express 5
- Prisma ORM (`@prisma/client`, `@prisma/adapter-pg`, `pg`)
- Supabase PostgreSQL
- Cloudinary (`cloudinary`)
- Auth & Uploads (`bcryptjs`, `jsonwebtoken`, `multer`)
- Security & performance middleware (`helmet`, `cors`, `compression`, `express-rate-limit`)

## Project Structure

```text
Main Backend/
├── prisma/
│   └── schema.prisma
├── prisma.config.ts
├── src/
│   ├── config/
│   │   ├── env.ts
│   │   ├── database.ts
│   │   ├── supabase.ts
│   │   └── cloudinary.ts
│   ├── controllers/
│   │   └── vendorAuth.controller.ts
│   ├── middleware/
│   │   ├── authMiddleware.ts
│   │   ├── errorHandler.ts
│   │   └── uploadMiddleware.ts
│   ├── routes/
│   │   ├── health.routes.ts
│   │   └── vendorAuth.routes.ts
│   ├── services/
│   │   └── vendorAuth.service.ts
│   ├── utils/
│   │   ├── asyncHandler.ts
│   │   ├── cloudinaryUpload.ts
│   │   └── countryCodes.ts
│   ├── app.ts
│   └── server.ts
├── tests/
│   ├── databaseConnection.test.ts
│   └── vendorAuth.test.ts
├── .env
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

## API Endpoints

- `GET /api/health` — Express server health status
- `GET /api/health/database` — PostgreSQL connectivity check via Prisma
- `GET /api/vendors/country-codes` — Searchable world calling codes list
- `POST /api/vendors/register` / `POST /api/vendors/signup` (also `/api/auth/vendor/register` / `/signup`) — Register unverified vendor in PostgreSQL (`vendors` table) with bcrypt hash, normalized mobile/WhatsApp country codes, optional `profilePhoto` upload via Cloudinary, and dispatch a 6-digit email verification OTP via Nodemailer
- `POST /api/vendors/verify-otp` / `POST /api/vendors/verify-email` — Verify 6-digit email OTP, activate email verification status in PostgreSQL, and issue JWT token
- `POST /api/vendors/resend-otp` — Resend email verification OTP via Nodemailer (with cooldown protection)
- `POST /api/vendors/login` (also `/api/auth/vendor/login`) — Authenticate verified vendor against PostgreSQL `vendors` table and issue JWT token
- `POST /api/vendors/login-otp/request` (also `/login/otp/request`) — Send a 6-digit login OTP via Nodemailer to a verified vendor's email (with cooldown protection)
- `POST /api/vendors/login-otp/verify` (also `/login/otp/verify`) — Verify 6-digit login OTP and issue JWT token
- `GET /api/vendors/me` (also `/api/auth/vendor/me`) — Fetch authenticated vendor profile (`Authorization: Bearer <token>`)
- `PATCH /api/vendors/me/profile-photo` (also `POST /api/vendors/me/profile-photo`) — Upload/replace authenticated vendor profile photo on Cloudinary and store the `secure_url` in PostgreSQL `vendors.profile_photo`
