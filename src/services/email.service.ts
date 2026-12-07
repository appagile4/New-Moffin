import nodemailer from "nodemailer";
import { env } from "../config/env.js";

export type OtpEmailPurpose = "verification" | "login";

export interface SendVendorOtpEmailParams {
  toEmail: string;
  firstName: string;
  otp: string;
  expiresInMinutes: number;
  purpose?: OtpEmailPurpose;
}

type OtpEmailSender = (params: SendVendorOtpEmailParams) => Promise<void>;

let testOtpEmailSender: OtpEmailSender | null = null;

const smtpTransporter = nodemailer.createTransport({
  host: env.smtpHost,
  port: env.smtpPort,
  secure: env.smtpSecure,
  auth: {
    user: env.smtpUser,
    pass: env.smtpPass,
  },
});

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const buildOtpEmailHtml = ({
  firstName,
  otp,
  expiresInMinutes,
  purpose = "verification",
}: Omit<SendVendorOtpEmailParams, "toEmail">): string => {
  const safeName = escapeHtml(firstName || "there");
  const safeOtp = escapeHtml(otp);
  const isLogin = purpose === "login";
  const headerSubtitle = isLogin ? "Vendor Login Code" : "Email Verification Code";
  const actionLine = isLogin
    ? "Use the 6-digit One-Time Password (OTP) below to sign in to your Moffin vendor account:"
    : "Use the 6-digit One-Time Password (OTP) below to verify your email address and activate your Moffin account:";
  const ignoreLine = isLogin
    ? "If you did not try to sign in to Moffin, please ignore this email or change your password."
    : "If you did not create a Moffin account, you can safely ignore this email.";

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f8fafc; padding: 32px 16px; color: #0f172a;">
      <div style="max-width: 480px; margin: 0 auto; background-color: #ffffff; border-radius: 14px; border: 1px solid #e2e8f0; overflow: hidden;">
        <div style="background-color: #2621F3; padding: 24px 28px; color: #ffffff;">
          <h1 style="margin: 0; font-size: 22px; font-weight: 700; letter-spacing: 0.4px;">Moffin</h1>
          <p style="margin: 6px 0 0; font-size: 13px; color: #e0e7ff;">${headerSubtitle}</p>
        </div>
        <div style="padding: 28px;">
          <p style="margin: 0 0 14px; font-size: 15px; line-height: 1.5;">Hi <strong>${safeName}</strong>,</p>
          <p style="margin: 0 0 22px; font-size: 14px; line-height: 1.6; color: #475569;">
            ${actionLine}
          </p>
          <div style="background-color: #eef2ff; border: 1px dashed #6366f1; border-radius: 10px; padding: 18px; text-align: center; margin-bottom: 22px;">
            <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #1e1b4b;">${safeOtp}</span>
          </div>
          <p style="margin: 0 0 10px; font-size: 13px; color: #64748b;">
            This OTP is valid for <strong>${expiresInMinutes} minutes</strong>. Please do not share this code with anyone.
          </p>
          <p style="margin: 0; font-size: 12px; color: #94a3b8;">
            ${ignoreLine}
          </p>
        </div>
      </div>
    </div>
  `;
};

export const verifyEmailTransport = async (): Promise<void> => {
  await smtpTransporter.verify();
};

export const setOtpEmailSenderForTests = (sender: OtpEmailSender | null): void => {
  testOtpEmailSender = sender;
};

export const sendVendorOtpEmail = async (
  params: SendVendorOtpEmailParams
): Promise<void> => {
  if (testOtpEmailSender) {
    await testOtpEmailSender(params);
    return;
  }

  const isLogin = params.purpose === "login";
  const subject = isLogin
    ? `${params.otp} is your Moffin login code`
    : `${params.otp} is your Moffin verification code`;
  const text = isLogin
    ? `Hi ${params.firstName || "there"},\n\nYour Moffin login OTP is: ${params.otp}\nThis code expires in ${params.expiresInMinutes} minutes.\n\nIf you did not request this, please ignore this email.`
    : `Hi ${params.firstName || "there"},\n\nYour Moffin email verification OTP is: ${params.otp}\nThis code expires in ${params.expiresInMinutes} minutes.\n\nIf you did not request this, please ignore this email.`;
  const html = buildOtpEmailHtml(params);

  await smtpTransporter.sendMail({
    from: env.smtpFrom,
    to: params.toEmail,
    subject,
    text,
    html,
  });
};

export const sendSupportMfaOtpEmail = async (params: {
  toEmail: string;
  staffName: string;
  otp: string;
  expiresInMinutes: number;
}): Promise<void> => {
  if (testOtpEmailSender) {
    await testOtpEmailSender({
      toEmail: params.toEmail,
      firstName: params.staffName,
      otp: params.otp,
      expiresInMinutes: params.expiresInMinutes,
      purpose: "login",
    });
    return;
  }

  const subject = `${params.otp} is your Moffin Support Desk verification code`;
  const text = `Hi ${params.staffName || "Support Specialist"},\n\nYour Moffin Support Portal MFA OTP is: ${params.otp}\nThis code expires in ${params.expiresInMinutes} minutes.\n\nIf you did not try to sign in, alert your SuperAdmin immediately.`;
  const html = buildOtpEmailHtml({
    firstName: params.staffName,
    otp: params.otp,
    expiresInMinutes: params.expiresInMinutes,
    purpose: "login",
  });

  await smtpTransporter.sendMail({
    from: env.smtpFrom,
    to: params.toEmail,
    subject,
    text,
    html,
  });
};
