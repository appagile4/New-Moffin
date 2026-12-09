"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Calendar, CheckCircle2, Clock, Star, Tag } from "lucide-react";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import { FieldErrorText } from "@/components/ui/FieldErrorText";
import {
  FORM_LIMITS,
  hasErrors,
  validateName,
  validateOptionalText,
  validateRequiredText,
  validateReviewForm,
  type FieldErrors,
  type ReviewField,
} from "@/lib/formValidation";
import {
  fetchPublicBlogBySlug,
  submitWebsiteReview,
  subscribePublicWebsiteRealtime,
} from "@/lib/publicWebsiteApi";
import type { BlogPostRecord } from "@/types/website";

export default function BlogDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug || "");

  const [post, setPost] = useState<BlogPostRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reader Review Form
  const [reviewerName, setReviewerName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [rating, setRating] = useState(5);
  const [quote, setQuote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reviewNotice, setReviewNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<ReviewField>>({});

  const clearFieldError = (field: ReviewField) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const validateSingleField = (field: ReviewField) => {
    let err: string | undefined;
    if (field === "reviewerName") err = validateName(reviewerName, "Your name");
    else if (field === "companyName") {
      err = validateOptionalText(companyName, "Organization", FORM_LIMITS.companyMin, FORM_LIMITS.companyMax);
    } else if (field === "quote") {
      err = validateRequiredText(quote, "Review comment", FORM_LIMITS.quoteMin, FORM_LIMITS.quoteMax);
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const loadArticle = useCallback(() => {
    if (!slug) return;
    fetchPublicBlogBySlug(slug)
      .then((res) => {
        setPost(res.post);
        setErrorMsg(null);
        if (typeof document !== "undefined" && res.post) {
          document.title = res.post.metaTitle || `${res.post.title} | Mofinn`;
        }
      })
      .catch((err) => {
        setErrorMsg(
          err instanceof Error ? err.message : "Article not found."
        );
      })
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    loadArticle();
    const unsub = subscribePublicWebsiteRealtime((event) => {
      if (event === "website:blog_updated" || event === "website:review_updated") {
        loadArticle();
      }
    });
    return unsub;
  }, [loadArticle]);

  const handleSubmitArticleReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!post) return;
    const errors = validateReviewForm({
      reviewerName,
      companyName,
      rating,
      quote,
    });
    if (hasErrors(errors)) {
      setFieldErrors(errors);
      setReviewNotice({
        tone: "error",
        text: "Please correct the highlighted fields below.",
      });
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    setReviewNotice(null);
    try {
      await submitWebsiteReview({
        reviewerName: reviewerName.trim(),
        companyName: companyName.trim() || reviewerName.trim(),
        rating,
        quote: quote.trim(),
        reviewType: "article_review",
        blogPostId: post.id,
      });
      setReviewerName("");
      setCompanyName("");
      setQuote("");
      setReviewNotice({
        tone: "success",
        text: "Review submitted! Our editorial team checks and approves reader reviews from the Blogger & SuperAdmin console.",
      });
    } catch (err) {
      setReviewNotice({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not submit review.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicPageShell
      eyebrow={post?.category || "Mofinn News & Insights"}
      heroTitle={post?.title || "Article Reader"}
      heroSubtitle={post?.excerpt || "Insights & Research from Mofinn Editorial"}
    >
      <section className="landing-container py-12 sm:py-16">
        <Link
          href="/news-insights"
          className="inline-flex items-center gap-2 text-xs font-bold text-[#3529FF] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All News &amp; Insights
        </Link>

        {loading ? (
          <div className="mt-8 h-96 animate-pulse rounded-2xl bg-slate-100" />
        ) : errorMsg || !post ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-8 sm:p-10 text-center">
            <p className="text-base font-bold text-slate-900">
              {errorMsg || "Article not available"}
            </p>
            <Link
              href="/news-insights"
              className="mt-4 inline-block rounded-xl bg-[#3529FF] px-5 py-2.5 text-xs font-bold text-white"
            >
              Browse All Insights
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
            {/* Article Content */}
            <article className="space-y-6 lg:col-span-8">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 aspect-[16/9]">
                <img
                  src={post.coverImage || "/images/landing/news-1.jpg"}
                  alt={post.title}
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 sm:gap-4 border-b border-slate-200 pb-4 text-xs text-slate-500">
                <span className="font-bold text-slate-900">
                  By {post.authorName}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {post.publishedAt
                    ? new Date(post.publishedAt).toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })
                    : "Featured"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {post.readTime}
                </span>
                {post.focusKeyword && (
                  <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2.5 py-0.5 font-semibold text-[#2621F3]">
                    <Tag className="h-3 w-3" />
                    {post.focusKeyword}
                  </span>
                )}
              </div>

              <div className="space-y-4 whitespace-pre-line text-[14.5px] sm:text-[15.5px] leading-[1.8] text-slate-700 break-words">
                {post.content}
              </div>

              {/* Approved Reader Reviews */}
              <div className="border-t border-slate-200 pt-8 space-y-4">
                <h2 className="text-xl font-bold text-slate-900">
                  Reader Reviews ({post.reviews?.length ?? 0})
                </h2>

                {(post.reviews ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Be the first to share a review on this article.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {(post.reviews ?? []).map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {rev.reviewerName}
                            {rev.companyName ? ` · ${rev.companyName}` : ""}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">
                            <Star className="h-3 w-3 fill-white" />
                            {rev.rating.toFixed(1)}
                          </span>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-600">
                          {rev.quote}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </article>

            {/* Right Sidebar: Article Review Submission & CTA */}
            <aside className="space-y-6 lg:col-span-4">
              <form
                noValidate
                onSubmit={(e) => void handleSubmitArticleReview(e)}
                className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4"
              >
                <h3 className="text-base font-bold text-slate-900">
                  Review This Article
                </h3>
                <p className="text-xs text-slate-500">
                  Submitted feedback is reviewed by our editorial writers inside
                  the Blogger Dashboard.
                </p>

                {reviewNotice && (
                  <div
                    role={reviewNotice.tone === "error" ? "alert" : "status"}
                    className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                      reviewNotice.tone === "error"
                        ? "border border-rose-200 bg-rose-50 text-rose-700"
                        : "bg-indigo-50 text-indigo-900"
                    }`}
                  >
                    {reviewNotice.tone === "success" && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600 mt-0.5" />
                    )}
                    <span>{reviewNotice.text}</span>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FORM_LIMITS.nameMax}
                    value={reviewerName}
                    onChange={(e) => {
                      setReviewerName(e.target.value);
                      clearFieldError("reviewerName");
                    }}
                    onBlur={() => validateSingleField("reviewerName")}
                    aria-invalid={Boolean(fieldErrors.reviewerName)}
                    placeholder="Alex Morgan"
                    className={`w-full rounded-xl border px-3 py-2 text-xs text-slate-900 focus:outline-none ${
                      fieldErrors.reviewerName
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-slate-200 focus:border-[#3529FF]"
                    }`}
                  />
                  <FieldErrorText message={fieldErrors.reviewerName} />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Organization (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={FORM_LIMITS.companyMax}
                    value={companyName}
                    onChange={(e) => {
                      setCompanyName(e.target.value);
                      clearFieldError("companyName");
                    }}
                    onBlur={() => validateSingleField("companyName")}
                    aria-invalid={Boolean(fieldErrors.companyName)}
                    placeholder="PayGrid Corp"
                    className={`w-full rounded-xl border px-3 py-2 text-xs text-slate-900 focus:outline-none ${
                      fieldErrors.companyName
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-slate-200 focus:border-[#3529FF]"
                    }`}
                  />
                  <FieldErrorText message={fieldErrors.companyName} />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Rating
                  </label>
                  <select
                    value={rating}
                    onChange={(e) => setRating(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    <option value={5}>5.0 Stars</option>
                    <option value={4.5}>4.5 Stars</option>
                    <option value={4}>4.0 Stars</option>
                    <option value={3}>3.0 Stars</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Your Review / Comment *
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={FORM_LIMITS.quoteMin}
                    maxLength={FORM_LIMITS.quoteMax}
                    value={quote}
                    onChange={(e) => {
                      setQuote(e.target.value);
                      clearFieldError("quote");
                    }}
                    onBlur={() => validateSingleField("quote")}
                    aria-invalid={Boolean(fieldErrors.quote)}
                    placeholder="Share your takeaway (min 10 characters)..."
                    className={`w-full rounded-xl border px-3 py-2 text-xs text-slate-900 focus:outline-none ${
                      fieldErrors.quote
                        ? "border-rose-400 focus:border-rose-500"
                        : "border-slate-200 focus:border-[#3529FF]"
                    }`}
                  />
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="min-h-[16px] flex-1">
                      <FieldErrorText message={fieldErrors.quote} />
                    </div>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {quote.trim().length}/{FORM_LIMITS.quoteMax}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#3529FF] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#493EFF] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? "Submitting..." : "Submit Article Review"}
                </button>
              </form>

              <div className="rounded-2xl bg-[#050507] p-6 text-white space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-cyan-400">
                  Mofinn Solutions
                </p>
                <h4 className="text-lg font-bold">
                  Ready to modernize your global payments?
                </h4>
                <p className="text-xs text-slate-400">
                  Explore our 260+ payment methods, wallets, and orchestration
                  APIs.
                </p>
                <Link
                  href="/contact"
                  className="mt-2 inline-block rounded-lg bg-[#3529FF] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#493EFF]"
                >
                  Talk to an Expert
                </Link>
              </div>
            </aside>
          </div>
        )}
      </section>
    </PublicPageShell>
  );
}
