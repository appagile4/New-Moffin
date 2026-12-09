"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Globe2,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserCog,
} from "lucide-react";
import { FieldErrorText } from "@/components/ui/FieldErrorText";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import { apiRequest, formatDateTime } from "@/lib/apiClient";
import {
  hasErrors,
  validateEmail,
  validateRequiredPhone,
  validateRequiredText,
  validateWebsiteContactSettings,
  type FieldErrors,
  type WebsiteContactField,
} from "@/lib/formValidation";
import type { WebsiteOverviewResponse } from "@/types/website";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { logoutThunk } from "@/store/slices/authSlice";
import {
  runMonthlyResetThunk,
  seedCatalogDestinationsThunk,
} from "@/store/slices/tiersSlice";

export default function AdminSettingsPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { admin } = useAppSelector((state) => state.auth);
  const { resettingMonthly, seedingCatalog } = useAppSelector(
    (state) => state.tiers
  );

  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [supportEmail, setSupportEmail] = useState("");
  const [supportPhone, setSupportPhone] = useState("");
  const [officeLocation, setOfficeLocation] = useState("");
  const [loadingContact, setLoadingContact] = useState(true);
  const [savingContact, setSavingContact] = useState(false);
  const [contactErrors, setContactErrors] = useState<FieldErrors<WebsiteContactField>>({});

  const applyContactSettings = useCallback((settings?: WebsiteOverviewResponse["settings"]) => {
    if (!settings) return;
    setSupportEmail(settings.supportEmail || "");
    setSupportPhone(settings.supportPhone || "");
    setOfficeLocation(settings.officeLocation || "");
  }, []);

  const loadContactSettings = useCallback(() => {
    apiRequest<WebsiteOverviewResponse>("/admin/website/overview")
      .then((data) => {
        applyContactSettings(data.settings);
      })
      .catch(() => undefined)
      .finally(() => {
        setLoadingContact(false);
      });
  }, [applyContactSettings]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<WebsiteOverviewResponse>("/admin/website/overview", {
      signal: controller.signal,
    })
      .then((data) => {
        applyContactSettings(data.settings);
      })
      .catch(() => undefined)
      .finally(() => {
        setLoadingContact(false);
      });
    return () => {
      controller.abort();
    };
  }, [applyContactSettings]);

  useAdminRealtimeRefresh(["website:settings_updated"], () => {
    loadContactSettings();
  });

  const handleSaveFooterContact = async (e: FormEvent) => {
    e.preventDefault();
    const errors = validateWebsiteContactSettings({
      supportEmail,
      supportPhone,
      officeLocation,
    });
    if (hasErrors(errors)) {
      setContactErrors(errors);
      setToast({
        tone: "error",
        message: "Please fix the highlighted footer contact fields.",
      });
      return;
    }

    setContactErrors({});
    setSavingContact(true);
    try {
      const res = await apiRequest<{ settings: WebsiteOverviewResponse["settings"] }>(
        "/admin/website/settings",
        {
          method: "PUT",
          body: {
            supportEmail: supportEmail.trim().toLowerCase(),
            supportPhone: supportPhone.trim(),
            officeLocation: officeLocation.trim(),
          },
        }
      );
      if (res.settings) {
        setSupportEmail(res.settings.supportEmail || "");
        setSupportPhone(res.settings.supportPhone || "");
        setOfficeLocation(res.settings.officeLocation || "");
      }
      setToast({
        tone: "success",
        message: "Footer email, phone number & address updated live on website.",
      });
    } catch (err) {
      setToast({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Could not save footer contact details.",
      });
    } finally {
      setSavingContact(false);
    }
  };

  const handleRunReset = async () => {
    const res = await dispatch(runMonthlyResetThunk());
    if (runMonthlyResetThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: "Monthly tier finalization and cycle evaluation executed cleanly.",
      });
    } else {
      setToast({ tone: "error", message: "Monthly cycle trigger failed." });
    }
  };

  const handleSeedCatalog = async () => {
    const res = await dispatch(seedCatalogDestinationsThunk());
    if (seedCatalogDestinationsThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: `Global catalog refreshed (${res.payload.insertedCount} country banks & wallets active).`,
      });
    } else {
      setToast({ tone: "error", message: "Catalog seed failed." });
    }
  };

  const handleLogout = async () => {
    await dispatch(logoutThunk());
    router.replace("/admin");
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {toast && (
        <ToastBanner
          tone={toast.tone}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Authenticated Profile */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#132243]/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#132243] text-white">
              <UserCog className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#132243]">
                {admin?.name || "Super Administrator"}
              </h2>
              <p className="text-xs text-slate-600">{admin?.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={admin?.isActive ? "active" : "inactive"} />
            <span className="rounded-full bg-[#2477FB]/12 px-3 py-1 text-[11px] font-semibold uppercase text-[#2477FB]">
              {admin?.role}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="glass-subtle rounded-xl p-3.5">
            <span className="text-[11px] text-slate-500">Supabase User UUID</span>
            <p className="mt-1 font-mono text-[#132243]/90 break-all">
              {admin?.supabaseUserId || "Synced"}
            </p>
          </div>
          <div className="glass-subtle rounded-xl p-3.5">
            <span className="text-[11px] text-slate-500">Last Authenticated Login</span>
            <p className="mt-1 font-mono text-[#132243]/90">
              {formatDateTime(admin?.lastLoginAt)}
            </p>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Revoke Session & Sign Out
          </button>
        </div>
      </div>

      {/* Public Website Footer & Contact Details */}
      <form
        noValidate
        onSubmit={(e) => void handleSaveFooterContact(e)}
        className="glass-panel rounded-2xl p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#132243]/10 pb-4">
          <div>
            <h3 className="text-sm font-bold text-[#132243]">
              Website Footer Contact Details (Email, Phone &amp; Address)
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Changes sync live to the website footer (`mailto:` &amp; `tel:`) and
              the Contact page.
            </p>
          </div>
          <Link
            href="/admin/website"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#76AFF7]/50 bg-[#76AFF7]/12 px-3 py-1.5 text-xs font-semibold text-[#2477FB] hover:bg-[#76AFF7]/20"
          >
            Social &amp; App Build
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
          <div>
            <label className="mb-1.5 block font-semibold text-slate-700">
              Support Email Address *
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#2477FB]" />
              <input
                type="email"
                required
                disabled={loadingContact}
                maxLength={160}
                value={supportEmail}
                onChange={(e) => {
                  setSupportEmail(e.target.value);
                  setContactErrors((prev) => ({ ...prev, supportEmail: undefined }));
                }}
                onBlur={() =>
                  setContactErrors((prev) => ({
                    ...prev,
                    supportEmail: validateEmail(supportEmail),
                  }))
                }
                aria-invalid={Boolean(contactErrors.supportEmail)}
                placeholder="sales@mofinn.com"
                className={`w-full rounded-xl border bg-white py-2.5 pl-9 pr-3 text-[#132243] focus:outline-none disabled:opacity-60 ${
                  contactErrors.supportEmail
                    ? "border-rose-400 focus:border-rose-500"
                    : "border-[#132243]/15 focus:border-[#2477FB]"
                }`}
              />
            </div>
            <FieldErrorText message={contactErrors.supportEmail} />
          </div>

          <div>
            <label className="mb-1.5 block font-semibold text-slate-700">
              Support Phone Number *
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#2477FB]" />
              <input
                type="tel"
                required
                disabled={loadingContact}
                maxLength={32}
                value={supportPhone}
                onChange={(e) => {
                  setSupportPhone(e.target.value);
                  setContactErrors((prev) => ({ ...prev, supportPhone: undefined }));
                }}
                onBlur={() =>
                  setContactErrors((prev) => ({
                    ...prev,
                    supportPhone: validateRequiredPhone(supportPhone),
                  }))
                }
                aria-invalid={Boolean(contactErrors.supportPhone)}
                placeholder="+971 58 191 0073"
                className={`w-full rounded-xl border bg-white py-2.5 pl-9 pr-3 text-[#132243] focus:outline-none disabled:opacity-60 ${
                  contactErrors.supportPhone
                    ? "border-rose-400 focus:border-rose-500"
                    : "border-[#132243]/15 focus:border-[#2477FB]"
                }`}
              />
            </div>
            <FieldErrorText message={contactErrors.supportPhone} />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block font-semibold text-slate-700">
              Office Address *
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#2477FB]" />
              <input
                type="text"
                required
                disabled={loadingContact}
                maxLength={240}
                value={officeLocation}
                onChange={(e) => {
                  setOfficeLocation(e.target.value);
                  setContactErrors((prev) => ({
                    ...prev,
                    officeLocation: undefined,
                  }));
                }}
                onBlur={() =>
                  setContactErrors((prev) => ({
                    ...prev,
                    officeLocation: validateRequiredText(
                      officeLocation,
                      "Office address",
                      5,
                      240
                    ),
                  }))
                }
                aria-invalid={Boolean(contactErrors.officeLocation)}
                placeholder="Mofinn Global Payments HQ · Dubai - UAE"
                className={`w-full rounded-xl border bg-white py-2.5 pl-9 pr-3 text-[#132243] focus:outline-none disabled:opacity-60 ${
                  contactErrors.officeLocation
                    ? "border-rose-400 focus:border-rose-500"
                    : "border-[#132243]/15 focus:border-[#2477FB]"
                }`}
              />
            </div>
            <FieldErrorText message={contactErrors.officeLocation} />
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={savingContact || loadingContact}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2477FB] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#1B66E0] disabled:opacity-55 cursor-pointer"
          >
            {savingContact ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            {savingContact ? "Saving..." : "Save Footer Contact Info"}
          </button>
        </div>
      </form>

      {/* Platform Maintenance Actions */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#2477FB]" />
          <h3 className="text-sm font-bold text-[#132243]">
            SuperAdmin Maintenance Operations
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="glass-subtle rounded-xl p-4 flex flex-col justify-between gap-3">
            <div>
              <h4 className="font-bold text-[#132243]">
                Monthly Tier Cycle Evaluation
              </h4>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Closes completed monthly vendor tier trackers and recalculates
                next-cycle baselines without deleting historical audit logs.
              </p>
            </div>
            <button
              type="button"
              disabled={resettingMonthly}
              onClick={() => void handleRunReset()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2.5 font-semibold text-white hover:bg-[#1D3566] disabled:opacity-55 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${resettingMonthly ? "animate-spin" : ""}`}
              />
              {resettingMonthly ? "Running Engine..." : "Trigger Monthly Reset Engine"}
            </button>
          </div>

          <div className="glass-subtle rounded-xl p-4 flex flex-col justify-between gap-3">
            <div>
              <h4 className="font-bold text-[#132243]">
                236-Country Destinations Catalog
              </h4>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Synchronizes default global banks and mobile wallets across 236
                countries for vendor top-up allocation.
              </p>
            </div>
            <button
              type="button"
              disabled={seedingCatalog}
              onClick={() => void handleSeedCatalog()}
              className="glass-panel inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 font-semibold text-[#132243] hover:bg-white disabled:opacity-55 cursor-pointer"
            >
              {seedingCatalog ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2477FB]" />
              ) : (
                <Globe2 className="h-3.5 w-3.5 text-[#2477FB]" />
              )}
              {seedingCatalog ? "Refreshing Catalog..." : "Refresh Country Catalog"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
