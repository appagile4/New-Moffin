"use client";

import { ChevronLeft, ChevronRight, MessageSquarePlus, Star, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CUSTOMER_STORIES, type CustomerStoryItem } from "@/data/landingData";
import { FourPointStar, OrbitRings } from "@/components/landing/OrbitRings";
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
  fetchPublicWebsiteBundle,
  submitWebsiteReview,
  subscribePublicWebsiteRealtime,
} from "@/lib/publicWebsiteApi";

const STORY_LOOPS = [0, 1, 2] as const;

export function CustomerStoriesSection() {
  const trackRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);
  const manualPauseTimerRef = useRef<number | null>(null);

  const [stories, setStories] = useState<CustomerStoryItem[]>(CUSTOMER_STORIES);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewerName, setReviewerName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [roleOrLocation, setRoleOrLocation] = useState("");
  const [rating, setRating] = useState(5);
  const [quote, setQuote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{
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
      err = validateOptionalText(companyName, "Company name", FORM_LIMITS.companyMin, FORM_LIMITS.companyMax);
    } else if (field === "roleOrLocation") {
      err = validateOptionalText(roleOrLocation, "Role or region", 2, FORM_LIMITS.roleMax);
    } else if (field === "quote") {
      err = validateRequiredText(quote, "Review comment", FORM_LIMITS.quoteMin, FORM_LIMITS.quoteMax);
    }
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  };

  const syncReviews = useCallback(() => {
    fetchPublicWebsiteBundle()
      .then((bundle) => {
        if (bundle.reviews && bundle.reviews.length > 0) {
          setStories(
            bundle.reviews.map((r) => ({
              id: r.id,
              brand: r.companyName || r.reviewerName,
              rating: `${r.rating.toFixed(1)} +`,
              quote: r.quote,
              date:
                r.displayDate ||
                new Date(r.createdAt).toLocaleDateString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                }),
            }))
          );
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    syncReviews();
    const unsub = subscribePublicWebsiteRealtime((event) => {
      if (event === "website:review_updated") {
        syncReviews();
      }
    });
    return unsub;
  }, [syncReviews]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    let frameId = 0;
    let lastTime = performance.now();
    let carry = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      if (!pausedRef.current && track.scrollWidth > track.clientWidth) {
        const singleSetWidth = track.scrollWidth / STORY_LOOPS.length;
        carry += 48 * dt;
        if (carry >= 1) {
          const step = Math.floor(carry);
          carry -= step;
          track.scrollLeft += step;
          if (singleSetWidth > 0 && track.scrollLeft >= singleSetWidth) {
            track.scrollLeft -= singleSetWidth;
          }
        }
      }

      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frameId);
      if (manualPauseTimerRef.current !== null) {
        window.clearTimeout(manualPauseTimerRef.current);
      }
    };
  }, [stories]);

  const slideBy = (delta: number) => {
    const track = trackRef.current;
    if (!track) return;

    const singleSetWidth = track.scrollWidth / STORY_LOOPS.length;
    if (delta < 0 && singleSetWidth > 0 && track.scrollLeft < Math.abs(delta)) {
      track.scrollLeft += singleSetWidth;
    }

    pausedRef.current = true;
    if (manualPauseTimerRef.current !== null) {
      window.clearTimeout(manualPauseTimerRef.current);
    }
    manualPauseTimerRef.current = window.setTimeout(() => {
      pausedRef.current = false;
    }, 2400);

    track.scrollBy({ left: delta, behavior: "smooth" });
  };

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errors = validateReviewForm({
      reviewerName,
      companyName,
      roleOrLocation,
      rating,
      quote,
    });
    if (hasErrors(errors)) {
      setFieldErrors(errors);
      setReviewFeedback({
        tone: "error",
        text: "Please correct the highlighted fields below.",
      });
      return;
    }

    setFieldErrors({});
    setReviewFeedback(null);
    setSubmitting(true);
    try {
      await submitWebsiteReview({
        reviewerName: reviewerName.trim(),
        companyName: companyName.trim() || reviewerName.trim(),
        roleOrLocation: roleOrLocation.trim(),
        rating,
        quote: quote.trim(),
        reviewType: "customer_story",
      });
      setReviewerName("");
      setCompanyName("");
      setRoleOrLocation("");
      setRating(5);
      setQuote("");
      setReviewFeedback({
        tone: "success",
        text: "Thank you! Your business review was submitted to our Editorial & Admin review queue.",
      });
    } catch (err) {
      setReviewFeedback({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not submit your review right now.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="relative overflow-hidden bg-[#050507] py-[clamp(2.5rem,6.5vh,5.5rem)] text-white">
      <OrbitRings
        stroke="rgba(53, 41, 255, 0.28)"
        className="pointer-events-none absolute -right-24 bottom-0 h-[clamp(240px,42vmin,430px)] w-[clamp(240px,42vmin,430px)]"
      />
      <FourPointStar
        size={14}
        color="#3529FF"
        className="pointer-events-none absolute right-[24%] top-28"
      />
      <FourPointStar
        size={10}
        color="#2621F3"
        className="pointer-events-none absolute right-[40%] bottom-10"
      />

      {/* Heading Split aligned with page grid */}
      <div className="landing-container relative z-10">
        <div className="mb-[clamp(1.75rem,4.5vh,3.5rem)] flex flex-col justify-between gap-5 sm:gap-6 md:flex-row md:items-end">
          <h2 className="fluid-section-title font-bold tracking-tight text-white">
            Customer Stories with
            <br />
            their business Journey
          </h2>

          <div className="flex flex-col items-start gap-4 md:items-end">
            <p className="fluid-body-lead max-w-lg text-slate-400">
              In the experience economy, every payment is a moment that shapes
              how customers feel. Mofinn helps merchants deliver seamless,
              secure payment experiences that drive loyalty and growth.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setReviewFeedback(null);
                  setReviewOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/10 px-3.5 py-2 text-xs font-semibold text-cyan-300 transition-colors hover:bg-cyan-400/20 cursor-pointer"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                Share Review
              </button>
              <button
                type="button"
                onClick={() => slideBy(-340)}
                aria-label="Previous customer stories"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-300 transition-colors hover:border-white/30 hover:bg-white/10 cursor-pointer"
              >
                <ChevronLeft className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={() => slideBy(340)}
                aria-label="Next customer stories"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-300 transition-colors hover:border-white/30 hover:bg-white/10 cursor-pointer"
              >
                <ChevronRight className="h-4.5 w-4.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 100% Full-Width Seamless Auto-Scrolling Cards Track with Edge Fade */}
      <div
        ref={trackRef}
        onMouseEnter={() => {
          pausedRef.current = true;
        }}
        onMouseLeave={() => {
          pausedRef.current = false;
        }}
        onFocusCapture={() => {
          pausedRef.current = true;
        }}
        onBlurCapture={() => {
          pausedRef.current = false;
        }}
        className="relative z-10 flex w-full overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,transparent_0%,black_3%,black_97%,transparent_100%)] sm:[mask-image:linear-gradient(to_right,transparent_0%,black_8%,black_92%,transparent_100%)]"
      >
        {STORY_LOOPS.map((loopIdx) => (
          <div
            key={loopIdx}
            aria-hidden={loopIdx > 0}
            className="flex shrink-0 gap-4 sm:gap-6 pr-4 sm:pr-6"
          >
            {stories.map((story) => (
              <article
                key={`${loopIdx}-${story.id}`}
                className="flex w-[clamp(245px,min(78vw,60vh),430px)] shrink-0 flex-col justify-between rounded-xl border border-white/10 bg-[#121316]/90 p-[clamp(1.1rem,2.6vw,1.75rem)]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-serif text-[clamp(1.2rem,2.1vw,1.62rem)] font-bold tracking-tight text-white/85">
                      {story.brand}
                    </span>

                    <span className="shrink-0 inline-flex items-center gap-1.5 rounded bg-[#22C55E] px-2.5 sm:px-3 py-1 text-xs font-bold text-white">
                      <Star className="h-3.5 w-3.5 fill-white text-white" />
                      {story.rating}
                    </span>
                  </div>

                  <p className="mt-5 sm:mt-6 text-[14px] leading-[1.68] text-slate-300 sm:text-[15px]">
                    {story.quote}
                  </p>
                </div>

                <p className="mt-6 sm:mt-7 text-right text-xs font-medium text-slate-400">
                  {story.date}
                </p>
              </article>
            ))}
          </div>
        ))}
      </div>

      {/* Customer Review Submission Modal */}
      {reviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form
            noValidate
            onSubmit={(e) => void handleReviewSubmit(e)}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#0E1018] p-5 sm:p-6 text-white shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">
                  Share Your Mofinn Experience
                </h3>
                <p className="text-xs text-slate-400">
                  Reviews are verified by our editorial team before appearing on
                  the showcase carousel.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {reviewFeedback && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                  reviewFeedback.tone === "success"
                    ? "border border-emerald-500/35 bg-emerald-500/15 text-emerald-200"
                    : "border border-rose-500/35 bg-rose-500/15 text-rose-200"
                }`}
              >
                {reviewFeedback.text}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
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
                  placeholder="Alex Mercer"
                  className={`w-full rounded-xl border bg-white/5 px-3 py-2 text-xs text-white focus:outline-none ${
                    fieldErrors.reviewerName
                      ? "border-rose-400 focus:border-rose-400"
                      : "border-white/15 focus:border-cyan-400"
                  }`}
                />
                <FieldErrorText dark message={fieldErrors.reviewerName} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Company / Brand Name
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
                  placeholder="Acme Commerce"
                  className={`w-full rounded-xl border bg-white/5 px-3 py-2 text-xs text-white focus:outline-none ${
                    fieldErrors.companyName
                      ? "border-rose-400 focus:border-rose-400"
                      : "border-white/15 focus:border-cyan-400"
                  }`}
                />
                <FieldErrorText dark message={fieldErrors.companyName} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Role or Region
                </label>
                <input
                  type="text"
                  maxLength={FORM_LIMITS.roleMax}
                  value={roleOrLocation}
                  onChange={(e) => {
                    setRoleOrLocation(e.target.value);
                    clearFieldError("roleOrLocation");
                  }}
                  onBlur={() => validateSingleField("roleOrLocation")}
                  aria-invalid={Boolean(fieldErrors.roleOrLocation)}
                  placeholder="Head of Treasury, UAE"
                  className={`w-full rounded-xl border bg-white/5 px-3 py-2 text-xs text-white focus:outline-none ${
                    fieldErrors.roleOrLocation
                      ? "border-rose-400 focus:border-rose-400"
                      : "border-white/15 focus:border-cyan-400"
                  }`}
                />
                <FieldErrorText dark message={fieldErrors.roleOrLocation} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Rating (1–5)
                </label>
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-[#161822] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                >
                  <option value={5}>5.0 Stars</option>
                  <option value={4.9}>4.9 Stars</option>
                  <option value={4.8}>4.8 Stars</option>
                  <option value={4.5}>4.5 Stars</option>
                  <option value={4}>4.0 Stars</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Your Review *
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
                placeholder="Share how Mofinn improved your checkout conversion or settlement speed (min 10 characters)..."
                className={`w-full rounded-xl border bg-white/5 px-3 py-2 text-xs text-white focus:outline-none ${
                  fieldErrors.quote
                    ? "border-rose-400 focus:border-rose-400"
                    : "border-white/15 focus:border-cyan-400"
                }`}
              />
              <div className="mt-1 flex items-center justify-between gap-2">
                <div className="min-h-[16px] flex-1">
                  <FieldErrorText dark message={fieldErrors.quote} />
                </div>
                <span className="text-[10px] text-slate-400 tabular-nums">
                  {quote.trim().length}/{FORM_LIMITS.quoteMax}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-[#3529FF] px-5 py-2 text-xs font-bold text-white hover:bg-[#493EFF] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? "Submitting..." : "Submit Review"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
