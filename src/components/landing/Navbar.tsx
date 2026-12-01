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
      <div className="flex w-full items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Link href="/" className="focus:outline-none">
          <MofinnLogo light showSubline />
        </Link>

        <nav
          className="hidden md:flex items-center gap-8 lg:gap-11"
          aria-label="Primary Navigation"
        >
          {NAV_LINKS.map((item) => (
            <button
              key={item.href}
              type="button"
              onClick={() => handleNavClick(item.href)}
              className="text-[14.5px] font-medium text-white/90 transition-colors hover:text-cyan-300 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleNavClick("#contact")}
            className="rounded-sm bg-[#3529FF] px-6 py-3 text-[12px] font-bold uppercase tracking-[0.08em] text-white shadow-[0_10px_28px_rgba(53,41,255,0.45)] transition-all hover:bg-[#493EFF] hover:shadow-[0_12px_32px_rgba(53,41,255,0.65)] cursor-pointer"
          >
            LET&apos;S GROW TOGETHER
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white md:hidden"
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="mx-5 rounded-xl border border-white/15 bg-[#070B4E]/95 p-4 backdrop-blur-md md:hidden">
          <div className="flex flex-col gap-3">
            {NAV_LINKS.map((item) => (
              <button
                key={item.href}
                type="button"
                onClick={() => handleNavClick(item.href)}
                className="text-left text-sm font-medium text-white/90 hover:text-cyan-300 py-1.5"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNavClick("#contact")}
              className="mt-1 rounded-md bg-[#3529FF] px-4 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-white"
            >
              LET&apos;S GROW TOGETHER
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
