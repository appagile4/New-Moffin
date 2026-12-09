"use client";

import Link from "next/link";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  MapPin,
  MessageSquareQuote,
  PenSquare,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Smartphone,
  Star,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { FieldErrorText } from "@/components/ui/FieldErrorText";
import { KpiGridSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import {
  apiRequest,
  ensureAdminAccessToken,
  formatDateTime,
} from "@/lib/apiClient";
import {
  hasErrors,
  validateEmail,
  validateOptionalUrl,
  validateRequiredPhone,
  validateRequiredText,
  validateWebsiteContactSettings,
  type FieldErrors,
  type WebsiteContactField,
} from "@/lib/formValidation";
import { downloadInquiriesPdf } from "@/lib/inquiryPdf";
import { getPublicAppDownloadUrl } from "@/lib/publicWebsiteApi";
import { DEFAULT_STALE_TIME_MS, isCacheFresh } from "@/lib/queryCache";
import type {
  BloggerAccountRecord,
  InquiryStatus,
  ReviewStatus,
  WebsiteInquiryRecord,
  WebsiteOverviewResponse,
  WebsiteReviewRecord,
} from "@/types/website";

type WebsiteTab = "inquiries" | "social" | "bloggers" | "reviews";

const MAX_APP_BUILD_BYTES = 250 * 1024 * 1024;
const APP_BUILD_CHUNK_BYTES = 4 * 1024 * 1024;

let cachedWebsiteOverview: WebsiteOverviewResponse | null = null;
let cachedWebsiteOverviewAt: number | null = null;

const INQUIRY_STATUS_OPTIONS: InquiryStatus[] = [
  "new",
  "contacted",
  "qualified",
  "closed",
];

export default function HandleWebsitePage() {
  const [tab, setTab] = useState<WebsiteTab>("inquiries");
  const [overview, setOverview] = useState<WebsiteOverviewResponse | null>(
    () => cachedWebsiteOverview
  );
  const [loading, setLoading] = useState(() => !cachedWebsiteOverview);
  const [refreshingOverview, setRefreshingOverview] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [deletingAppBuild, setDeletingAppBuild] = useState(false);
  const [creatingBlogger, setCreatingBlogger] = useState(false);
  const [savingInquiryModal, setSavingInquiryModal] = useState(false);
  const [savingResetPassword, setSavingResetPassword] = useState(false);
  const [pendingInquiryId, setPendingInquiryId] = useState<string | null>(null);
  const [pendingBloggerId, setPendingBloggerId] = useState<string | null>(null);
  const [pendingReviewId, setPendingReviewId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  // Filters
  const [inquirySearch, setInquirySearch] = useState("");
  const deferredInquirySearch = useDeferredValue(inquirySearch);
  const [inquiryStatusFilter, setInquiryStatusFilter] = useState<string>("all");
  const [inquirySourceFilter, setInquirySourceFilter] = useState<string>("all");

  // Inquiry Note Modal
  const [editingInquiry, setEditingInquiry] =
    useState<WebsiteInquiryRecord | null>(null);
  const [inquiryAdminNotes, setInquiryAdminNotes] = useState("");
  const [inquiryNextStatus, setInquiryNextStatus] =
    useState<InquiryStatus>("new");

  // Social Media & Contact Form (seeded immediately from cached settings when revisiting)
  const [instagramUrl, setInstagramUrl] = useState(
    () => cachedWebsiteOverview?.settings?.instagramUrl || ""
  );
  const [threadsUrl, setThreadsUrl] = useState(
    () => cachedWebsiteOverview?.settings?.threadsUrl || ""
  );
  const [linkedinUrl, setLinkedinUrl] = useState(
    () => cachedWebsiteOverview?.settings?.linkedinUrl || ""
  );
  const [facebookUrl, setFacebookUrl] = useState(
    () => cachedWebsiteOverview?.settings?.facebookUrl || ""
  );
  const [twitterUrl, setTwitterUrl] = useState(
    () => cachedWebsiteOverview?.settings?.twitterUrl || ""
  );
  const [supportPhone, setSupportPhone] = useState(
    () => cachedWebsiteOverview?.settings?.supportPhone || ""
  );
  const [supportEmail, setSupportEmail] = useState(
    () => cachedWebsiteOverview?.settings?.supportEmail || ""
  );
  const [officeLocation, setOfficeLocation] = useState(
    () => cachedWebsiteOverview?.settings?.officeLocation || ""
  );
  type SettingsField =
    | WebsiteContactField
    | "instagramUrl"
    | "threadsUrl"
    | "linkedinUrl"
    | "facebookUrl"
    | "twitterUrl";
  const [settingsFieldErrors, setSettingsFieldErrors] = useState<
    FieldErrors<SettingsField>
  >({});

  const clearSettingsFieldError = (field: SettingsField) => {
    setSettingsFieldErrors((prev) =>
      prev[field] ? { ...prev, [field]: undefined } : prev
    );
  };

  // Mobile App Build Upload (Footer Download)
  const [appBuildFile, setAppBuildFile] = useState<File | null>(null);
  const [appBuildVersion, setAppBuildVersion] = useState("");
  const [appBuildNotes, setAppBuildNotes] = useState("");
  const [uploadingAppBuild, setUploadingAppBuild] = useState(false);
  const [appBuildUploadProgress, setAppBuildUploadProgress] = useState<{
    percent: number;
    uploadedChunks: number;
    totalChunks: number;
  } | null>(null);
  const [appBuildInputKey, setAppBuildInputKey] = useState(0);

  // Create Blogger Form
  const [bloggerName, setBloggerName] = useState("");
  const [bloggerEmail, setBloggerEmail] = useState("");
  const [bloggerPassword, setBloggerPassword] = useState("");
  const [bloggerBio, setBloggerBio] = useState("");

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<BloggerAccountRecord | null>(
    null
  );
  const [resetPasswordValue, setResetPasswordValue] = useState("");

  const syncSettingsToForm = useCallback(
    (data: WebsiteOverviewResponse) => {
      if (!data.settings) return;
      setInstagramUrl(data.settings.instagramUrl || "");
      setThreadsUrl(data.settings.threadsUrl || "");
      setLinkedinUrl(data.settings.linkedinUrl || "");
      setFacebookUrl(data.settings.facebookUrl || "");
      setTwitterUrl(data.settings.twitterUrl || "");
      setSupportPhone(data.settings.supportPhone || "");
      setSupportEmail(data.settings.supportEmail || "");
      setOfficeLocation(data.settings.officeLocation || "");
    },
    []
  );

  const applyOverviewUpdate = useCallback(
    (updater: (prev: WebsiteOverviewResponse) => WebsiteOverviewResponse) => {
      setOverview((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        cachedWebsiteOverview = next;
        cachedWebsiteOverviewAt = Date.now();
        return next;
      });
    },
    []
  );

  const loadOverview = useCallback(
    async (
      options: {
        silent?: boolean;
        force?: boolean;
        syncSettings?: boolean;
        signal?: AbortSignal;
      } = {}
    ) => {
      const silent = Boolean(options.silent);
      if (
        !options.force &&
        !silent &&
        cachedWebsiteOverview &&
        isCacheFresh(cachedWebsiteOverviewAt, DEFAULT_STALE_TIME_MS)
      ) {
        return;
      }

      if (!silent) {
        if (cachedWebsiteOverview) {
          setRefreshingOverview(true);
        } else {
          setLoading(true);
        }
      }

      try {
        const data = await apiRequest<WebsiteOverviewResponse>(
          "/admin/website/overview",
          { signal: options.signal }
        );
        cachedWebsiteOverview = data;
        cachedWebsiteOverviewAt = Date.now();
        setOverview(data);
        if (!silent || options.syncSettings) {
          syncSettingsToForm(data);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (!silent) {
          setToast({
            tone: "error",
            message:
              err instanceof Error
                ? err.message
                : "Could not load Handle Website overview.",
          });
        }
      } finally {
        if (!silent) {
          setLoading(false);
          setRefreshingOverview(false);
        }
      }
    },
    [syncSettingsToForm]
  );

  useEffect(() => {
    if (
      cachedWebsiteOverview &&
      isCacheFresh(cachedWebsiteOverviewAt, DEFAULT_STALE_TIME_MS)
    ) {
      return;
    }
    const controller = new AbortController();
    apiRequest<WebsiteOverviewResponse>("/admin/website/overview", {
      signal: controller.signal,
    })
      .then((data) => {
        cachedWebsiteOverview = data;
        cachedWebsiteOverviewAt = Date.now();
        setOverview(data);
        syncSettingsToForm(data);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setToast({
          tone: "error",
          message:
            err instanceof Error
              ? err.message
              : "Could not load Handle Website overview.",
        });
      })
      .finally(() => {
        setLoading(false);
        setRefreshingOverview(false);
      });
    return () => {
      controller.abort();
    };
  }, [syncSettingsToForm]);

  useAdminRealtimeRefresh(
    [
      "website:inquiry_updated",
      "website:blog_updated",
      "website:review_updated",
      "website:blogger_updated",
    ],
    () => {
      void loadOverview({ silent: true, force: true });
    }
  );

  useAdminRealtimeRefresh(["website:settings_updated"], () => {
    void loadOverview({ silent: true, force: true, syncSettings: true });
  });

  const filteredInquiries = useMemo(() => {
    const rows = overview?.inquiries ?? [];
    const q = deferredInquirySearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (
        inquiryStatusFilter !== "all" &&
        row.status !== inquiryStatusFilter
      ) {
        return false;
      }
      if (
        inquirySourceFilter !== "all" &&
        row.sourcePage !== inquirySourceFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        row.fullName.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q) ||
        row.company.toLowerCase().includes(q) ||
        row.industry.toLowerCase().includes(q) ||
        row.country.toLowerCase().includes(q) ||
        row.selectedProducts.join(" ").toLowerCase().includes(q)
      );
    });
  }, [overview?.inquiries, deferredInquirySearch, inquiryStatusFilter, inquirySourceFilter]);

  const handleExportInquiryPdf = () => {
    const parts: string[] = [];
    if (inquiryStatusFilter !== "all")
      parts.push(`Status=${inquiryStatusFilter}`);
    if (inquirySourceFilter !== "all")
      parts.push(`Source=${inquirySourceFilter}`);
    if (inquirySearch.trim()) parts.push(`Search="${inquirySearch.trim()}"`);
    const summaryLabel = parts.length > 0 ? parts.join(", ") : "All Inquiries";

    downloadInquiriesPdf(filteredInquiries, summaryLabel);
    setToast({
      tone: "success",
      message: `Generated PDF report with ${filteredInquiries.length} inquiry record(s).`,
    });
  };

  const handleQuickStatusChange = async (
    inquiryId: string,
    status: InquiryStatus
  ) => {
    setPendingInquiryId(inquiryId);
    try {
      const res = await apiRequest<{ inquiry?: WebsiteInquiryRecord }>(
        `/admin/website/inquiries/${inquiryId}`,
        {
          method: "PATCH",
          body: { status },
        }
      );
      applyOverviewUpdate((prev) => {
        const nextInquiries = prev.inquiries.map((row) =>
          row.id === inquiryId ? res.inquiry || { ...row, status } : row
        );
        return {
          ...prev,
          inquiries: nextInquiries,
          summary: {
            ...prev.summary,
            newInquiries: nextInquiries.filter((i) => i.status === "new").length,
          },
        };
      });
      setToast({
        tone: "success",
        message: `Inquiry status updated to "${status}".`,
      });
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Failed to update inquiry.",
      });
    } finally {
      setPendingInquiryId(null);
    }
  };

  const handleSaveInquiryModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingInquiry) return;
    const targetId = editingInquiry.id;
    setSavingInquiryModal(true);
    try {
      const res = await apiRequest<{ inquiry?: WebsiteInquiryRecord }>(
        `/admin/website/inquiries/${targetId}`,
        {
          method: "PATCH",
          body: {
            status: inquiryNextStatus,
            adminNotes: inquiryAdminNotes,
          },
        }
      );
      setEditingInquiry(null);
      applyOverviewUpdate((prev) => {
        const nextInquiries = prev.inquiries.map((row) =>
          row.id === targetId
            ? res.inquiry || {
                ...row,
                status: inquiryNextStatus,
                adminNotes: inquiryAdminNotes,
              }
            : row
        );
        return {
          ...prev,
          inquiries: nextInquiries,
          summary: {
            ...prev.summary,
            newInquiries: nextInquiries.filter((i) => i.status === "new").length,
          },
        };
      });
      setToast({ tone: "success", message: "Inquiry record saved." });
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not save inquiry.",
      });
    } finally {
      setSavingInquiryModal(false);
    }
  };

  const handleDeleteInquiry = async (inquiryId: string) => {
    setPendingInquiryId(inquiryId);
    try {
      await apiRequest(`/admin/website/inquiries/${inquiryId}`, {
        method: "DELETE",
      });
      applyOverviewUpdate((prev) => {
        const nextInquiries = prev.inquiries.filter((row) => row.id !== inquiryId);
        return {
          ...prev,
          inquiries: nextInquiries,
          summary: {
            ...prev.summary,
            totalInquiries: nextInquiries.length,
            newInquiries: nextInquiries.filter((i) => i.status === "new").length,
          },
        };
      });
      setToast({ tone: "success", message: "Inquiry deleted." });
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not delete inquiry.",
      });
    } finally {
      setPendingInquiryId(null);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    const contactErrors = validateWebsiteContactSettings({
      supportPhone,
      supportEmail,
      officeLocation,
    });
    const urlErrors: FieldErrors<SettingsField> = {
      instagramUrl: validateOptionalUrl(instagramUrl, "Instagram"),
      threadsUrl: validateOptionalUrl(threadsUrl, "Threads"),
      linkedinUrl: validateOptionalUrl(linkedinUrl, "LinkedIn"),
      facebookUrl: validateOptionalUrl(facebookUrl, "Facebook"),
      twitterUrl: validateOptionalUrl(twitterUrl, "X (Twitter)"),
    };
    const combinedErrors: FieldErrors<SettingsField> = {
      ...contactErrors,
      ...urlErrors,
    };
    if (hasErrors(combinedErrors)) {
      setSettingsFieldErrors(combinedErrors);
      setToast({
        tone: "error",
        message: "Please fix the highlighted footer/social settings fields.",
      });
      return;
    }

    setSettingsFieldErrors({});
    setSavingSettings(true);
    try {
      const res = await apiRequest<{ settings: WebsiteOverviewResponse["settings"] }>(
        "/admin/website/settings",
        {
          method: "PUT",
          body: {
            instagramUrl: instagramUrl.trim(),
            threadsUrl: threadsUrl.trim(),
            linkedinUrl: linkedinUrl.trim(),
            facebookUrl: facebookUrl.trim(),
            twitterUrl: twitterUrl.trim(),
            supportPhone: supportPhone.trim(),
            supportEmail: supportEmail.trim().toLowerCase(),
            officeLocation: officeLocation.trim(),
          },
        }
      );
      applyOverviewUpdate((prev) => ({ ...prev, settings: res.settings }));
      if (res.settings) {
        setSupportPhone(res.settings.supportPhone || "");
        setSupportEmail(res.settings.supportEmail || "");
        setOfficeLocation(res.settings.officeLocation || "");
      }
      setToast({
        tone: "success",
        message:
          "Social links and footer email, phone & address synced live to Website.",
      });
    } catch (err) {
      setToast({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Could not save website settings.",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUploadAppBuild = async (e: FormEvent) => {
    e.preventDefault();
    if (!appBuildFile) {
      setToast({
        tone: "error",
        message: "Please choose an app build file (.apk, .aab, .ipa, or .zip).",
      });
      return;
    }

    if (appBuildFile.size <= 0) {
      setToast({
        tone: "error",
        message: "Selected app build file is empty.",
      });
      return;
    }

    if (appBuildFile.size > MAX_APP_BUILD_BYTES) {
      setToast({
        tone: "error",
        message: "App build file exceeds the 250 MB maximum upload limit.",
      });
      return;
    }

    setUploadingAppBuild(true);
    let activeUploadId: string | null = null;
    try {
      await ensureAdminAccessToken();

      const requestedChunkSize = APP_BUILD_CHUNK_BYTES;
      const requestedTotalChunks = Math.max(
        1,
        Math.ceil(appBuildFile.size / requestedChunkSize)
      );

      setAppBuildUploadProgress({
        percent: 0,
        uploadedChunks: 0,
        totalChunks: requestedTotalChunks,
      });

      const initRes = await apiRequest<{
        uploadId: string;
        chunkSize: number;
        totalChunks: number;
      }>("/admin/website/app-build/init", {
        method: "POST",
        body: {
          fileName: appBuildFile.name,
          fileSize: appBuildFile.size,
          chunkSize: requestedChunkSize,
          totalChunks: requestedTotalChunks,
          version: appBuildVersion.trim() || undefined,
          notes: appBuildNotes.trim() || undefined,
        },
      });

      activeUploadId = initRes.uploadId;
      const chunkSize = initRes.chunkSize || requestedChunkSize;
      const totalChunks = initRes.totalChunks || requestedTotalChunks;

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, appBuildFile.size);
        const chunkFormData = new FormData();
        chunkFormData.append("chunkIndex", String(chunkIndex));
        chunkFormData.append(
          "chunk",
          appBuildFile.slice(start, end),
          `chunk-${chunkIndex}.part`
        );

        await apiRequest(
          `/admin/website/app-build/chunk/${encodeURIComponent(activeUploadId)}`,
          {
            method: "POST",
            body: chunkFormData,
            isFormData: true,
          }
        );

        const uploadedChunks = chunkIndex + 1;
        setAppBuildUploadProgress({
          percent: Math.min(95, Math.round((uploadedChunks / totalChunks) * 95)),
          uploadedChunks,
          totalChunks,
        });
      }

      const res = await apiRequest<{
        settings: WebsiteOverviewResponse["settings"];
        replacedPreviousBuild?: boolean;
      }>(`/admin/website/app-build/complete/${encodeURIComponent(activeUploadId)}`, {
        method: "POST",
        body: {
          version: appBuildVersion.trim(),
          notes: appBuildNotes.trim(),
        },
      });

      activeUploadId = null;
      setAppBuildUploadProgress({
        percent: 100,
        uploadedChunks: totalChunks,
        totalChunks,
      });

      setOverview((prev) =>
        prev ? { ...prev, settings: res.settings } : prev
      );
      setAppBuildFile(null);
      setAppBuildVersion("");
      setAppBuildNotes("");
      setAppBuildInputKey((k) => k + 1);
      setToast({
        tone: "success",
        message: res.replacedPreviousBuild
          ? "New app build uploaded, footer updated live, and previous build deleted from server."
          : "App build uploaded and live in website footer.",
      });
    } catch (err) {
      if (activeUploadId) {
        await apiRequest(
          `/admin/website/app-build/chunk/${encodeURIComponent(activeUploadId)}`,
          { method: "DELETE" }
        ).catch(() => undefined);
      }
      setToast({
        tone: "error",
        message:
          err instanceof Error ? err.message : "Could not upload app build.",
      });
    } finally {
      setUploadingAppBuild(false);
      setAppBuildUploadProgress(null);
    }
  };

  const handleDeleteAppBuild = async () => {
    setDeletingAppBuild(true);
    try {
      const res = await apiRequest<{
        settings: WebsiteOverviewResponse["settings"];
      }>("/admin/website/app-build", {
        method: "DELETE",
      });
      applyOverviewUpdate((prev) => ({ ...prev, settings: res.settings }));
      setToast({
        tone: "success",
        message: "App build deleted from server and removed from footer download.",
      });
    } catch (err) {
      setToast({
        tone: "error",
        message:
          err instanceof Error ? err.message : "Could not delete app build.",
      });
    } finally {
      setDeletingAppBuild(false);
    }
  };

  const handleCreateBlogger = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingBlogger(true);
    try {
      const res = await apiRequest<{ blogger?: BloggerAccountRecord }>(
        "/admin/website/bloggers",
        {
          method: "POST",
          body: {
            name: bloggerName.trim(),
            email: bloggerEmail.trim(),
            password: bloggerPassword,
            bio: bloggerBio.trim(),
          },
        }
      );
      setBloggerName("");
      setBloggerEmail("");
      setBloggerPassword("");
      setBloggerBio("");
      if (res.blogger) {
        const createdBlogger = res.blogger;
        applyOverviewUpdate((prev) => {
          const nextBloggers = [createdBlogger, ...prev.bloggers];
          return {
            ...prev,
            bloggers: nextBloggers,
            summary: {
              ...prev.summary,
              totalBloggers: nextBloggers.length,
              activeBloggers: nextBloggers.filter((b) => b.isActive).length,
            },
          };
        });
      } else {
        void loadOverview({ silent: true, force: true });
      }
      setToast({
        tone: "success",
        message: "Blogger account created! They can now sign in at /blogger-login.",
      });
    } catch (err) {
      setToast({
        tone: "error",
        message:
          err instanceof Error ? err.message : "Could not create blogger.",
      });
    } finally {
      setCreatingBlogger(false);
    }
  };

  const handleToggleBlogger = async (blogger: BloggerAccountRecord) => {
    setPendingBloggerId(blogger.id);
    try {
      const res = await apiRequest<{ blogger?: BloggerAccountRecord }>(
        `/admin/website/bloggers/${blogger.id}/status`,
        {
          method: "PATCH",
          body: { isActive: !blogger.isActive },
        }
      );
      applyOverviewUpdate((prev) => {
        const nextBloggers = prev.bloggers.map((row) =>
          row.id === blogger.id
            ? res.blogger || { ...row, isActive: !blogger.isActive }
            : row
        );
        return {
          ...prev,
          bloggers: nextBloggers,
          summary: {
            ...prev.summary,
            activeBloggers: nextBloggers.filter((b) => b.isActive).length,
          },
        };
      });
      setToast({
        tone: "success",
        message: `Blogger account ${!blogger.isActive ? "activated" : "suspended"}.`,
      });
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Action failed.",
      });
    } finally {
      setPendingBloggerId(null);
    }
  };

  const handleResetBloggerPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setSavingResetPassword(true);
    try {
      await apiRequest(`/admin/website/bloggers/${resetTarget.id}/password`, {
        method: "PATCH",
        body: { password: resetPasswordValue },
      });
      setResetTarget(null);
      setResetPasswordValue("");
      setToast({ tone: "success", message: "Blogger password reset successfully." });
    } catch (err) {
      setToast({
        tone: "error",
        message:
          err instanceof Error ? err.message : "Could not reset password.",
      });
    } finally {
      setSavingResetPassword(false);
    }
  };

  const handleModerateReview = async (
    review: WebsiteReviewRecord,
    status: ReviewStatus
  ) => {
    setPendingReviewId(review.id);
    try {
      const res = await apiRequest<{ review?: WebsiteReviewRecord }>(
        `/admin/website/reviews/${review.id}`,
        {
          method: "PATCH",
          body: { status },
        }
      );
      applyOverviewUpdate((prev) => {
        const nextReviews = prev.reviews.map((row) =>
          row.id === review.id ? res.review || { ...row, status } : row
        );
        return {
          ...prev,
          reviews: nextReviews,
          summary: {
            ...prev.summary,
            pendingReviews: nextReviews.filter((r) => r.status === "pending").length,
          },
        };
      });
      setToast({
        tone: "success",
        message: `Review marked as "${status}".`,
      });
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Failed to update review.",
      });
    } finally {
      setPendingReviewId(null);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    setPendingReviewId(reviewId);
    try {
      await apiRequest(`/admin/website/reviews/${reviewId}`, {
        method: "DELETE",
      });
      applyOverviewUpdate((prev) => {
        const nextReviews = prev.reviews.filter((row) => row.id !== reviewId);
        return {
          ...prev,
          reviews: nextReviews,
          summary: {
            ...prev.summary,
            pendingReviews: nextReviews.filter((r) => r.status === "pending").length,
          },
        };
      });
      setToast({ tone: "success", message: "Review deleted." });
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Failed to delete review.",
      });
    } finally {
      setPendingReviewId(null);
    }
  };

  const copyBloggerLoginUrl = () => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/blogger-login`;
    void navigator.clipboard.writeText(url);
    setToast({ tone: "success", message: `Copied ${url}` });
  };

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <KpiGridSkeleton />
        <TableSkeleton rows={6} />
      </div>
    );
  }

  const summary = overview?.summary;

  return (
    <div className="space-y-5">
      {toast && (
        <ToastBanner
          tone={toast.tone}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total Inquiries
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#132243]">
            {summary?.totalInquiries ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-[#2477FB] font-medium">
            {summary?.newInquiries ?? 0} unread new
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Blogger Accounts
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#132243]">
            {summary?.totalBloggers ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-emerald-700 font-medium">
            {summary?.activeBloggers ?? 0} active writers
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Blog Articles
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#132243]">
            {summary?.totalBlogs ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-[#0E7490] font-medium">
            {summary?.publishedBlogs ?? 0} live on website
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Pending Reviews
          </p>
          <p className="mt-1.5 text-2xl font-bold text-[#132243]">
            {summary?.pendingReviews ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-amber-700 font-medium">
            {(overview?.reviews ?? []).length} total submitted
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 col-span-2 lg:col-span-1 flex flex-col justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Blogger Panel
          </p>
          <div className="mt-2 flex items-center gap-2">
            <Link
              href="/blogger-login"
              target="_blank"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2477FB] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1B66E0]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              /blogger-login
            </Link>
            <button
              type="button"
              onClick={copyBloggerLoginUrl}
              title="Copy Blogger Portal URL"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#132243]/15 bg-white/80 text-slate-700 hover:bg-white cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Sub-tabs */}
      <div className="glass-panel rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {
                id: "inquiries",
                label: "Inquiries & PDF Export",
                icon: Mail,
              },
              {
                id: "social",
                label: "Social, Footer & App Build",
                icon: Share2,
              },
              {
                id: "bloggers",
                label: "Blogger Accounts",
                icon: PenSquare,
              },
              {
                id: "reviews",
                label: "Reviews & Blog Oversight",
                icon: MessageSquareQuote,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`smooth-transition inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
                  active
                    ? "bg-[#132243] text-white shadow-sm"
                    : "text-slate-600 hover:bg-white/75 hover:text-[#132243]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview({ force: true })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#132243]/10 bg-white/75 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-white cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshingOverview ? "animate-spin text-[#2477FB]" : "text-slate-600"}`}
            />
            {refreshingOverview ? "Refreshing..." : "Refresh"}
          </button>
          <Link
            href="/"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#132243]/10 bg-white/75 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-white"
          >
            <Globe className="h-3.5 w-3.5 text-[#2477FB]" />
            Open Live Website
          </Link>
        </div>
      </div>

      {/* TAB 1: INQUIRIES + PDF EXPORT */}
      {tab === "inquiries" && (
        <div className="space-y-4">
          <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative w-full sm:min-w-[220px] sm:flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={inquirySearch}
                  onChange={(e) => setInquirySearch(e.target.value)}
                  placeholder="Search name, email, company, product..."
                  className="w-full rounded-xl border border-[#132243]/10 bg-white/80 py-2 pl-9 pr-3 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                />
              </div>

              <select
                value={inquiryStatusFilter}
                onChange={(e) => setInquiryStatusFilter(e.target.value)}
                className="rounded-xl border border-[#132243]/10 bg-white/80 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#2477FB] focus:outline-none"
              >
                <option value="all">All Statuses</option>
                {INQUIRY_STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    Status: {s.toUpperCase()}
                  </option>
                ))}
              </select>

              <select
                value={inquirySourceFilter}
                onChange={(e) => setInquirySourceFilter(e.target.value)}
                className="rounded-xl border border-[#132243]/10 bg-white/80 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#2477FB] focus:outline-none"
              >
                <option value="all">All Sources</option>
                <option value="landing">Landing Page</option>
                <option value="contact">Contact Page</option>
                <option value="support">Support Page</option>
                <option value="careers">Careers Page</option>
                <option value="services">Service Pages</option>
                <option value="industries">Industry Pages</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportInquiryPdf}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2477FB] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#1B66E0] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Create PDF ({filteredInquiries.length})
            </button>
          </div>

          <div className="glass-panel overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#132243]/10 bg-[#132243]/[0.03] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3.5">Contact &amp; Company</th>
                    <th className="px-4 py-3.5">Industry &amp; Country</th>
                    <th className="px-4 py-3.5">Products &amp; Volume</th>
                    <th className="px-4 py-3.5">Message / Source</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/8">
                  {filteredInquiries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-12 text-center text-xs text-slate-500"
                      >
                        No inquiries captured yet matching this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredInquiries.map((inq) => (
                      <tr key={inq.id} className="hover:bg-white/60">
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-[#132243]">
                            {inq.fullName}
                          </p>
                          <p className="text-[11px] text-[#2477FB]">{inq.email}</p>
                          {inq.phone && (
                            <p className="text-[11px] text-slate-500">
                              {inq.phone}
                            </p>
                          )}
                          {inq.company && (
                            <p className="mt-0.5 text-[11px] font-medium text-slate-700">
                              {inq.company}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p className="font-medium text-[#132243]/90">
                            {inq.industry || "General"}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {inq.country || "--"}
                          </p>
                          <p className="mt-1 text-[10px] text-slate-400">
                            {formatDateTime(inq.createdAt)}
                          </p>
                        </td>

                        <td className="px-4 py-3.5 align-top max-w-[230px]">
                          <div className="flex flex-wrap gap-1">
                            {inq.selectedProducts.length > 0 ? (
                              inq.selectedProducts.map((p) => (
                                <span
                                  key={p}
                                  className="rounded-md bg-[#76AFF7]/15 px-2 py-0.5 text-[10px] font-semibold text-[#2477FB]"
                                >
                                  {p}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400">
                                General Inquiry
                              </span>
                            )}
                          </div>
                          {inq.monthlyVolume && (
                            <p className="mt-1.5 text-[11px] font-medium text-slate-600">
                              Vol: {inq.monthlyVolume}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top max-w-[240px]">
                          <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                            {inq.sourcePage || "landing"}
                          </span>
                          {inq.notes ? (
                            <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-600">
                              {inq.notes}
                            </p>
                          ) : (
                            <p className="mt-1 text-[11px] text-slate-400">
                              No extra notes
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              value={inq.status}
                              disabled={pendingInquiryId === inq.id}
                              onChange={(e) =>
                                void handleQuickStatusChange(
                                  inq.id,
                                  e.target.value as InquiryStatus
                                )
                              }
                              className="rounded-lg border border-[#132243]/15 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#132243]/90 focus:border-[#2477FB] focus:outline-none disabled:opacity-60"
                            >
                              {INQUIRY_STATUS_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt.toUpperCase()}
                                </option>
                              ))}
                            </select>
                            {pendingInquiryId === inq.id && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2477FB]" />
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingInquiry(inq);
                              setInquiryNextStatus(inq.status);
                              setInquiryAdminNotes(inq.adminNotes || "");
                            }}
                            className="mr-1.5 inline-flex items-center gap-1 rounded-lg border border-[#132243]/15 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-[#76AFF7]/10 cursor-pointer"
                          >
                            <FileText className="h-3 w-3" />
                            Notes
                          </button>
                          <button
                            type="button"
                            disabled={pendingInquiryId === inq.id}
                            onClick={() => void handleDeleteInquiry(inq.id)}
                            aria-label="Delete inquiry"
                            className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-rose-700 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
                          >
                            {pendingInquiryId === inq.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SOCIAL MEDIA, FOOTER CONTACT & APP BUILD SETTINGS */}
      {tab === "social" && (
        <div className="space-y-6 max-w-4xl">
          <form
            noValidate
            onSubmit={(e) => void handleSaveSettings(e)}
            className="glass-panel rounded-2xl p-6 space-y-6"
          >
          <div className="border-b border-[#132243]/10 pb-4">
            <h2 className="text-base font-bold text-[#132243]">
              Footer Contact Details &amp; Social Media Links
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Updates here sync directly to PostgreSQL and broadcast live to the
              public website footer and Contact page.
            </p>
          </div>

          <div className="rounded-xl border border-[#76AFF7]/40 bg-[#76AFF7]/8 p-4 space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#132243]">
                Footer &amp; Contact Us Details (Email, Phone &amp; Address)
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Displayed in the public website footer and Contact page (`mailto:` and `tel:` links update immediately).
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Support Email Address *
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#2477FB]" />
                  <input
                    type="email"
                    required
                    maxLength={160}
                    value={supportEmail}
                    onChange={(e) => {
                      setSupportEmail(e.target.value);
                      clearSettingsFieldError("supportEmail");
                    }}
                    onBlur={() =>
                      setSettingsFieldErrors((prev) => ({
                        ...prev,
                        supportEmail: validateEmail(supportEmail),
                      }))
                    }
                    aria-invalid={Boolean(settingsFieldErrors.supportEmail)}
                    placeholder="sales@mofinn.com"
                    className={`w-full rounded-xl border bg-white py-2.5 pl-9 pr-3 text-xs text-[#132243] focus:outline-none ${
                      settingsFieldErrors.supportEmail
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-[#132243]/15 focus:border-[#2477FB]"
                    }`}
                  />
                </div>
                <FieldErrorText message={settingsFieldErrors.supportEmail} />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Support Phone Number *
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#2477FB]" />
                  <input
                    type="tel"
                    required
                    maxLength={32}
                    value={supportPhone}
                    onChange={(e) => {
                      setSupportPhone(e.target.value);
                      clearSettingsFieldError("supportPhone");
                    }}
                    onBlur={() =>
                      setSettingsFieldErrors((prev) => ({
                        ...prev,
                        supportPhone: validateRequiredPhone(supportPhone),
                      }))
                    }
                    aria-invalid={Boolean(settingsFieldErrors.supportPhone)}
                    placeholder="+971 58 191 0073"
                    className={`w-full rounded-xl border bg-white py-2.5 pl-9 pr-3 text-xs text-[#132243] focus:outline-none ${
                      settingsFieldErrors.supportPhone
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-[#132243]/15 focus:border-[#2477FB]"
                    }`}
                  />
                </div>
                <FieldErrorText message={settingsFieldErrors.supportPhone} />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Office Address *
                </label>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#2477FB]" />
                  <input
                    type="text"
                    required
                    maxLength={240}
                    value={officeLocation}
                    onChange={(e) => {
                      setOfficeLocation(e.target.value);
                      clearSettingsFieldError("officeLocation");
                    }}
                    onBlur={() =>
                      setSettingsFieldErrors((prev) => ({
                        ...prev,
                        officeLocation: validateRequiredText(
                          officeLocation,
                          "Office address",
                          5,
                          240
                        ),
                      }))
                    }
                    aria-invalid={Boolean(settingsFieldErrors.officeLocation)}
                    placeholder="Mofinn Global Payments HQ · Dubai - UAE"
                    className={`w-full rounded-xl border bg-white py-2.5 pl-9 pr-3 text-xs text-[#132243] focus:outline-none ${
                      settingsFieldErrors.officeLocation
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-[#132243]/15 focus:border-[#2477FB]"
                    }`}
                  />
                </div>
                <FieldErrorText message={settingsFieldErrors.officeLocation} />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Social Media Profiles
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {(
                [
                  {
                    key: "instagramUrl",
                    label: "Instagram URL",
                    value: instagramUrl,
                    onChange: setInstagramUrl,
                    placeholder: "https://instagram.com/mofinn",
                  },
                  {
                    key: "threadsUrl",
                    label: "Threads URL",
                    value: threadsUrl,
                    onChange: setThreadsUrl,
                    placeholder: "https://threads.net/@mofinn",
                  },
                  {
                    key: "linkedinUrl",
                    label: "LinkedIn URL",
                    value: linkedinUrl,
                    onChange: setLinkedinUrl,
                    placeholder: "https://linkedin.com/company/mofinn",
                  },
                  {
                    key: "facebookUrl",
                    label: "Facebook URL",
                    value: facebookUrl,
                    onChange: setFacebookUrl,
                    placeholder: "https://facebook.com/mofinn",
                  },
                  {
                    key: "twitterUrl",
                    label: "X (Twitter) URL",
                    value: twitterUrl,
                    onChange: setTwitterUrl,
                    placeholder: "https://x.com/mofinn",
                  },
                ] as const
              ).map((field) => (
                <div key={field.key}>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {field.label}
                  </label>
                  <div className="relative">
                    <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="url"
                      value={field.value}
                      onChange={(e) => {
                        field.onChange(e.target.value);
                        clearSettingsFieldError(field.key);
                      }}
                      onBlur={() =>
                        setSettingsFieldErrors((prev) => ({
                          ...prev,
                          [field.key]: validateOptionalUrl(field.value, field.label),
                        }))
                      }
                      aria-invalid={Boolean(settingsFieldErrors[field.key])}
                      placeholder={field.placeholder}
                      className={`w-full rounded-xl border bg-white py-2.5 pl-9 pr-3 text-xs text-[#132243] focus:outline-none ${
                        settingsFieldErrors[field.key]
                          ? "border-rose-400 focus:border-rose-500"
                          : "border-[#132243]/15 focus:border-[#2477FB]"
                      }`}
                    />
                  </div>
                  <FieldErrorText message={settingsFieldErrors[field.key]} />
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-xl bg-[#132243] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#1D3566] disabled:opacity-60 cursor-pointer"
            >
              {savingSettings ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              )}
              {savingSettings ? "Saving..." : "Save & Sync Website Settings"}
            </button>
          </div>
        </form>

        {/* Mofinn Mobile App Build Upload & Auto-Replace Section */}
        <form
          onSubmit={(e) => void handleUploadAppBuild(e)}
          className="glass-panel rounded-2xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#132243]/10 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#76AFF7]/15 text-[#2477FB]">
                <Smartphone className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-bold text-[#132243]">
                  Mofinn Mobile App Build (Footer Download)
                </h2>
                <p className="text-xs text-slate-500">
                  Upload an APK / AAB / IPA / ZIP release. Uploading a new build automatically deletes the previous build file from server disk and updates the footer download button.
                </p>
              </div>
            </div>
            {overview?.settings?.appBuildAvailable ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Live in Footer
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
                No Build Uploaded
              </span>
            )}
          </div>

          {overview?.settings?.appBuildAvailable && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#76AFF7]/70 bg-[#76AFF7]/12 p-4">
              <div className="space-y-1 text-xs">
                <p className="font-bold text-[#132243]">
                  Active Build:{" "}
                  <span className="text-[#2477FB]">
                    {overview.settings.appBuildOriginalName ||
                      overview.settings.appBuildFileName}
                  </span>
                  {overview.settings.appBuildVersion
                    ? ` (v${overview.settings.appBuildVersion})`
                    : ""}
                </p>
                <p className="text-slate-600">
                  Size:{" "}
                  {overview.settings.appBuildSizeBytes
                    ? overview.settings.appBuildSizeBytes < 1024 * 1024
                      ? `${Math.max(
                          1,
                          Math.round(overview.settings.appBuildSizeBytes / 1024)
                        )} KB`
                      : `${(
                          overview.settings.appBuildSizeBytes /
                          (1024 * 1024)
                        ).toFixed(2)} MB`
                    : "—"}{" "}
                  · Uploaded:{" "}
                  {overview.settings.appBuildUploadedAt
                    ? formatDateTime(overview.settings.appBuildUploadedAt)
                    : "Just now"}
                </p>
                {overview.settings.appBuildNotes && (
                  <p className="text-slate-600">
                    Notes: {overview.settings.appBuildNotes}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={getPublicAppDownloadUrl(
                    overview.settings.appBuildUploadedAt ||
                      overview.settings.appBuildFileName
                  )}
                  download={overview.settings.appBuildOriginalName || undefined}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#76AFF7]/60 bg-white px-3.5 py-2 text-xs font-semibold text-[#2477FB] hover:bg-[#76AFF7]/15"
                >
                  <Download className="h-3.5 w-3.5" />
                  Test Download
                </a>
                <button
                  type="button"
                  disabled={uploadingAppBuild || deletingAppBuild}
                  onClick={() => void handleDeleteAppBuild()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
                >
                  {deletingAppBuild ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  {deletingAppBuild ? "Deleting..." : "Delete Build"}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Select App Build File (.apk, .aab, .ipa, .zip — max 250 MB)
              </label>
              <input
                key={appBuildInputKey}
                type="file"
                accept=".apk,.aab,.ipa,.zip,application/vnd.android.package-archive,application/zip"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] ?? null;
                  setAppBuildFile(chosen);
                }}
                className="w-full rounded-xl border border-[#132243]/15 bg-white px-3.5 py-2 text-xs text-[#132243]/90 file:mr-3 file:rounded-lg file:border-0 file:bg-[#76AFF7]/18 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#2477FB] hover:file:bg-[#76AFF7]/28 cursor-pointer"
              />
              {appBuildFile && (
                <p className="mt-1.5 text-[11px] font-medium text-[#2477FB]">
                  Ready to upload: {appBuildFile.name} (
                  {appBuildFile.size < 1024 * 1024
                    ? `${Math.max(1, Math.round(appBuildFile.size / 1024))} KB`
                    : `${(appBuildFile.size / (1024 * 1024)).toFixed(2)} MB`}
                  )
                </p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Version Label (optional)
              </label>
              <input
                type="text"
                value={appBuildVersion}
                onChange={(e) => setAppBuildVersion(e.target.value)}
                placeholder="e.g. 1.0.4"
                maxLength={40}
                className="w-full rounded-xl border border-[#132243]/15 bg-white px-3.5 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Release Notes (optional)
              </label>
              <input
                type="text"
                value={appBuildNotes}
                onChange={(e) => setAppBuildNotes(e.target.value)}
                placeholder="e.g. Production release with push notifications"
                maxLength={500}
                className="w-full rounded-xl border border-[#132243]/15 bg-white px-3.5 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>
          </div>

          {uploadingAppBuild && appBuildUploadProgress && (
            <div className="space-y-1.5 rounded-xl border border-[#76AFF7]/70 bg-[#76AFF7]/18 px-3.5 py-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#2477FB]">
                <span>
                  Uploading chunk {appBuildUploadProgress.uploadedChunks} of{" "}
                  {appBuildUploadProgress.totalChunks}
                  {appBuildUploadProgress.percent >= 95 ? " (finalizing build...)" : ""}
                </span>
                <span>{appBuildUploadProgress.percent}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#76AFF7]/25">
                <div
                  className="h-full rounded-full bg-[#2477FB] transition-all duration-200"
                  style={{ width: `${appBuildUploadProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500">
              Single-build retention enabled: old build is permanently deleted when a new build finishes uploading.
            </p>
            <button
              type="submit"
              disabled={uploadingAppBuild || !appBuildFile}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2477FB] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#1B66E0] disabled:opacity-60 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              {uploadingAppBuild
                ? appBuildUploadProgress
                  ? `Uploading ${appBuildUploadProgress.percent}%...`
                  : "Uploading Build..."
                : overview?.settings?.appBuildAvailable
                  ? "Upload & Replace Old Build"
                  : "Upload App Build"}
            </button>
          </div>
        </form>
        </div>
      )}

      {/* TAB 3: BLOGGER ACCOUNTS */}
      {tab === "bloggers" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={(e) => void handleCreateBlogger(e)}
            className="glass-panel rounded-2xl p-6 space-y-4 lg:col-span-4 h-fit"
          >
            <div>
              <h2 className="text-base font-bold text-[#132243]">
                Create Blogger Account
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Provision editorial credentials for{" "}
                <span className="font-semibold text-[#2477FB]">
                  /blogger-login
                </span>
                .
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Writer Full Name
              </label>
              <input
                type="text"
                required
                value={bloggerName}
                onChange={(e) => setBloggerName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full rounded-xl border border-[#132243]/15 bg-white px-3.5 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Login Email
              </label>
              <input
                type="email"
                required
                value={bloggerEmail}
                onChange={(e) => setBloggerEmail(e.target.value)}
                placeholder="editor@mofinn.com"
                className="w-full rounded-xl border border-[#132243]/15 bg-white px-3.5 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Initial Password (min 6 chars)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={bloggerPassword}
                onChange={(e) => setBloggerPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#132243]/15 bg-white px-3.5 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Editorial Role / Bio
              </label>
              <input
                type="text"
                value={bloggerBio}
                onChange={(e) => setBloggerBio(e.target.value)}
                placeholder="Senior Payments Strategist"
                className="w-full rounded-xl border border-[#132243]/15 bg-white px-3.5 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={creatingBlogger}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2477FB] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1B66E0] disabled:opacity-60 cursor-pointer"
            >
              {creatingBlogger ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {creatingBlogger ? "Creating..." : "Create Blogger Account"}
            </button>
          </form>

          <div className="glass-panel overflow-hidden rounded-2xl lg:col-span-8">
            <div className="border-b border-[#132243]/10 px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#132243]">
                  Registered Editorial Bloggers
                </h3>
                <p className="text-[11px] text-slate-500">
                  Only SuperAdmin-provisioned bloggers can log into
                  /blogger-login.
                </p>
              </div>
              <Link
                href="/blogger-login"
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#132243] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D3566]"
              >
                <ExternalLink className="h-3 w-3" />
                Open Blogger Panel
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#132243]/10 bg-[#132243]/[0.03] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Writer</th>
                    <th className="px-4 py-3">Posts</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Last Login</th>
                    <th className="px-4 py-3 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/8">
                  {(overview?.bloggers ?? []).length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-10 text-center text-xs text-slate-500"
                      >
                        No blogger accounts created yet. Create one using the
                        left panel.
                      </td>
                    </tr>
                  ) : (
                    (overview?.bloggers ?? []).map((b) => (
                      <tr key={b.id} className="hover:bg-white/60">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#132243]">{b.name}</p>
                          <p className="text-[11px] text-[#2477FB]">{b.email}</p>
                          {b.bio && (
                            <p className="text-[10px] text-slate-500">{b.bio}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-[#132243]/90">
                          {b.postCount ?? 0}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge
                            status={b.isActive ? "active" : "inactive"}
                          />
                        </td>
                        <td className="px-4 py-3.5 text-[11px] text-slate-500">
                          {b.lastLoginAt
                            ? formatDateTime(b.lastLoginAt)
                            : "Never signed in"}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            disabled={pendingBloggerId === b.id}
                            onClick={() => void handleToggleBlogger(b)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-60 cursor-pointer ${
                              b.isActive
                                ? "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                : "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            }`}
                          >
                            {pendingBloggerId === b.id ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" />
                                {b.isActive ? "Suspending..." : "Activating..."}
                              </>
                            ) : b.isActive ? (
                              <>
                                <UserX className="h-3 w-3" /> Suspend
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3 w-3" /> Activate
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(b);
                              setResetPasswordValue("");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#132243]/15 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-[#76AFF7]/10 cursor-pointer"
                          >
                            <KeyRound className="h-3 w-3" />
                            Reset PW
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: REVIEWS & BLOG OVERSIGHT */}
      {tab === "reviews" && (
        <div className="space-y-5">
          <div className="glass-panel overflow-hidden rounded-2xl">
            <div className="border-b border-[#132243]/10 px-5 py-4">
              <h3 className="text-sm font-bold text-[#132243]">
                Customer Stories &amp; Reader Reviews Queue
              </h3>
              <p className="text-[11px] text-slate-500">
                Approved Customer Story reviews appear automatically on the
                public website carousel; Bloggers can also check and moderate
                reviews inside /blogger/dashboard.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#132243]/10 bg-[#132243]/[0.03] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Reviewer &amp; Brand</th>
                    <th className="px-4 py-3">Type / Context</th>
                    <th className="px-4 py-3">Rating &amp; Quote</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/8">
                  {(overview?.reviews ?? []).map((rev) => (
                    <tr key={rev.id} className="hover:bg-white/60">
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-semibold text-[#132243]">
                          {rev.companyName || rev.reviewerName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {rev.reviewerName}
                          {rev.roleOrLocation ? ` · ${rev.roleOrLocation}` : ""}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {rev.displayDate || formatDateTime(rev.createdAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {rev.reviewType}
                        </span>
                        {rev.blogPost && (
                          <p className="mt-1 text-[11px] text-[#2477FB] line-clamp-1">
                            Post: {rev.blogPost.title}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top max-w-md">
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">
                          <Star className="h-3 w-3 fill-white" />
                          {rev.rating.toFixed(1)}
                        </span>
                        <p className="mt-1.5 text-[11.5px] text-slate-700">
                          {rev.quote}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <StatusBadge status={rev.status} />
                      </td>
                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap space-x-1.5">
                        {rev.status !== "approved" && (
                          <button
                            type="button"
                            disabled={pendingReviewId === rev.id}
                            onClick={() =>
                              void handleModerateReview(rev, "approved")
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                          >
                            {pendingReviewId === rev.id && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            Approve
                          </button>
                        )}
                        {rev.status !== "rejected" && (
                          <button
                            type="button"
                            disabled={pendingReviewId === rev.id}
                            onClick={() =>
                              void handleModerateReview(rev, "rejected")
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
                          >
                            {pendingReviewId === rev.id && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            Reject
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={pendingReviewId === rev.id}
                          onClick={() => void handleDeleteReview(rev.id)}
                          aria-label="Delete review"
                          className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-rose-700 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
                        >
                          {pendingReviewId === rev.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="glass-panel overflow-hidden rounded-2xl">
            <div className="border-b border-[#132243]/10 px-5 py-4">
              <h3 className="text-sm font-bold text-[#132243]">
                Editorial Blog Posts Overview
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#132243]/10 bg-[#132243]/[0.03] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Title &amp; Slug</th>
                    <th className="px-4 py-3">Author &amp; Category</th>
                    <th className="px-4 py-3">SEO Focus Keyword</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Preview</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/8">
                  {(overview?.blogs ?? []).map((post) => (
                    <tr key={post.id} className="hover:bg-white/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#132243]">
                          {post.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          /news-insights/{post.slug}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#132243]/90">
                          {post.authorName}
                        </p>
                        <p className="text-[11px] text-[#2477FB]">
                          {post.category}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        {post.focusKeyword || "--"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={post.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {post.status === "published" ? (
                          <Link
                            href={`/news-insights/${post.slug}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#132243]/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
                          >
                            <ExternalLink className="h-3 w-3" />
                            View
                          </Link>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Draft
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* INQUIRY NOTES MODAL */}
      {editingInquiry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveInquiryModal(e)}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-[#132243]">
                  Inquiry Details: {editingInquiry.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingInquiry.email} · {editingInquiry.company || "No company"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingInquiry(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editingInquiry.notes && (
              <div className="rounded-xl bg-[#132243]/[0.03] p-3 text-xs text-slate-700">
                <p className="font-semibold text-[#132243] mb-1">
                  Prospect Message:
                </p>
                {editingInquiry.notes}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Lead Pipeline Status
              </label>
              <select
                value={inquiryNextStatus}
                onChange={(e) =>
                  setInquiryNextStatus(e.target.value as InquiryStatus)
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#132243]"
              >
                {INQUIRY_STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Internal Admin Follow-up Notes
              </label>
              <textarea
                rows={4}
                value={inquiryAdminNotes}
                onChange={(e) => setInquiryAdminNotes(e.target.value)}
                placeholder="Record call outcomes, KYC status, or follow-up dates..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingInquiry(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingInquiryModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2477FB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1B66E0] disabled:opacity-60 cursor-pointer"
              >
                {savingInquiryModal && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                {savingInquiryModal ? "Saving..." : "Save Notes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RESET BLOGGER PASSWORD MODAL */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleResetBloggerPassword(e)}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-[#132243]">
                  Reset Password: {resetTarget.name}
                </h3>
                <p className="text-xs text-slate-500">{resetTarget.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                New Password (min 6 characters)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={resetPasswordValue}
                onChange={(e) => setResetPasswordValue(e.target.value)}
                placeholder="Enter new password"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingResetPassword}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D3566] disabled:opacity-60 cursor-pointer"
              >
                {savingResetPassword && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                {savingResetPassword ? "Updating..." : "Update Password"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
