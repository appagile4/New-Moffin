"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { NAV_LINKS } from "@/data/landingData";
import { MofinnLogo } from "@/components/landing/MofinnLogo";

interface NavbarProps {
  onNavigateSection: (sectionId: string) => void;
}

export function Navbar({ onNavigateSection }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavClick = (href: string) => {
    setMobileOpen(false);
    onNavigateSection(href.replace(/^#/, ""));
  };

  return (
    <header className="relative z-30 w-full">
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-[clamp(1rem,3.5vw,3rem)] py-[clamp(0.75rem,2vh,1.25rem)]">
        <Link href="/" className="shrink-0 focus:outline-none">
          <MofinnLogo light showSubline />
        </Link>

        <nav
          className="hidden md:flex items-center gap-[clamp(1rem,2.4vw,2.75rem)]"
          aria-label="Primary Navigation"
        >
          {NAV_LINKS.map((item) => (
            <button
              key={item.href}
              type="button"
              onClick={() => handleNavClick(item.href)}
              className="whitespace-nowrap text-[clamp(0.78rem,1.05vw,0.92rem)] font-medium text-white/90 transition-colors hover:text-cyan-300 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="hidden md:flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={() => handleNavClick("#contact")}
            className="whitespace-nowrap rounded-sm bg-[#3529FF] px-[clamp(0.9rem,1.6vw,1.5rem)] py-[clamp(0.55rem,1.2vh,0.75rem)] text-[clamp(0.66rem,0.85vw,0.75rem)] font-bold uppercase tracking-[0.07em] lg:tracking-[0.08em] text-white shadow-[0_10px_28px_rgba(53,41,255,0.45)] transition-all hover:bg-[#493EFF] hover:shadow-[0_12px_32px_rgba(53,41,255,0.65)] cursor-pointer"
          >
            LET&apos;S GROW TOGETHER
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20 md:hidden cursor-pointer"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="mx-4 mb-2 rounded-xl border border-white/15 bg-[#070B4E]/95 p-4 shadow-xl backdrop-blur-md sm:mx-8 md:hidden">
          <nav className="flex flex-col gap-1.5" aria-label="Mobile Navigation">
            {NAV_LINKS.map((item) => (
              <button
                key={item.href}
                type="button"
                onClick={() => handleNavClick(item.href)}
                className="flex min-h-[44px] items-center rounded-lg px-2 text-left text-sm font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-cyan-300 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNavClick("#contact")}
              className="mt-2 flex min-h-[44px] items-center justify-center rounded-md bg-[#3529FF] px-4 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#493EFF] cursor-pointer"
            >
              LET&apos;S GROW TOGETHER
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
