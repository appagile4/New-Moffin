"use client";

import { ArrowRight, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { NEWS_INSIGHTS, type NewsArticleItem } from "@/data/landingData";
import {
  fetchPublicWebsiteBundle,
  subscribePublicWebsiteRealtime,
} from "@/lib/publicWebsiteApi";

interface NewsInsightsSectionProps {
  onNavigateContact: () => void;
}

interface LandingBlogCardItem extends NewsArticleItem {
  slug?: string;
}

export function NewsInsightsSection({
  onNavigateContact,
}: NewsInsightsSectionProps) {
  const [articles, setArticles] =
    useState<LandingBlogCardItem[]>(NEWS_INSIGHTS);
  const [activeArticle, setActiveArticle] =
    useState<LandingBlogCardItem | null>(null);

  const loadArticles = useCallback(() => {
    fetchPublicWebsiteBundle()
      .then((bundle) => {
        if (bundle.blogs && bundle.blogs.length > 0) {
          setArticles(
            bundle.blogs.slice(0, 3).map((post) => ({
              id: post.id,
              slug: post.slug,
              author: post.authorName || undefined,
              date: post.publishedAt
                ? new Date(post.publishedAt).toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })
                : new Date(post.createdAt).toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  }),
              title: post.title,
              excerpt: post.excerpt || post.title,
              fullText: post.content || post.excerpt || post.title,
              image: post.coverImage || "/images/landing/news-1.jpg",
            }))
          );
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadArticles();
    const unsub = subscribePublicWebsiteRealtime((event) => {
      if (event === "website:blog_updated") {
        loadArticles();
      }
    });
    return unsub;
  }, [loadArticles]);

  return (
    <section id="news" className="bg-white pt-[clamp(1.25rem,3vh,2rem)] pb-[clamp(2.5rem,6.5vh,5.5rem)]">
      <div className="landing-container">
        {/* Heading Row */}
        <div className="mb-[clamp(1.75rem,4vh,3rem)] flex flex-col justify-between gap-4 sm:flex-row sm:items-center sm:gap-6">
          <div className="max-w-xl">
            <h2 className="fluid-section-title font-bold tracking-tight text-[#0A0E1A]">
              News &amp; Insights
            </h2>
            <p className="mt-2.5 text-[13.5px] leading-[1.65] text-slate-500">
              In the experience economy, every payment is a moment that shapes
              how customers feel. Mofinn helps merchants deliver seamless,
              secure payment experiences that drive loyalty and growth.
            </p>
          </div>

          <div className="shrink-0">
            <Link
              href="/news-insights"
              className="inline-flex items-center gap-3.5 rounded-sm bg-[#3529FF] px-6 sm:px-7 py-3.5 text-xs font-bold uppercase tracking-[0.08em] text-white shadow-[0_10px_24px_rgba(53,41,255,0.32)] transition-all hover:bg-[#493EFF]"
            >
              <span>VIEW ALL</span>
              <span className="text-xs text-white">▶</span>
            </Link>
          </div>
        </div>

        {/* 3-Column Articles Grid */}
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
          {articles.map((article) => (
            <article
              key={article.id}
              className="group flex flex-col justify-between"
            >
              <div>
                {article.slug ? (
                  <Link
                    href={`/news-insights/${article.slug}`}
                    className="block w-full overflow-hidden rounded-lg bg-slate-100 aspect-[16/10]"
                  >
                    <img
                      src={article.image}
                      alt={article.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveArticle(article)}
                    className="block w-full overflow-hidden rounded-lg bg-slate-100 aspect-[16/10] cursor-pointer"
                  >
                    <img
                      src={article.image}
                      alt={article.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </button>
                )}

                <div className="mt-3.5 flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="font-medium">
                    {article.author ? article.author : ""}
                  </span>
                  <span
                    className={
                      article.author
                        ? "text-slate-500"
                        : "w-full text-left text-slate-500"
                    }
                  >
                    {article.date}
                  </span>
                </div>

                <h3 className="mt-3 text-[17.5px] font-bold leading-[1.35] text-[#0A0E1A]">
                  {article.title}
                </h3>

                <p className="mt-3 text-[13px] leading-[1.6] text-slate-500">
                  {article.excerpt}
                </p>
              </div>

              {article.slug ? (
                <Link
                  href={`/news-insights/${article.slug}`}
                  className="mt-4 inline-flex w-fit items-center gap-1 text-[13px] font-semibold text-[#3529FF] transition-colors hover:text-[#2319CC]"
                >
                  <span>Read More...</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveArticle(article)}
                  className="mt-4 inline-flex w-fit items-center gap-1 text-[13px] font-semibold text-[#3529FF] transition-colors hover:text-[#2319CC] cursor-pointer"
                >
                  <span>Read More...</span>
                </button>
              )}
            </article>
          ))}
        </div>
      </div>

      {/* Fallback Article Reader Modal */}
      {activeArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="relative aspect-[16/9] w-full bg-slate-100">
              <img
                src={activeArticle.image}
                alt={activeArticle.title}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                aria-label="Close article"
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{activeArticle.author || "Mofinn Research"}</span>
                <span>{activeArticle.date}</span>
              </div>
              <h3 className="mt-2 text-lg font-bold text-slate-900">
                {activeArticle.title}
              </h3>
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                {activeArticle.fullText}
              </p>
              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setActiveArticle(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveArticle(null);
                    onNavigateContact();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3529FF] px-4 py-2 text-xs font-bold text-white hover:bg-[#493EFF] cursor-pointer"
                >
                  <span>Speak with an Expert</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
