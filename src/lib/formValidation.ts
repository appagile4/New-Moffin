export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PHONE_ALLOWED_PATTERN = /^[+]?[\d\s().-]{7,20}$/;

export const FORM_LIMITS = {
  nameMin: 2,
  nameMax: 80,
  emailMax: 160,
  companyMin: 2,
  companyMax: 100,
  countryMin: 2,
  countryMax: 80,
  roleMax: 100,
  supportNotesMin: 10,
  notesMax: 1500,
  quoteMin: 10,
  quoteMax: 800,
} as const;

export type FieldErrors<TField extends string> = Partial<Record<TField, string>>;

export function validateName(value: string, label = "Full name"): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return `${label} is required.`;
  if (trimmed.length < FORM_LIMITS.nameMin) {
    return `${label} must be at least ${FORM_LIMITS.nameMin} characters.`;
  }
  if (trimmed.length > FORM_LIMITS.nameMax) {
    return `${label} must not exceed ${FORM_LIMITS.nameMax} characters.`;
  }
  if (!/[a-zA-Z\u00C0-\u024F]/.test(trimmed)) {
    return `Please enter a valid ${label.toLowerCase()}.`;
  }
  return undefined;
}

export function validateEmail(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return "Email address is required.";
  if (trimmed.length > FORM_LIMITS.emailMax) {
    return `Email must not exceed ${FORM_LIMITS.emailMax} characters.`;
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return "Please enter a valid email address (e.g. name@company.com).";
  }
  return undefined;
}

export function validateOptionalPhone(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const digits = trimmed.replace(/\D/g, "");
  if (
    !PHONE_ALLOWED_PATTERN.test(trimmed) ||
    digits.length < 7 ||
    digits.length > 15
  ) {
    return "Please enter a valid phone number (7–15 digits).";
  }
  return undefined;
}

export function validateOptionalText(
  value: string,
  label: string,
  min: number,
  max: number
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length < min) {
    return `${label} must be at least ${min} characters.`;
  }
  if (trimmed.length > max) {
    return `${label} must not exceed ${max} characters.`;
  }
  return undefined;
}

export function validateRequiredText(
  value: string,
  label: string,
  min: number,
  max: number
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return `${label} is required.`;
  if (trimmed.length < min) {
    return `${label} must be at least ${min} characters.`;
  }
  if (trimmed.length > max) {
    return `${label} must not exceed ${max} characters.`;
  }
  return undefined;
}

export type SupportTicketField = "topic" | "fullName" | "email" | "company" | "notes";

export function validateSupportTicketForm(input: {
  topic: string;
  fullName: string;
  email: string;
  company: string;
  notes: string;
}): FieldErrors<SupportTicketField> {
  const errors: FieldErrors<SupportTicketField> = {};

  if (!input.topic.trim()) {
    errors.topic = "Please select a support topic.";
  }

  const nameErr = validateName(input.fullName, "Full name");
  if (nameErr) errors.fullName = nameErr;

  const emailErr = validateEmail(input.email);
  if (emailErr) errors.email = emailErr;

  const companyErr = validateOptionalText(
    input.company,
    "Merchant ID / Company",
    FORM_LIMITS.companyMin,
    FORM_LIMITS.companyMax
  );
  if (companyErr) errors.company = companyErr;

  const notesErr = validateRequiredText(
    input.notes,
    "Ticket description",
    FORM_LIMITS.supportNotesMin,
    FORM_LIMITS.notesMax
  );
  if (notesErr) errors.notes = notesErr;

  return errors;
}

export type ContactStep1Field = "fullName" | "email" | "phone" | "company" | "country";

export function validateContactStep1Form(input: {
  fullName: string;
  email: string;
  phone: string;
  company: string;
  country: string;
}): FieldErrors<ContactStep1Field> {
  const errors: FieldErrors<ContactStep1Field> = {};

  const nameErr = validateName(input.fullName, "Full name");
  if (nameErr) errors.fullName = nameErr;

  const emailErr = validateEmail(input.email);
  if (emailErr) errors.email = emailErr;

  const phoneErr = validateOptionalPhone(input.phone);
  if (phoneErr) errors.phone = phoneErr;

  const companyErr = validateOptionalText(
    input.company,
    "Company",
    FORM_LIMITS.companyMin,
    FORM_LIMITS.companyMax
  );
  if (companyErr) errors.company = companyErr;

  const countryErr = validateOptionalText(
    input.country,
    "Country",
    FORM_LIMITS.countryMin,
    FORM_LIMITS.countryMax
  );
  if (countryErr) errors.country = countryErr;

  return errors;
}

export type InquiryField = "fullName" | "email" | "phone" | "company" | "country" | "notes";

