"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  FileEdit,
  Globe,
  ImagePlus,
  LogOut,
  MessageSquareQuote,
  PenTool,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { MofinnLogo } from "@/components/landing/MofinnLogo";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import {
  createBloggerPostApi,
  deleteBloggerPostApi,
  fetchBloggerDashboardApi,
  logoutBloggerApi,
  moderateBloggerReviewApi,
  subscribeBloggerRealtime,
  updateBloggerPostApi,
  uploadBloggerCoverApi,
} from "@/lib/bloggerClient";
import type {
  BloggerDashboardResponse,
  BlogPostRecord,
  BlogPostStatus,
  ReviewStatus,
  WebsiteReviewRecord,
} from "@/types/website";

type BloggerTab = "posts" | "reviews";

const BLOG_CATEGORIES = [
  "Payments",
  "FinTech",
  "Crypto",
  "iGaming",
  "Retail & eCommerce",
  "Security & Compliance",
  "Product Updates",
];

const slugifyTitle = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");

export default function BloggerDashboardPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [bundle, setBundle] = useState<BloggerDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [tab, setTab] = useState<BloggerTab>("posts");
  const [toast, setToast] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  // Composer / SEO Editor State
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugLocked, setSlugLocked] = useState(false);
  const [category, setCategory] = useState("Payments");
  const [status, setStatus] = useState<BlogPostStatus>("published");
  const [authorName, setAuthorName] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [coverImage, setCoverImage] = useState("/images/landing/news-1.jpg");
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [focusKeyword, setFocusKeyword] = useState("");
  const [metaKeywords, setMetaKeywords] = useState("");
  const [canonicalUrl, setCanonicalUrl] = useState("");
  const [ogTitle, setOgTitle] = useState("");
  const [ogDescription, setOgDescription] = useState("");
  const [ogImage, setOgImage] = useState("");
  const [noIndex, setNoIndex] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  // Review Filter State
  const [reviewSearch, setReviewSearch] = useState("");
  const [reviewStatusFilter, setReviewStatusFilter] = useState<string>("all");
  const [reviewTypeFilter, setReviewTypeFilter] = useState<string>("all");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const loadDashboard = useCallback(
    async (silent = false) => {
      try {
        const data = await fetchBloggerDashboardApi();
        setBundle(data);
        if (!silent && !authorName && data.blogger?.name) {
          setAuthorName(data.blogger.name);
        }
      } catch {
        if (!silent) {
          router.replace("/blogger-login");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [router, authorName]
  );

  useEffect(() => {
    let active = true;
    fetchBloggerDashboardApi()
      .then((data) => {
        if (!active) return;
        setBundle(data);
        if (data.blogger?.name) {
          setAuthorName((prev) => prev || data.blogger.name);
        }
      })
      .catch(() => {
        if (active) router.replace("/blogger-login");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    const unsub = subscribeBloggerRealtime(() => {
      void loadDashboard(true);
    });
    return unsub;
  }, [loadDashboard]);

  const resetComposer = () => {
    setEditingPostId(null);
    setTitle("");
    setSlug("");
    setSlugLocked(false);
    setCategory("Payments");
    setStatus("published");
    setAuthorName(bundle?.blogger?.name || "Mofinn Editorial");
    setExcerpt("");
    setContent("");
    setCoverImage("/images/landing/news-1.jpg");
    setMetaTitle("");
    setMetaDescription("");
    setFocusKeyword("");
    setMetaKeywords("");
    setCanonicalUrl("");
    setOgTitle("");
    setOgDescription("");
    setOgImage("");
    setNoIndex(false);
    setPreviewMode(false);
  };

  const loadPostIntoEditor = (post: BlogPostRecord) => {
    setEditingPostId(post.id);
    setTitle(post.title);
    setSlug(post.slug);
    setSlugLocked(true);
    setCategory(post.category || "Payments");
    setStatus(post.status);
    setAuthorName(post.authorName || bundle?.blogger?.name || "");
    setExcerpt(post.excerpt || "");
    setContent(post.content || "");
    setCoverImage(post.coverImage || "/images/landing/news-1.jpg");
    setMetaTitle(post.metaTitle || "");
    setMetaDescription(post.metaDescription || "");
    setFocusKeyword(post.focusKeyword || "");
    setMetaKeywords(post.metaKeywords || "");
    setCanonicalUrl(post.canonicalUrl || "");
    setOgTitle(post.ogTitle || "");
    setOgDescription(post.ogDescription || "");
    setOgImage(post.ogImage || "");
    setNoIndex(Boolean(post.noIndex));
    setTab("posts");
    setPreviewMode(false);
  };

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugLocked && !editingPostId) {
      setSlug(slugifyTitle(val));
    }
  };

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const res = await uploadBloggerCoverApi(file);
      setCoverImage(res.url);
      if (!ogImage) setOgImage(res.url);
      setToast({
        tone: "success",
        message: "Cover image uploaded to Cloudinary.",
      });
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Image upload failed.",
      });
    } finally {
      setUploadingCover(false);
      e.target.value = "";
    }
  };

  // Real-time SEO Analyzer
  const seoAnalysis = useMemo(() => {
    const kw = focusKeyword.trim().toLowerCase();
    const effectiveMetaTitle = (metaTitle || title).trim();
    const effectiveMetaDesc = (metaDescription || excerpt).trim();
    const wordCount = content.trim()
      ? content.trim().split(/\s+/).filter(Boolean).length
      : 0;

    const checks = [
      {
        label: "Meta title length 35–65 chars",
        passed:
          effectiveMetaTitle.length >= 35 && effectiveMetaTitle.length <= 65,
      },
      {
        label: "Meta description length 100–160 chars",
        passed:
          effectiveMetaDesc.length >= 100 && effectiveMetaDesc.length <= 160,
      },
      {
        label: "Focus keyword in title or meta title",
        passed:
          Boolean(kw) &&
          (title.toLowerCase().includes(kw) ||
            metaTitle.toLowerCase().includes(kw)),
      },
      {
        label: "Focus keyword in URL slug or body copy",
        passed:
          Boolean(kw) &&
          (slug.toLowerCase().includes(kw.replace(/\s+/g, "-")) ||
            content.toLowerCase().includes(kw)),
      },
      {
        label: "Cover image & excerpt configured",
        passed: Boolean(coverImage.trim()) && excerpt.trim().length >= 30,
      },
      {
        label: "Article depth (>= 60 words)",
        passed: wordCount >= 60,
      },
    ];

    const passedCount = checks.filter((c) => c.passed).length;
    const score = Math.round((passedCount / checks.length) * 100);
    return { checks, score, wordCount, effectiveMetaTitle, effectiveMetaDesc };
  }, [focusKeyword, metaTitle, title, metaDescription, excerpt, content, slug, coverImage]);

  const handleSavePost = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        slug: slug.trim() || slugifyTitle(title),
        category,
        status,
        authorName: authorName.trim() || bundle?.blogger?.name || "Mofinn Editorial",
        excerpt: excerpt.trim(),
        content: content.trim(),
        coverImage: coverImage.trim() || "/images/landing/news-1.jpg",
        metaTitle: metaTitle.trim(),
        metaDescription: metaDescription.trim(),
        focusKeyword: focusKeyword.trim(),
        metaKeywords: metaKeywords.trim(),
        canonicalUrl: canonicalUrl.trim(),
        ogTitle: ogTitle.trim(),
        ogDescription: ogDescription.trim(),
        ogImage: ogImage.trim(),
        noIndex,
      };

      if (editingPostId) {
        const res = await updateBloggerPostApi(editingPostId, payload);
        setEditingPostId(res.post.id);
        setToast({ tone: "success", message: "Article & SEO settings updated!" });
      } else {
        const res = await createBloggerPostApi(payload);
        setEditingPostId(res.post.id);
        setToast({
          tone: "success",
          message:
            status === "published"
              ? "Article published live to News & Insights!"
              : "Draft article saved!",
        });
      }
      await loadDashboard(true);
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not save article.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteBloggerPostApi(postId);
      if (editingPostId === postId) {
        resetComposer();
      }
      await loadDashboard(true);
      setToast({ tone: "success", message: "Blog article deleted." });
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Delete failed.",
      });
    }
  };

  const handleModerateReview = async (
    review: WebsiteReviewRecord,
    nextStatus: ReviewStatus
  ) => {
    try {
      await moderateBloggerReviewApi(review.id, {
        status: nextStatus,
        bloggerNote: noteDrafts[review.id] ?? review.bloggerNote,
      });
      await loadDashboard(true);
      setToast({
        tone: "success",
        message: `Review marked as "${nextStatus}".`,
      });
    } catch (err) {
      setToast({
        tone: "error",
        message: err instanceof Error ? err.message : "Review update failed.",
      });
    }
  };

  const filteredReviews = useMemo(() => {
    const items = bundle?.reviews ?? [];
    const q = reviewSearch.trim().toLowerCase();
    return items.filter((r) => {
      if (reviewStatusFilter !== "all" && r.status !== reviewStatusFilter) {
        return false;
      }
      if (reviewTypeFilter !== "all" && r.reviewType !== reviewTypeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.reviewerName.toLowerCase().includes(q) ||
        r.companyName.toLowerCase().includes(q) ||
        r.quote.toLowerCase().includes(q)
      );
    });
  }, [bundle?.reviews, reviewSearch, reviewStatusFilter, reviewTypeFilter]);

  const handleLogout = async () => {
    await logoutBloggerApi();
    router.replace("/blogger-login");
  };

  if (loading || !bundle) {
    return (
      <div className="mofinn-panel-theme min-h-screen flex items-center justify-center bg-white p-6">
        <div className="glass-panel rounded-2xl p-8 text-center">
          <PenTool className="mx-auto h-6 w-6 text-[#2477FB] animate-pulse" />
          <p className="mt-3 text-sm font-semibold text-[#132243]">
            Loading Mofinn Blogger Studio...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mofinn-panel-theme min-h-screen bg-white text-[#132243]">
      {/* Top Editorial Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 sm:gap-4 px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <Link href="/">
              <MofinnLogo light={false} showSubline />
            </Link>
            <div className="hidden sm:block h-6 w-px bg-slate-200" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#2477FB]">
                Blogger &amp; SEO Dashboard
              </p>
              <p className="text-xs text-slate-500 break-all sm:break-normal">
                Signed in as{" "}
                <span className="font-semibold text-[#132243]/90">
                  {bundle.blogger.name}
                </span>{" "}
                ({bundle.blogger.email})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/news-insights"
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#2477FB]" />
              Live News &amp; Insights
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {toast && (
          <ToastBanner
            tone={toast.tone}
            message={toast.message}
            onClose={() => setToast(null)}
          />
        )}

        {/* Stats Strip */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Total Articles", val: bundle.stats.totalPosts },
            { label: "Published Live", val: bundle.stats.publishedPosts },
            { label: "Drafts", val: bundle.stats.draftPosts },
            { label: "Total Reviews", val: bundle.stats.totalReviews },
            { label: "Pending Check", val: bundle.stats.pendingReviews },
            { label: "Approved Reviews", val: bundle.stats.approvedReviews },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {stat.label}
              </p>
              <p className="mt-1 text-2xl font-bold text-[#132243]">
                {stat.val}
              </p>
            </div>
          ))}
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-2.5">
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setTab("posts")}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                tab === "posts"
                  ? "bg-[#132243] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <FileEdit className="h-4 w-4 shrink-0" />
              Write &amp; Edit Blog + SEO Tools
            </button>
            <button
              type="button"
              onClick={() => setTab("reviews")}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                tab === "reviews"
                  ? "bg-[#132243] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <MessageSquareQuote className="h-4 w-4 shrink-0" />
              Check Reviews ({bundle.stats.pendingReviews} Pending)
            </button>
          </div>

          {tab === "posts" && (
            <button
              type="button"
              onClick={resetComposer}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-[#2477FB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1B66E0] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New Blog Article
            </button>
          )}
        </div>

        {/* TAB 1: BLOG POST COMPOSER + SEO STUDIO + SAVED POSTS */}
        {tab === "posts" && (
          <div className="space-y-6">
            <form
              onSubmit={(e) => void handleSavePost(e)}
              className="grid grid-cols-1 gap-6 lg:grid-cols-12"
            >
              {/* Left 7 Cols: Article Editor */}
              <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-[#132243]">
                      {editingPostId
                        ? "Edit Blog Post"
                        : "Create New Blog Post"}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Publish directly to Mofinn News &amp; Insights or save as
                      a draft.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewMode((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {previewMode ? "Edit Copy" : "Preview Article"}
                  </button>
                </div>

                {previewMode ? (
                  <article className="space-y-4">
                    {coverImage && (
                      <img
                        src={coverImage}
                        alt={title || "Cover preview"}
                        className="h-60 w-full rounded-xl object-cover bg-slate-100"
                      />
                    )}
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="rounded bg-[#76AFF7]/15 px-2.5 py-0.5 font-semibold text-[#2477FB]">
                        {category}
                      </span>
                      <span>By {authorName || bundle.blogger.name}</span>
                      <span>· {seoAnalysis.wordCount} words</span>
                    </div>
                    <h3 className="text-2xl font-bold text-[#132243]">
                      {title || "Untitled Article"}
                    </h3>
                    {excerpt && (
                      <p className="text-sm font-medium text-slate-600">
                        {excerpt}
                      </p>
                    )}
                    <div className="space-y-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {content || "No body content written yet."}
                    </div>
                  </article>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Article Headline *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={4}
                        value={title}
                        onChange={(e) => handleTitleChange(e.target.value)}
                        placeholder="e.g. Multi-Rail Settlement Architecture for Cross-Border Merchants"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-[#132243] focus:border-[#2477FB] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Category
                        </label>
                        <select
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-[#132243]"
                        >
                          {BLOG_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Publish Status
                        </label>
                        <select
                          value={status}
                          onChange={(e) =>
                            setStatus(e.target.value as BlogPostStatus)
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-[#132243]"
                        >
                          <option value="published">Published (Live)</option>
                          <option value="draft">Draft</option>
                          <option value="archived">Archived</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Author Display Name
                        </label>
                        <input
                          type="text"
                          value={authorName}
                          onChange={(e) => setAuthorName(e.target.value)}
                          placeholder={bundle.blogger.name}
                          className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Short Excerpt / Card Summary
                      </label>
                      <textarea
                        rows={2}
                        value={excerpt}
                        onChange={(e) => setExcerpt(e.target.value)}
                        placeholder="Concise 1–2 sentence summary displayed on News & Insights cards..."
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Cover Image (URL or Cloudinary Upload)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={coverImage}
                          onChange={(e) => setCoverImage(e.target.value)}
                          placeholder="https://... or /images/landing/news-1.jpg"
                          className="flex-1 min-w-[200px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                        />
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleCoverUpload(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingCover}
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#76AFF7]/60 bg-[#76AFF7]/15 px-3.5 py-2 text-xs font-bold text-[#2477FB] hover:bg-[#76AFF7]/25 cursor-pointer"
                        >
                          <ImagePlus className="h-3.5 w-3.5" />
                          {uploadingCover ? "Uploading..." : "Upload Image"}
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="text-xs font-semibold text-slate-700">
                          Full Article Body
                        </label>
                        <span className="text-[11px] text-slate-400">
                          {seoAnalysis.wordCount} words
                        </span>
                      </div>
                      <textarea
                        rows={11}
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        placeholder="Write the full insight article here..."
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-xs leading-relaxed text-[#132243] focus:border-[#2477FB] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                  {editingPostId ? (
                    <button
                      type="button"
                      onClick={resetComposer}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-[#76AFF7]/10 cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      SEO Score: {seoAnalysis.score}%
                    </span>
                  )}

                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#2477FB] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#1B66E0] disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {saving
                      ? "Saving..."
                      : editingPostId
                        ? "Update Article & SEO"
                        : status === "published"
                          ? "Publish Article"
                          : "Save Draft"}
                  </button>
                </div>
              </div>

              {/* Right 5 Cols: Dedicated SEO Optimization Input Tools */}
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5 h-fit">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#76AFF7]/15 text-[#2477FB]">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-[#132243]">
                        SEO Optimization Tools
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Live search snippet, keyword &amp; meta analyzer
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      seoAnalysis.score >= 80
                        ? "bg-emerald-100 text-emerald-800"
                        : seoAnalysis.score >= 50
                          ? "bg-amber-100 text-amber-800"
                          : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {seoAnalysis.score}% SEO
                  </span>
                </div>

                {/* Live SERP Preview */}
                <div className="rounded-xl border border-slate-200 bg-[#132243]/[0.03] p-4">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Google Search Preview
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-700">
                    <Globe className="h-3 w-3" />
                    <span className="truncate">
                      https://mofinn.com/news-insights/{slug || "article-slug"}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-sm font-semibold text-[#2477FB]">
                    {seoAnalysis.effectiveMetaTitle || "Your SEO Meta Title"}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-slate-600">
                    {seoAnalysis.effectiveMetaDesc ||
                      "Write a compelling meta description between 110 and 160 characters to boost organic search click-through rate."}
                  </p>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      SEO URL Slug
                    </label>
                  </div>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      setSlugLocked(true);
                      setSlug(slugifyTitle(e.target.value));
                    }}
                    placeholder="multi-rail-settlement-guide"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono text-[#132243]/90 focus:border-[#2477FB] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Focus Keyword
                  </label>
                  <input
                    type="text"
                    value={focusKeyword}
                    onChange={(e) => setFocusKeyword(e.target.value)}
                    placeholder="e.g. payment orchestration"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Meta Title
                    </label>
                    <span
                      className={`text-[11px] font-semibold ${
                        metaTitle.length > 65
                          ? "text-rose-600"
                          : metaTitle.length >= 35
                            ? "text-emerald-600"
                            : "text-slate-400"
                      }`}
                    >
                      {metaTitle.length}/60 chars
                    </span>
                  </div>
                  <input
                    type="text"
                    value={metaTitle}
                    onChange={(e) => setMetaTitle(e.target.value)}
                    placeholder="SEO title shown in search results"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Meta Description
                    </label>
                    <span
                      className={`text-[11px] font-semibold ${
                        metaDescription.length > 165
                          ? "text-rose-600"
                          : metaDescription.length >= 100
                            ? "text-emerald-600"
                            : "text-slate-400"
                      }`}
                    >
                      {metaDescription.length}/160 chars
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={metaDescription}
                    onChange={(e) => setMetaDescription(e.target.value)}
                    placeholder="Concise summary optimized for search click-through..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Meta Keywords (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={metaKeywords}
                      onChange={(e) => setMetaKeywords(e.target.value)}
                      placeholder="fintech, cross-border, wallets"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Canonical URL (optional)
                    </label>
                    <input
                      type="text"
                      value={canonicalUrl}
                      onChange={(e) => setCanonicalUrl(e.target.value)}
                      placeholder="https://mofinn.com/news-insights/..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Social OG Title
                    </label>
                    <input
                      type="text"
                      value={ogTitle}
                      onChange={(e) => setOgTitle(e.target.value)}
                      placeholder="Defaults to article title"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Social OG Image URL
                    </label>
                    <input
                      type="text"
                      value={ogImage}
                      onChange={(e) => setOgImage(e.target.value)}
                      placeholder="Defaults to cover image"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Social OG Description
                  </label>
                  <input
                    type="text"
                    value={ogDescription}
                    onChange={(e) => setOgDescription(e.target.value)}
                    placeholder="Defaults to meta description"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={noIndex}
                    onChange={(e) => setNoIndex(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#2477FB]"
                  />
                  Discourage search engines (`noindex`) for private drafts
                </label>

                {/* SEO Checklist */}
                <div className="space-y-1.5 border-t border-slate-100 pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    SEO Checklist
                  </p>
                  {seoAnalysis.checks.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center gap-2 text-[11.5px]"
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          item.passed ? "bg-emerald-500" : "bg-slate-300"
                        }`}
                      />
                      <span
                        className={
                          item.passed
                            ? "font-medium text-[#132243]/90"
                            : "text-slate-400"
                        }
                      >
                        {item.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </form>

            {/* Saved Blog Posts Table */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="border-b border-slate-100 px-5 py-4">
                <h3 className="text-sm font-bold text-[#132243]">
                  All Blog Articles ({bundle.posts.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-[#132243]/[0.03] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Article &amp; Slug</th>
                      <th className="px-4 py-3">Category &amp; Author</th>
                      <th className="px-4 py-3">SEO Focus</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bundle.posts.map((post) => (
                      <tr key={post.id} className="hover:bg-[#76AFF7]/10">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#132243]">
                            {post.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            /news-insights/{post.slug}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-[#2477FB]">
                            {post.category}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {post.authorName} · {post.viewsCount} views
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-[11px] text-slate-600">
                          {post.focusKeyword || "Not configured"}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge status={post.status} />
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => loadPostIntoEditor(post)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-[#76AFF7]/10 cursor-pointer"
                          >
                            <FileEdit className="h-3 w-3" />
                            Edit &amp; SEO
                          </button>
                          {post.status === "published" && (
                            <Link
                              href={`/news-insights/${post.slug}`}
                              target="_blank"
                              className="inline-flex items-center gap-1 rounded-lg border border-[#76AFF7]/60 bg-[#76AFF7]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#2477FB]"
                            >
                              <ExternalLink className="h-3 w-3" />
                              View
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeletePost(post.id)}
                            aria-label="Delete post"
                            className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CHECK & MODERATE REVIEWS */}
        {tab === "reviews" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="relative w-full sm:min-w-[220px] sm:flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={reviewSearch}
                  onChange={(e) => setReviewSearch(e.target.value)}
                  placeholder="Search reviewer, company, or quote..."
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={reviewStatusFilter}
                  onChange={(e) => setReviewStatusFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending Review</option>
                  <option value="approved">Approved Live</option>
                  <option value="rejected">Rejected</option>
                </select>

                <select
                  value={reviewTypeFilter}
                  onChange={(e) => setReviewTypeFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <option value="all">All Review Types</option>
                  <option value="customer_story">Customer Stories</option>
                  <option value="article_review">Article Reviews</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredReviews.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
                  No reviews match your filter.
                </div>
              ) : (
                filteredReviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-[#132243]">
                              {rev.companyName || rev.reviewerName}
                            </h3>
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">
                              <Star className="h-3 w-3 fill-white" />
                              {rev.rating.toFixed(1)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {rev.reviewerName}
                            {rev.roleOrLocation
                              ? ` · ${rev.roleOrLocation}`
                              : ""}{" "}
                            · {rev.displayDate}
                          </p>
                        </div>
                        <StatusBadge status={rev.status} />
                      </div>

                      {rev.blogPost && (
                        <p className="rounded-lg bg-[#76AFF7]/15 px-3 py-1.5 text-[11px] font-medium text-[#2477FB]">
                          Article: {rev.blogPost.title}
                        </p>
                      )}

                      <p className="text-xs leading-relaxed text-slate-700">
                        {rev.quote}
                      </p>
                    </div>

                    <div className="space-y-3 border-t border-slate-100 pt-3">
                      <input
                        type="text"
                        value={noteDrafts[rev.id] ?? rev.bloggerNote ?? ""}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({
                            ...prev,
                            [rev.id]: e.target.value,
                          }))
                        }
                        placeholder="Add editorial check note..."
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#132243]/90 focus:border-[#2477FB] focus:outline-none"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {rev.reviewType.replace(/_/g, " ")}
                        </span>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handleModerateReview(rev, "approved")
                            }
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Approve &amp; Publish
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleModerateReview(rev, "rejected")
                            }
                            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
