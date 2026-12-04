"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, PenTool, Search } from "lucide-react";
import { PublicPageShell } from "@/components/landing/PublicPageShell";
import { NEWS_INSIGHTS } from "@/data/landingData";
import {
  fetchPublicBlogs,
  subscribePublicWebsiteRealtime,
} from "@/lib/publicWebsiteApi";
import type { BlogPostRecord } from "@/types/website";

export default function NewsInsightsPage() {
  const [blogs, setBlogs] = useState<BlogPostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");

  const loadBlogs = useCallback(() => {
    fetchPublicBlogs()
      .then((res) => {
        if (res.blogs && res.blogs.length > 0) {
          setBlogs(res.blogs);
        } else {
          setBlogs(
            NEWS_INSIGHTS.map((n, idx) => ({
              id: n.id,
              authorName: n.author || "Mofinn Editorial",
              title: n.title,
              slug: `insight-${idx + 1}`,
              category: "Payments",
              excerpt: n.excerpt,
              content: n.fullText,
              coverImage: n.image,
              readTime: "4 min read",
              status: "published",
              publishedAt: null,
              metaTitle: n.title,
              metaDescription: n.excerpt,
              focusKeyword: "",
              metaKeywords: "",
              canonicalUrl: "",
              ogTitle: "",
              ogDescription: "",
              ogImage: "",
              noIndex: false,
              viewsCount: 0,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            }))
          );
        }
      })
      .catch(() => {
        setBlogs([]);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadBlogs();
    const unsub = subscribePublicWebsiteRealtime((event) => {
      if (event === "website:blog_updated") {
        loadBlogs();
      }
    });
    return unsub;
  }, [loadBlogs]);

  const categories = useMemo(() => {
    const set = new Set<string>(["All"]);
    for (const post of blogs) {
      if (post.category) set.add(post.category);
    }
    return Array.from(set);
  }, [blogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return blogs.filter((post) => {
      if (category !== "All" && post.category !== category) return false;
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        post.excerpt.toLowerCase().includes(q) ||
        post.focusKeyword.toLowerCase().includes(q) ||
        post.authorName.toLowerCase().includes(q)
      );
    });
  }, [blogs, category, search]);

  return (
    <PublicPageShell
      eyebrow="Our Business · Editorial & Research"
      heroTitle="News & Insights"
      heroSubtitle="Market analysis, payment orchestration strategies, regulatory insights, and product releases from Mofinn Editorial."
    >
      <section className="landing-container py-12 sm:py-16 space-y-8 sm:space-y-10">
        {/* Filter & Writer Portal Strip */}
        <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3.5 sm:px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  category === cat
                    ? "bg-[#3529FF] text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search articles..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#3529FF] focus:outline-none"
              />
            </div>
            <Link
              href="/blogger-login"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-[#2621F3] hover:bg-indigo-100"
            >
              <PenTool className="h-3.5 w-3.5" />
              Blogger Studio
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-80 animate-pulse rounded-2xl bg-slate-100"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 sm:p-12 text-center text-sm text-slate-500">
            No published articles matched your search.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
            {filtered.map((post) => (
              <article
                key={post.id}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-transform duration-300 hover:-translate-y-1"
              >
                <div>
                  <Link
                    href={`/news-insights/${post.slug}`}
                    className="block aspect-[16/10] w-full overflow-hidden bg-slate-100"
                  >
                    <img
                      src={post.coverImage || "/images/landing/news-1.jpg"}
                      alt={post.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </Link>
                  <div className="p-6">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="rounded bg-indigo-50 px-2.5 py-0.5 font-semibold text-[#2621F3]">
                        {post.category}
                      </span>
                      <span>
                        {post.publishedAt
                          ? new Date(post.publishedAt).toLocaleDateString(
                              "en-GB",
                              {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              }
                            )
                          : post.readTime}
                      </span>
                    </div>
                    <h2 className="mt-3 text-lg font-bold leading-snug text-[#0A0E1A]">
                      <Link
                        href={`/news-insights/${post.slug}`}
                        className="hover:text-[#2621F3]"
                      >
                        {post.title}
                      </Link>
                    </h2>
                    <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-slate-600">
                      {post.excerpt}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4 text-xs">
                  <span className="font-medium text-slate-500">
                    By {post.authorName}
                  </span>
                  <Link
                    href={`/news-insights/${post.slug}`}
                    className="inline-flex items-center gap-1 font-bold text-[#3529FF] hover:underline"
                  >
                    Read Article <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </PublicPageShell>
  );
}
