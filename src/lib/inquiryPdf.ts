import type { WebsiteInquiryRecord } from "@/types/website";

const sanitizePdfText = (input: string): string => {
  return input
    .replace(/₹/g, "INR ")
    .replace(/[•·]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .trim();
};

const wrapLine = (text: string, maxChars: number): string[] => {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return ["-"];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word.slice(0, maxChars);
      continue;
    }
    if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word.slice(0, maxChars);
    }
  }
  if (current) lines.push(current);
  return lines;
};

const drawTextCmd = (
  x: number,
  y: number,
  text: string,
  size: number,
  fontKey: "F1" | "F2" = "F1",
  rgb: [number, number, number] = [0.08, 0.1, 0.16]
): string => {
  const safe = sanitizePdfText(text);
  return `BT /${fontKey} ${size} Tf ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET`;
};

const drawRectCmd = (
  x: number,
  y: number,
  w: number,
  h: number,
  rgb: [number, number, number]
): string => {
  return `q ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f Q`;
};

const drawLineCmd = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rgb: [number, number, number] = [0.85, 0.88, 0.94]
): string => {
  return `q 0.6 w ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S Q`;
};

export function buildInquiriesPdfBytes(
  inquiries: WebsiteInquiryRecord[],
  filterSummary = "All Inquiries"
): Uint8Array {
  // Landscape A4: 842 x 595 pt
  const pageWidth = 842;
  const pageHeight = 595;
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;

  const pageStreams: string[] = [];
  let cmds: string[] = [];
  let cursorY = pageHeight;

  const startPage = (pageNum: number) => {
    cmds = [];
    // Dark Indigo header bar
    cmds.push(drawRectCmd(0, pageHeight - 76, pageWidth, 76, [0.04, 0.06, 0.25]));
    cmds.push(
      drawTextCmd(marginX, pageHeight - 36, "MOFINN GLOBAL PAYMENTS - WEBSITE INQUIRY REPORT", 15, "F2", [1, 1, 1])
    );
    cmds.push(
      drawTextCmd(
        marginX,
        pageHeight - 56,
        `Filter: ${filterSummary} | Records: ${inquiries.length} | Exported: ${new Date().toLocaleString("en-GB")} | Page ${pageNum}`,
        9,
        "F1",
        [0.65, 0.88, 0.98]
      )
    );

    // Table header strip
    const headerY = pageHeight - 104;
    cmds.push(drawRectCmd(marginX, headerY, contentWidth, 22, [0.93, 0.95, 1]));
    cmds.push(drawTextCmd(marginX + 6, headerY + 7, "#", 8.5, "F2"));
    cmds.push(drawTextCmd(marginX + 28, headerY + 7, "CONTACT & COMPANY", 8.5, "F2"));
    cmds.push(drawTextCmd(marginX + 185, headerY + 7, "EMAIL & PHONE", 8.5, "F2"));
    cmds.push(drawTextCmd(marginX + 355, headerY + 7, "INDUSTRY / COUNTRY", 8.5, "F2"));
    cmds.push(drawTextCmd(marginX + 490, headerY + 7, "SOLUTIONS & VOLUME", 8.5, "F2"));
    cmds.push(drawTextCmd(marginX + 665, headerY + 7, "STATUS & DATE", 8.5, "F2"));

    cursorY = headerY - 12;
  };

  let pageNumber = 1;
  startPage(pageNumber);

  if (inquiries.length === 0) {
    cmds.push(
      drawTextCmd(
        marginX + 8,
        cursorY - 20,
        "No matching website inquiries found for the selected filter criteria.",
        11,
        "F1",
        [0.35, 0.4, 0.5]
      )
    );
    pageStreams.push(cmds.join("\n"));
  } else {
    inquiries.forEach((inq, idx) => {
      const colContact = wrapLine(
        `${inq.fullName}${inq.company ? ` (${inq.company})` : ""}`,
        26
      );
      const colEmailPhone = [
        ...wrapLine(inq.email, 28),
        ...wrapLine(inq.phone || "No phone", 28),
      ];
      const colIndustry = wrapLine(
        `${inq.industry || "General"} / ${inq.country || "--"}`,
        22
      );
      const solutionsText =
        inq.selectedProducts.length > 0
          ? inq.selectedProducts.join(", ")
          : "General Inquiry";
      const colSolutions = [
        ...wrapLine(solutionsText, 28),
        ...wrapLine(inq.monthlyVolume || "--", 28),
      ];
      const colStatus = [
        `${inq.status.toUpperCase()} (${inq.sourcePage || "web"})`,
        new Date(inq.createdAt).toLocaleDateString("en-GB"),
      ];
      const noteLines = inq.notes ? wrapLine(`Note: ${inq.notes}`, 115) : [];

      const maxRowLines = Math.max(
        colContact.length,
        colEmailPhone.length,
        colIndustry.length,
        colSolutions.length,
        colStatus.length
      );
      const blockHeight = maxRowLines * 11 + noteLines.length * 10 + 14;

      if (cursorY - blockHeight < 36) {
        pageStreams.push(cmds.join("\n"));
        pageNumber += 1;
        startPage(pageNumber);
      }

      if (idx % 2 === 1) {
        cmds.push(
          drawRectCmd(
            marginX,
            cursorY - blockHeight + 8,
            contentWidth,
            blockHeight,
            [0.98, 0.99, 1]
          )
        );
      }

      cmds.push(drawTextCmd(marginX + 6, cursorY - 2, String(idx + 1), 8.5, "F2"));

      colContact.forEach((ln, i) =>
        cmds.push(drawTextCmd(marginX + 28, cursorY - 2 - i * 11, ln, 8.5, i === 0 ? "F2" : "F1"))
      );
      colEmailPhone.forEach((ln, i) =>
        cmds.push(drawTextCmd(marginX + 185, cursorY - 2 - i * 11, ln, 8.2, "F1"))
      );
      colIndustry.forEach((ln, i) =>
        cmds.push(drawTextCmd(marginX + 355, cursorY - 2 - i * 11, ln, 8.2, "F1"))
      );
      colSolutions.forEach((ln, i) =>
        cmds.push(drawTextCmd(marginX + 490, cursorY - 2 - i * 11, ln, 8.2, "F1"))
      );
      colStatus.forEach((ln, i) =>
        cmds.push(
          drawTextCmd(
            marginX + 665,
            cursorY - 2 - i * 11,
            ln,
            8.2,
            i === 0 ? "F2" : "F1",
            i === 0 ? [0.15, 0.13, 0.85] : [0.35, 0.4, 0.5]
          )
        )
      );

      if (noteLines.length > 0) {
        const notesStartY = cursorY - 2 - maxRowLines * 11 - 2;
        noteLines.forEach((ln, i) =>
          cmds.push(
            drawTextCmd(
              marginX + 28,
              notesStartY - i * 10,
              ln,
              7.8,
              "F1",
              [0.35, 0.38, 0.46]
            )
          )
        );
      }

      cmds.push(
        drawLineCmd(
          marginX,
          cursorY - blockHeight + 8,
          marginX + contentWidth,
          cursorY - blockHeight + 8
        )
      );

      cursorY -= blockHeight;
    });

    pageStreams.push(cmds.join("\n"));
  }

  // Construct PDF object hierarchy cleanly
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  const catalogObjId = addObj("<< /Type /Catalog /Pages 2 0 R >>");
  const pagesObjId = addObj(""); // placeholder updated after page IDs known
  const fontRegularId = addObj(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
  );
  const fontBoldId = addObj(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
  );

  const pageIds: number[] = [];
  for (const streamContent of pageStreams) {
    const contentLen = new TextEncoder().encode(streamContent).length;
    const contentId = addObj(
      `<< /Length ${contentLen} >>\nstream\n${streamContent}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[pagesObjId - 1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`;
  void catalogObjId;

  const chunks: string[] = ["%PDF-1.4\n"];
  const offsets: number[] = [0];
  let byteOffset = chunks[0].length;

  const encoder = new TextEncoder();
  objects.forEach((objBody, i) => {
    offsets.push(byteOffset);
    const serialized = `${i + 1} 0 obj\n${objBody}\nendobj\n`;
    chunks.push(serialized);
    byteOffset += encoder.encode(serialized).length;
  });

  const xrefOffset = byteOffset;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push("0000000000 65535 f \n");
  for (let i = 1; i < offsets.length; i += 1) {
    chunks.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return encoder.encode(chunks.join(""));
}

export function downloadInquiriesPdf(
  inquiries: WebsiteInquiryRecord[],
  filterSummary = "All Inquiries"
): void {
  const bytes = buildInquiriesPdfBytes(inquiries, filterSummary);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `moffin-inquiries-${stamp}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
