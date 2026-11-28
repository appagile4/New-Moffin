import assert from "node:assert/strict";
import type { Server } from "node:http";
import app from "../src/app.js";
import { disconnectDatabase, prisma } from "../src/config/database.js";
import { setOtpEmailSenderForTests } from "../src/services/email.service.js";
import {
  destroyCloudinaryAsset,
  extractCloudinaryPublicId,
} from "../src/utils/cloudinaryUpload.js";

const SAMPLE_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const runVendorAuthTests = async () => {
  const createdVendorIds: string[] = [];
  const uploadedPublicIds = new Set<string>();
  const capturedOtps = new Map<string, string>();
  const capturedPurposes = new Map<string, string | undefined>();
  let server: Server | null = null;

  setOtpEmailSenderForTests(async ({ toEmail, otp, purpose }) => {
    capturedOtps.set(toEmail.toLowerCase(), otp);
    capturedPurposes.set(toEmail.toLowerCase(), purpose);
  });

  try {
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const address = server.address();
    assert.ok(address && typeof address === "object", "Ephemeral server port required");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const ts = Date.now();
    const testEmail = `vendor_pg_${ts}@example.com`;
    const localPhone = `98${String(ts).slice(-8)}`;
    const waPhone = `415${String(ts).slice(-7)}`;

    // 1. Country codes lookup
    const codesRes = await fetch(`${baseUrl}/api/vendors/country-codes?search=india`);
    const codesJson = (await codesRes.json()) as {
      success: boolean;
      data: { countries: Array<{ iso2: string; dialCode: string }> };
    };
    assert.equal(codesRes.status, 200);
    assert.ok(
      codesJson.data.countries.some((c) => c.iso2 === "IN" && c.dialCode === "+91"),
      "Country codes search returns India (+91)"
    );

    // 2. Validation failures on signup
    const shortPassRes = await fetch(`${baseUrl}/api/vendors/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Aarav",
        lastName: "Sharma",
        email: testEmail,
        password: "123",
        mobileNumber: localPhone,
      }),
    });
    assert.equal(shortPassRes.status, 400, "Rejects password shorter than 6 characters");

    // 3. Vendor Signup (multipart/form-data with profile photo) creates unverified account,
    //    uploads photo to Cloudinary, stores URL in PostgreSQL, and sends 6-digit OTP email
    const signupForm = new FormData();
    signupForm.append("firstName", "Aarav");
    signupForm.append("lastName", "Sharma");
    signupForm.append("email", testEmail);
    signupForm.append("password", "Password@123");
    signupForm.append("countryIso", "IN");
    signupForm.append("countryCode", "+91");
    signupForm.append("mobileNumber", localPhone);
    signupForm.append("whatsappCountryIso", "US");
    signupForm.append("whatsappCountryCode", "+1");
    signupForm.append("whatsappNumber", waPhone);
    signupForm.append("telegramId", "@aarav_vendor");
    signupForm.append(
      "profilePhoto",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "avatar.png"
    );

    const signupRes = await fetch(`${baseUrl}/api/vendors/register`, {
      method: "POST",
      body: signupForm,
    });
    const signupJson = (await signupRes.json()) as {
      success: boolean;
      data: {
        requiresEmailVerification: boolean;
        email: string;
        token?: string;
        vendor: {
          id: string;
          email: string;
          mobileNumber: string;
          whatsappNumber: string;
          countryIso: string;
          profilePhoto: string | null;
          verificationStatus: string;
          isEmailVerified: boolean;
          passwordHash?: string;
          otpCodeHash?: string;
        };
      };
    };
    assert.equal(signupRes.status, 201, "Signup creates unverified vendor with 201");
    assert.equal(signupJson.success, true);
    assert.equal(signupJson.data.requiresEmailVerification, true);
    assert.equal(signupJson.data.token, undefined, "Never issues JWT before email verification");
    assert.equal(signupJson.data.vendor.isEmailVerified, false);
    assert.equal(signupJson.data.vendor.passwordHash, undefined, "Never exposes passwordHash");
    assert.equal(signupJson.data.vendor.otpCodeHash, undefined, "Never exposes otpCodeHash");
    assert.equal(signupJson.data.vendor.mobileNumber, `+91${localPhone}`);
    assert.equal(signupJson.data.vendor.whatsappNumber, `+1${waPhone}`);
    assert.ok(
      signupJson.data.vendor.profilePhoto?.startsWith("https://res.cloudinary.com/"),
      "Signup uploads profile photo to Cloudinary and returns secure_url"
    );

    const initialPhotoPublicId = extractCloudinaryPublicId(
      signupJson.data.vendor.profilePhoto
    );
    if (initialPhotoPublicId) uploadedPublicIds.add(initialPhotoPublicId);

    const vendorId = signupJson.data.vendor.id;
    createdVendorIds.push(vendorId);

    const firstOtp = capturedOtps.get(testEmail);
    assert.ok(firstOtp && /^\d{6}$/.test(firstOtp), "Dispatched 6-digit OTP via email service");

    // 4. Verify database persistence, Cloudinary URL storage & hashed OTP/password
    const dbVendor = await prisma.vendor.findUnique({ where: { id: vendorId } });
    assert.ok(dbVendor, "Vendor persisted in PostgreSQL vendors table");
    assert.equal(dbVendor.isEmailVerified, false);
    assert.equal(
      dbVendor.profilePhoto,
      signupJson.data.vendor.profilePhoto,
      "Cloudinary URL persisted in PostgreSQL vendors.profile_photo"
    );
    assert.ok(
      dbVendor.otpCodeHash && dbVendor.otpCodeHash !== firstOtp,
      "OTP stored hashed in PostgreSQL"
    );
    assert.ok(
      dbVendor.passwordHash.startsWith("$2") && dbVendor.passwordHash !== "Password@123",
      "Password stored as bcrypt hash in PostgreSQL"
    );

    // 5. Login blocked until OTP verification
    const unverifiedLoginRes = await fetch(`${baseUrl}/api/vendors/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, password: "Password@123" }),
    });
    const unverifiedLoginJson = (await unverifiedLoginRes.json()) as {
      success: boolean;
      data?: { requiresEmailVerification?: boolean };
    };
    assert.equal(unverifiedLoginRes.status, 403, "Unverified vendor login rejected with 403");
    assert.equal(unverifiedLoginJson.data?.requiresEmailVerification, true);

    // 6. Wrong OTP increments attempts; resend cooldown enforces 429
    const wrongOtp = firstOtp === "000000" ? "111111" : "000000";
    const badOtpRes = await fetch(`${baseUrl}/api/vendors/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, otp: wrongOtp }),
    });
    assert.equal(badOtpRes.status, 400, "Wrong OTP rejected with 400");

    const cooldownRes = await fetch(`${baseUrl}/api/vendors/resend-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.equal(cooldownRes.status, 429, "Resend within cooldown rejected with 429");

    // Simulate cooldown elapsed and resend OTP
    await prisma.vendor.update({
      where: { id: vendorId },
      data: { otpLastSentAt: new Date(Date.now() - 120_000) },
    });
    const resendRes = await fetch(`${baseUrl}/api/vendors/resend-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.equal(resendRes.status, 200, "Resend OTP succeeds after cooldown");
    const secondOtp = capturedOtps.get(testEmail);
    assert.ok(secondOtp && /^\d{6}$/.test(secondOtp), "Resend emits fresh 6-digit OTP");

    // 7. Verify OTP succeeds and issues JWT token
    const verifyRes = await fetch(`${baseUrl}/api/vendors/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, otp: secondOtp }),
    });
    const verifyJson = (await verifyRes.json()) as {
      success: boolean;
      data: {
        token: string;
        vendor: { id: string; isEmailVerified: boolean; emailVerifiedAt: string | null };
      };
    };
    assert.equal(verifyRes.status, 200, "Valid OTP verifies email with 200");
    assert.ok(verifyJson.data.token, "Verification issues JWT token");
    assert.equal(verifyJson.data.vendor.isEmailVerified, true);
    assert.ok(verifyJson.data.vendor.emailVerifiedAt);

    // 8. Duplicate email & mobile checks against verified vendor
    const dupEmailRes = await fetch(`${baseUrl}/api/auth/vendor/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Other",
        lastName: "User",
        email: testEmail,
        password: "Password@123",
        mobileNumber: "9998887776",
      }),
    });
    assert.equal(dupEmailRes.status, 409, "Rejects duplicate verified vendor email with 409");

    const dupMobileRes = await fetch(`${baseUrl}/api/vendors/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Other",
        lastName: "User",
        email: `other_${ts}@example.com`,
        password: "Password@123",
        countryIso: "IN",
        mobileNumber: localPhone,
      }),
    });
    assert.equal(dupMobileRes.status, 409, "Rejects duplicate vendor mobile with 409");

    // 9. Wrong password & verified login
    const badLoginRes = await fetch(`${baseUrl}/api/vendors/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, password: "WrongPassword" }),
    });
    assert.equal(badLoginRes.status, 401, "Rejects wrong password with 401");

    const loginRes = await fetch(`${baseUrl}/api/auth/vendor/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, password: "Password@123" }),
    });
    const loginJson = (await loginRes.json()) as {
      success: boolean;
      data: { token: string; vendor: { id: string; passwordHash?: string } };
    };
    assert.equal(loginRes.status, 200, "Verified vendor login succeeds with 200");
    assert.ok(loginJson.data.token);
    assert.equal(loginJson.data.vendor.id, vendorId);
    assert.equal(loginJson.data.vendor.passwordHash, undefined);

    // 10. Protected /me endpoint & deactivated account block
    const unauthMeRes = await fetch(`${baseUrl}/api/vendors/me`);
    assert.equal(unauthMeRes.status, 401, "Unauthenticated /me rejected with 401");

    const authMeRes = await fetch(`${baseUrl}/api/vendors/me`, {
      headers: { Authorization: `Bearer ${loginJson.data.token}` },
    });
    assert.equal(authMeRes.status, 200, "Authenticated /me succeeds with 200");

    // 11. Authenticated profile photo update uploads to Cloudinary and updates PostgreSQL
    const photoUpdateForm = new FormData();
    photoUpdateForm.append(
      "profilePhoto",
      new Blob([SAMPLE_PNG_BUFFER], { type: "image/png" }),
      "updated-avatar.png"
    );
    const updatePhotoRes = await fetch(`${baseUrl}/api/vendors/me/profile-photo`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${loginJson.data.token}` },
      body: photoUpdateForm,
    });
    const updatePhotoJson = (await updatePhotoRes.json()) as {
      success: boolean;
      data: { vendor: { profilePhoto: string | null }; profilePhoto: string | null };
    };
    assert.equal(updatePhotoRes.status, 200, "Profile photo update succeeds with 200");
    assert.ok(
      updatePhotoJson.data.profilePhoto?.startsWith("https://res.cloudinary.com/"),
      "Profile photo update returns Cloudinary secure_url"
    );
    const updatedPublicId = extractCloudinaryPublicId(updatePhotoJson.data.profilePhoto);
    if (updatedPublicId) uploadedPublicIds.add(updatedPublicId);

    const refreshedDbVendor = await prisma.vendor.findUnique({ where: { id: vendorId } });
    assert.equal(
      refreshedDbVendor?.profilePhoto,
      updatePhotoJson.data.profilePhoto,
      "Updated Cloudinary URL persisted in PostgreSQL"
    );

    // 12. Login with OTP flow for verified vendor
    await prisma.vendor.update({
      where: { id: vendorId },
      data: { otpLastSentAt: new Date(Date.now() - 120_000) },
    });
    const loginOtpReqRes = await fetch(`${baseUrl}/api/vendors/login-otp/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.equal(loginOtpReqRes.status, 200, "Verified vendor login OTP request succeeds with 200");
    assert.equal(capturedPurposes.get(testEmail), "login", "Login OTP email sent with purpose='login'");
    const loginOtp = capturedOtps.get(testEmail);
    assert.ok(loginOtp && /^\d{6}$/.test(loginOtp), "Dispatched 6-digit login OTP");

    const loginOtpBadRes = await fetch(`${baseUrl}/api/vendors/login-otp/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, otp: loginOtp === "000000" ? "111111" : "000000" }),
    });
    assert.equal(loginOtpBadRes.status, 400, "Wrong login OTP rejected with 400");

    const loginOtpVerifyRes = await fetch(`${baseUrl}/api/vendors/login-otp/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, otp: loginOtp }),
    });
    const loginOtpVerifyJson = (await loginOtpVerifyRes.json()) as {
      success: boolean;
      data: { token: string; vendor: { id: string; email: string } };
    };
    assert.equal(loginOtpVerifyRes.status, 200, "Valid login OTP succeeds with 200");
    assert.ok(loginOtpVerifyJson.data.token, "Login OTP verify returns JWT token");
    assert.equal(loginOtpVerifyJson.data.vendor.id, vendorId);

    const replayOtpRes = await fetch(`${baseUrl}/api/vendors/login-otp/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, otp: loginOtp }),
    });
    assert.equal(replayOtpRes.status, 400, "Replaying used login OTP rejected with 400");

    await prisma.vendor.update({
      where: { id: vendorId },
      data: { isActive: false },
    });
    const inactiveLoginRes = await fetch(`${baseUrl}/api/vendors/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, password: "Password@123" }),
    });
    assert.equal(inactiveLoginRes.status, 403, "Deactivated vendor login rejected with 403");

    console.log("All Vendor PostgreSQL + Prisma + Cloudinary + OTP Auth tests passed (12/12 groups verified)!");
  } finally {
    setOtpEmailSenderForTests(null);
    for (const publicId of uploadedPublicIds) {
      await destroyCloudinaryAsset(publicId);
    }
    if (createdVendorIds.length > 0) {
      await prisma.vendor.deleteMany({
        where: { id: { in: createdVendorIds } },
      });
    }
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
    await disconnectDatabase();
  }
};

runVendorAuthTests().catch((error) => {
  console.error(
    "Vendor auth test suite failed:",
    error instanceof Error ? error.message : error
  );
  process.exitCode = 1;
});
