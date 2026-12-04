"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { Navbar } from "@/components/landing/Navbar";

interface PublicPageShellProps {
  children: ReactNode;
  heroTitle: string;
  heroSubtitle?: string;
  eyebrow?: string;
}

export function PublicPageShell({
  children,
  heroTitle,
  heroSubtitle,
  eyebrow,
}: PublicPageShellProps) {
  const router = useRouter();

  const handleNavigate = (sectionId: string) => {
    router.push(`/#${sectionId}`);
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-white text-slate-900">
      {/* Dark Royal Navy Header Band */}
      <div
        className="relative overflow-hidden text-white"
        style={{
          background:
            "radial-gradient(circle at 75% 20%, rgba(25, 198, 255, 0.22) 0%, transparent 45%), linear-gradient(155deg, #040328 0%, #09138A 55%, #061A6D 100%)",
        }}
      >
        <Navbar onNavigateSection={handleNavigate} />

        <div className="landing-container pt-[clamp(1.25rem,3.5vh,3.25rem)] pb-[clamp(2rem,5.5vh,4.5rem)]">
          {eyebrow && (
            <span className="inline-block rounded-full border border-cyan-300/35 bg-white/10 px-3.5 py-1 text-[10.5px] sm:px-4 sm:text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              {eyebrow}
            </span>
          )}
          <h1 className="fluid-page-title mt-3.5 sm:mt-4 max-w-4xl font-bold tracking-tight text-white">
            {heroTitle}
          </h1>
          {heroSubtitle && (
            <p className="fluid-body-lead mt-3 sm:mt-4 max-w-2xl text-slate-200">
              {heroSubtitle}
            </p>
          )}
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Dynamic Connected Footer */}
      <LandingFooter onNavigateSection={handleNavigate} />
    </div>
  );
}
