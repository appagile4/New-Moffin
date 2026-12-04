import dotenv from "dotenv";

dotenv.config();

const requireEnv = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const rawPort = Number(process.env.PORT );
if (!Number.isInteger(rawPort) || rawPort <= 0 || rawPort > 65535) {
  throw new Error(`Invalid PORT environment variable: ${process.env.PORT}`);
}

const rawSmtpPort = Number(process.env.SMTP_PORT ?? 465);
if (!Number.isInteger(rawSmtpPort) || rawSmtpPort <= 0 || rawSmtpPort > 65535) {
  throw new Error(`Invalid SMTP_PORT environment variable: ${process.env.SMTP_PORT}`);
}

const smtpUser = requireEnv("SMTP_USER");
const smtpPass = requireEnv("SMTP_PASS").replace(/\s+/g, "");

export const env = {
  port: rawPort,
  nodeEnv: process.env.NODE_ENV?.trim() || "development",
  databaseUrl: requireEnv("DATABASE_URL"),
  directUrl: process.env.DIRECT_URL?.trim() || "",
  supabaseUrl: new URL(requireEnv("SUPABASE_URL")).origin,
  supabaseAnonKey: requireEnv("SUPABASE_ANON_KEY"),
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "",
  cloudinaryCloudName: requireEnv("CLOUDINARY_CLOUD_NAME"),
  cloudinaryApiKey: requireEnv("CLOUDINARY_API_KEY"),
  cloudinaryApiSecret: requireEnv("CLOUDINARY_API_SECRET"),
  jwtSecret:
    process.env.JWT_SECRET?.trim() || "moffin_main_backend_dev_secret_change_me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN?.trim() || "7d",
  smtpHost: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
  smtpPort: rawSmtpPort,
  smtpSecure: process.env.SMTP_SECURE?.trim() !== "false",
  smtpUser,
  smtpPass,
  smtpFrom: process.env.SMTP_FROM?.trim() || `Moffin <${smtpUser}>`,
  otpExpiresMinutes: Number(process.env.OTP_EXPIRES_MINUTES ?? 10) || 10,
  otpResendCooldownSeconds:
    Number(process.env.OTP_RESEND_COOLDOWN_SECONDS ?? 45) || 45,
  otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS ?? 5) || 5,
  expoAccessToken: process.env.EXPO_ACCESS_TOKEN?.trim() || "",
} as const;
