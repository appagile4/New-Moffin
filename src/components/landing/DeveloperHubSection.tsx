"use client";

import { Check, Copy, Terminal, X } from "lucide-react";
import { useState } from "react";

interface DeveloperHubSectionProps {
  onContactDevTeam: () => void;
}

const SAMPLE_SNIPPET = `const session = await fetch("https://api.mofinn.io/v1/payments", {
  method: "POST",
  headers: {
    "Authorization": "Bearer mf_live_9821a7...",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    amount: 25000,
    currency: "INR",
    method: "upi_intent",
    webhookUrl: "https://merchant.example/webhooks/mofinn"
  })
});`;

export function DeveloperHubSection({
  onContactDevTeam,
}: DeveloperHubSectionProps) {
  const [devModalOpen, setDevModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard.writeText(SAMPLE_SNIPPET);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="relative overflow-hidden bg-[#050507] text-white">
      <div className="grid w-full grid-cols-1 lg:grid-cols-12">
        {/* Left Exact Engineer Photo touching left screen edge + Cyan Curved Divider */}
        <div className="relative min-h-[clamp(200px,36vh,340px)] overflow-hidden lg:col-span-7 lg:min-h-[clamp(320px,52vh,460px)]">
          <img
            src="/images/landing/dev-hub-engineer.jpg"
            alt="Developer Hub Engineer Workstation"
            loading="lazy"
            className="h-full w-full object-cover object-center"
          />
          <svg
            viewBox="0 0 220 400"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-28 sm:block md:w-36"
            aria-hidden="true"
          >
            <path
              d="M25 0 L220 0 L220 400 L140 400 C180 265, 165 115, 25 0 Z"
              fill="#0CD5EA"
            />
            <path
              d="M155 0 L220 0 L220 400 L195 400 C215 270, 210 120, 155 0 Z"
              fill="#050507"
            />
          </svg>
        </div>

        {/* Right Dark Terminal Column */}
        <div className="flex flex-col justify-center bg-[#050507] px-[clamp(1.25rem,4vw,3.5rem)] py-[clamp(2rem,5.5vh,4.75rem)] lg:col-span-5 lg:pl-12 lg:pr-[6vw] xl:pr-[10vw]">
          <div className="flex h-[clamp(2.75rem,5vh,3.5rem)] w-[clamp(2.75rem,5vh,3.5rem)] items-center justify-center rounded-xl bg-white shadow-md">
            <Terminal className="h-6 w-6 sm:h-7 sm:w-7 text-[#2621F3]" strokeWidth={2.5} />
          </div>

          <h2 className="fluid-subsection-title mt-5 sm:mt-7 font-bold tracking-tight text-white">
            Developer Hub : API &amp; Integrations
          </h2>

          <p className="mt-3.5 sm:mt-4 max-w-md text-[14px] leading-[1.68] text-slate-400">
            In the experience economy, every payment is a moment that shapes how
            customers feel. Mofinn helps merchants deliver seamless, secure
            payment experiences that drive loyalty and growth.
          </p>

          <div className="mt-7 sm:mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setDevModalOpen(true)}
              className="w-full sm:w-auto rounded-sm bg-[#3529FF] px-7 py-3.5 text-center text-xs font-bold uppercase tracking-[0.09em] text-white shadow-[0_10px_28px_rgba(53,41,255,0.45)] transition-all hover:bg-[#493EFF] cursor-pointer"
            >
              MEET DEV TEAM
            </button>
          </div>
        </div>
      </div>

      {/* Interactive API & Dev Sandbox Modal */}
      {devModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#0B0D14] p-5 sm:p-6 text-white shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                  Mofinn Developer API v1
                </p>
                <h3 className="mt-1 text-lg font-bold">
                  REST APIs, Webhooks &amp; Real-Time Settlement
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDevModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-[#050608] p-4">
              <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
                <span>Create Payment Session</span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-white hover:bg-white/20 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-cyan-200">
                {SAMPLE_SNIPPET}
              </pre>
            </div>

            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDevModalOpen(false)}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setDevModalOpen(false);
                  onContactDevTeam();
                }}
                className="rounded-lg bg-[#3529FF] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#493EFF] cursor-pointer"
              >
                Connect with Engineering
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
