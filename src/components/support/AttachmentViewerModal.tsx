"use client";

import { useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  X,
} from "lucide-react";
import { fetchAttachmentSignedUrl } from "@/lib/supportClient";
import type { SupportActorMode, SupportAttachmentRecord } from "@/types/support";

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export function AttachmentChipList({
  attachments,
  actor = "support_staff",
  compact = false,
}: {
  attachments: SupportAttachmentRecord[];
  actor?: SupportActorMode;
  compact?: boolean;
}) {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [previewData, setPreviewData] = useState<{
    signedUrl: string;
    filename: string;
    mimeType: string;
  } | null>(null);

  if (!attachments || attachments.length === 0) return null;

  const openAttachment = async (
    att: SupportAttachmentRecord,
    mode: "preview" | "download"
  ) => {
    setLoadingId(att.id);
    setErrorMsg("");
    try {
      const res = await fetchAttachmentSignedUrl(att.id, mode, actor);
      if (mode === "download") {
        window.open(res.signedUrl, "_blank", "noopener,noreferrer");
      } else {
        setPreviewData({
          signedUrl: res.signedUrl,
          filename: res.filename || att.sanitizedFilename,
          mimeType: res.mimeType || att.mimeType,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to unlock attachment."
      );
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-2">
      {errorMsg && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
          {errorMsg}
        </p>
      )}
      <div className={`flex flex-wrap gap-2 ${compact ? "mt-1" : "mt-2"}`}>
        {attachments.map((att) => {
          const isPdf = att.mimeType.includes("pdf") || att.extension === "pdf";
          const isVideo = att.mimeType.startsWith("video/") || att.extension === "mp4";
          const busy = loadingId === att.id;

          return (
            <div
              key={att.id}
              className="group flex items-center gap-2.5 rounded-xl border border-[#132243]/10 bg-white/85 px-3 py-2 text-xs shadow-2xs transition hover:border-[#76AFF7]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                {isPdf ? (
                  <FileText className="h-3.5 w-3.5 text-rose-600" />
                ) : isVideo ? (
                  <Film className="h-3.5 w-3.5 text-[#2477FB]" />
                ) : (
                  <ImageIcon className="h-3.5 w-3.5 text-emerald-600" />
                )}
              </span>

              <div className="min-w-0 max-w-[170px]">
                <p className="truncate font-semibold text-[#132243]">
                  {att.sanitizedFilename || att.originalFilename}
                </p>
                <p className="flex items-center gap-1 text-[10px] text-slate-500">
                  <span>{formatBytes(att.fileSizeBytes)}</span>
                  {att.isPrivateFinancialEvidence && (
                    <span className="inline-flex items-center gap-0.5 text-amber-700">
                      <Lock className="h-2.5 w-2.5" />
                      Evidence
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-1 pl-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void openAttachment(att, "preview")}
                  className="rounded-lg border border-[#132243]/10 bg-[#132243]/[0.03] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-[#76AFF7]/15 hover:text-[#2477FB] disabled:opacity-50"
                >
                  {busy ? "..." : "View"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void openAttachment(att, "download")}
                  title="Secure Download"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#132243] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {previewData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={() => setPreviewData(null)}
        >
          <div
            className="glass-panel-elevated relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#132243]">
                  {previewData.filename}
                </p>
                <p className="text-[11px] text-slate-500">
                  Protected signed view (access audit logged)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewData.signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Tab
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewData(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#132243]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-950/5 p-4 flex items-center justify-center">
              {previewData.mimeType.includes("pdf") ? (
                <iframe
                  src={previewData.signedUrl}
                  title={previewData.filename}
                  className="h-[72vh] w-full rounded-xl border border-slate-200 bg-white"
                />
              ) : previewData.mimeType.startsWith("video/") ? (
                <video
                  src={previewData.signedUrl}
                  controls
                  className="max-h-[72vh] max-w-full rounded-xl bg-black"
                />
              ) : (
                <img
                  src={previewData.signedUrl}
                  alt={previewData.filename}
                  className="max-h-[72vh] max-w-full rounded-xl object-contain shadow-sm"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