export function validatePublicInquiryForm(input: {
  fullName: string;
  email: string;
  phone?: string;
  company?: string;
  country?: string;
  notes?: string;
  requireNotes?: boolean;
  notesLabel?: string;
  notesMin?: number;
}): FieldErrors<InquiryField> {
  const errors: FieldErrors<InquiryField> = {};

  const nameErr = validateName(input.fullName, "Full name");
  if (nameErr) errors.fullName = nameErr;

  const emailErr = validateEmail(input.email);
  if (emailErr) errors.email = emailErr;

  if (input.phone !== undefined) {
    const phoneErr = validateOptionalPhone(input.phone);
    if (phoneErr) errors.phone = phoneErr;
  }

  if (input.company !== undefined) {
    const companyErr = validateOptionalText(
      input.company,
      "Company",
      FORM_LIMITS.companyMin,
      FORM_LIMITS.companyMax
    );
    if (companyErr) errors.company = companyErr;
  }

  if (input.country !== undefined) {
    const countryErr = validateOptionalText(
      input.country,
      "Location / Country",
      FORM_LIMITS.countryMin,
      FORM_LIMITS.countryMax
    );
    if (countryErr) errors.country = countryErr;
  }

  if (input.notes !== undefined) {
    const notesLabel = input.notesLabel ?? "Details";
    const min = input.notesMin ?? FORM_LIMITS.supportNotesMin;
    const notesErr = input.requireNotes
      ? validateRequiredText(input.notes, notesLabel, min, FORM_LIMITS.notesMax)
      : validateOptionalText(input.notes, notesLabel, 1, FORM_LIMITS.notesMax);
    if (notesErr) errors.notes = notesErr;
  }

  return errors;
}

export type ReviewField = "reviewerName" | "companyName" | "roleOrLocation" | "rating" | "quote";

export function validateReviewForm(input: {
  reviewerName: string;
  companyName?: string;
  roleOrLocation?: string;
  rating: number;
  quote: string;
}): FieldErrors<ReviewField> {
  const errors: FieldErrors<ReviewField> = {};

  const nameErr = validateName(input.reviewerName, "Your name");
  if (nameErr) errors.reviewerName = nameErr;

  if (input.companyName !== undefined) {
    const compErr = validateOptionalText(
      input.companyName,
      "Organization",
      FORM_LIMITS.companyMin,
      FORM_LIMITS.companyMax
    );
    if (compErr) errors.companyName = compErr;
  }

  if (input.roleOrLocation !== undefined) {
    const roleErr = validateOptionalText(
      input.roleOrLocation,
      "Role or region",
      2,
      FORM_LIMITS.roleMax
    );
    if (roleErr) errors.roleOrLocation = roleErr;
  }

  if (!Number.isFinite(input.rating) || input.rating < 1 || input.rating > 5) {
    errors.rating = "Rating must be between 1 and 5.";
  }

  const quoteErr = validateRequiredText(
    input.quote,
    "Review comment",
    FORM_LIMITS.quoteMin,
    FORM_LIMITS.quoteMax
  );
  if (quoteErr) errors.quote = quoteErr;

  return errors;
}

export function hasErrors<T extends string>(errors: FieldErrors<T>): boolean {
  return Object.values(errors).some(Boolean);
}

export type WebsiteContactField = "supportPhone" | "supportEmail" | "officeLocation";

export function validateRequiredPhone(value: string, label = "Support phone number"): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return `${label} is required.`;
  const digits = trimmed.replace(/\D/g, "");
  if (
    trimmed.length > 32 ||
    !PHONE_ALLOWED_PATTERN.test(trimmed) ||
    digits.length < 7 ||
    digits.length > 15
  ) {
    return "Please enter a valid phone number (7–15 digits).";
  }
  return undefined;
}

export function validateOptionalUrl(value: string, label: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("vbscript:")) {
    return `Invalid ${label} URL scheme.`;
  }
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(normalized);
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.hostname.includes(".")) {
      return `Please enter a valid URL for ${label}.`;
    }
    return undefined;
  } catch {
    return `Please enter a valid URL for ${label}.`;
  }
}

export function validateWebsiteContactSettings(input: {
  supportPhone: string;
  supportEmail: string;
  officeLocation: string;
}): FieldErrors<WebsiteContactField> {
  const errors: FieldErrors<WebsiteContactField> = {};

  const phoneErr = validateRequiredPhone(input.supportPhone, "Support phone number");
  if (phoneErr) errors.supportPhone = phoneErr;

  const emailErr = validateEmail(input.supportEmail);
  if (emailErr) errors.supportEmail = emailErr;

  const addrErr = validateRequiredText(input.officeLocation, "Office address", 5, 240);
  if (addrErr) errors.officeLocation = addrErr;

  return errors;
}
