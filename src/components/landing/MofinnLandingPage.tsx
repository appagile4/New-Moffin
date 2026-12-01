"use client";

import { useCallback, useState } from "react";
import { ContactSection } from "@/components/landing/ContactSection";
import { CustomerStoriesSection } from "@/components/landing/CustomerStoriesSection";
import { DeveloperHubSection } from "@/components/landing/DeveloperHubSection";
import { GlobalStatsBanner } from "@/components/landing/GlobalStatsBanner";
import { HeroSection } from "@/components/landing/HeroSection";
import { IndustriesSection } from "@/components/landing/IndustriesSection";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { NewsInsightsSection } from "@/components/landing/NewsInsightsSection";
import { ServicesTabsSection } from "@/components/landing/ServicesTabsSection";
import { TailoredSolutionsSection } from "@/components/landing/TailoredSolutionsSection";
import { WhyChooseSection } from "@/components/landing/WhyChooseSection";

export function MofinnLandingPage() {
  const [selectedIndustry, setSelectedIndustry] = useState("");
  const [selectedProducts, setSelectedProducts] = useState<string[]>([
    "Card Processing",
  ]);
  const [contactStep, setContactStep] = useState<1 | 2>(1);
  const [contactSubmitted, setContactSubmitted] = useState(false);

  const scrollToSection = useCallback((sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const addProductAndOpenStep = useCallback(
    (productTitle: string, targetStep: 1 | 2 = 2) => {
      setSelectedProducts((prev) =>
        prev.includes(productTitle) ? prev : [...prev, productTitle]
      );
      setContactSubmitted(false);
      setContactStep(targetStep);
      scrollToSection("contact");
    },
    [scrollToSection]
  );

  const toggleProduct = useCallback((productTitle: string) => {
    setSelectedProducts((prev) =>
      prev.includes(productTitle)
        ? prev.filter((item) => item !== productTitle)
        : [...prev, productTitle]
    );
  }, []);

  const handleSelectIndustry = useCallback(
    (industryTitle: string) => {
      setSelectedIndustry(industryTitle);
      setContactSubmitted(false);
      setContactStep(1);
      scrollToSection("contact");
    },
    [scrollToSection]
  );

  return (
    <div className="min-h-screen bg-white text-slate-900 overflow-x-hidden">
      <HeroSection onNavigateSection={scrollToSection} />
      <WhyChooseSection />
      <GlobalStatsBanner />
      <ServicesTabsSection
        onSelectSolution={(serviceTitle) =>
          addProductAndOpenStep(serviceTitle, 2)
        }
      />
      <TailoredSolutionsSection
        onSelectSegment={() =>
          addProductAndOpenStep("Payment Acceptance Optimization", 2)
        }
      />
      <IndustriesSection
        selectedIndustry={selectedIndustry}
        onSelectIndustry={handleSelectIndustry}
      />
      <DeveloperHubSection
        onContactDevTeam={() =>
          addProductAndOpenStep("Payment Acceptance Optimization", 2)
        }
      />
      <CustomerStoriesSection />
      <ContactSection
        step={contactStep}
        onStepChange={setContactStep}
        submitted={contactSubmitted}
        onSubmittedChange={setContactSubmitted}
        industry={selectedIndustry}
        onIndustryChange={setSelectedIndustry}
        selectedProducts={selectedProducts}
        onToggleProduct={toggleProduct}
      />
      <NewsInsightsSection
        onNavigateContact={() => scrollToSection("contact")}
      />
      <LandingFooter />
    </div>
  );
}
