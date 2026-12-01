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
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      {/* Dark Royal Navy Header Band */}
      <div
        className="relative overflow-hidden text-white"
        style={{
          background:
            "radial-gradient(circle at 75% 20%, rgba(25, 198, 255, 0.22) 0%, transparent 45%), linear-gradient(155deg, #040328 0%, #09138A 55%, #061A6D 100%)",
        }}
      >
        <Navbar onNavigateSection={handleNavigate} />

        <div className="mx-auto w-[80%] pt-10 pb-16 sm:pt-14 sm:pb-20">
          {eyebrow && (
            <span className="inline-block rounded-full border border-cyan-300/35 bg-white/10 px-4 py-1 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              {eyebrow}
            </span>
          )}
          <h1 className="mt-4 max-w-4xl text-[34px] font-bold leading-[1.12] tracking-tight text-white sm:text-[50px]">
            {heroTitle}
          </h1>
          {heroSubtitle && (
            <p className="mt-4 max-w-2xl text-[15px] leading-[1.68] text-slate-200 sm:text-[17px]">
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
