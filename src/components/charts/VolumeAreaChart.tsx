"use client";

import { useState } from "react";
import { formatCompactINR, formatINR } from "@/lib/apiClient";

interface TimelinePoint {
  date: string;
  orderVolume: number;
  topUpVolume: number;
  commission: number;
}

export function VolumeAreaChart({ data }: { data: TimelinePoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-900/10 text-sm text-slate-500">
        No activity recorded in the 14-day window yet.
      </div>
    );
  }

  const width = 680;
  const height = 240;
  const padLeft = 56;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.orderVolume, d.topUpVolume))
  );

  const getX = (idx: number) =>
    data.length === 1
      ? padLeft + chartW / 2
      : padLeft + (idx / (data.length - 1)) * chartW;
  const getY = (val: number) => padTop + chartH - (val / maxVal) * chartH;

  const buildPath = (key: "orderVolume" | "topUpVolume") =>
    data
      .map((d, idx) => `${idx === 0 ? "M" : "L"}${getX(idx).toFixed(1)},${getY(d[key]).toFixed(1)}`)
      .join(" ");

  const buildArea = (key: "orderVolume" | "topUpVolume") => {
    const line = buildPath(key);
    const lastX = getX(data.length - 1).toFixed(1);
    const firstX = getX(0).toFixed(1);
    const baseY = (padTop + chartH).toFixed(1);
    return `${line} L${lastX},${baseY} L${firstX},${baseY} Z`;
  };

  const activePoint = hoverIdx !== null ? data[hoverIdx] : null;
  const gridTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="relative w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
            Client Order Volume
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-600" />
            Verified Vendor Top-Ups
          </span>
        </div>
        {activePoint ? (
          <div className="glass-subtle rounded-xl px-3 py-1.5 text-xs tabular-nums flex items-center gap-3">
            <span className="font-semibold text-slate-800">{activePoint.date}</span>
            <span className="text-indigo-700">
              Orders: {formatINR(activePoint.orderVolume)}
            </span>
            <span className="text-teal-700">
              Top-Ups: {formatINR(activePoint.topUpVolume)}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-500">Hover any day to inspect volume</span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-60 w-full overflow-visible"
        role="img"
        aria-label="14-day order volume and top-up liquidity chart"
      >
        <defs>
          <linearGradient id="orderGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b49df" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#3b49df" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="topupGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0d9488" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#0d9488" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {gridTicks.map((ratio, idx) => {
          const y = padTop + chartH * (1 - ratio);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="rgba(15, 23, 42, 0.08)"
                strokeDasharray="3 4"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {formatCompactINR(maxVal * ratio)}
              </text>
            </g>
          );
        })}

        <path d={buildArea("topUpVolume")} fill="url(#topupGrad)" />
        <path d={buildArea("orderVolume")} fill="url(#orderGrad)" />

        <path
          d={buildPath("topUpVolume")}
          fill="none"
          stroke="#0d9488"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d={buildPath("orderVolume")}
          fill="none"
          stroke="#3b49df"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {data.map((d, idx) => {
          const x = getX(idx);
          const showLabel = idx === 0 || idx === data.length - 1 || idx % 3 === 0;
          return (
            <g key={d.date}>
              {showLabel && (
                <text
                  x={x}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {d.date.slice(5)}
                </text>
              )}
              {hoverIdx === idx && (
                <>
                  <line
                    x1={x}
                    x2={x}
                    y1={padTop}
                    y2={padTop + chartH}
                    stroke="rgba(15, 23, 42, 0.2)"
                    strokeWidth="1"
                  />
                  <circle
                    cx={x}
                    cy={getY(d.orderVolume)}
                    r="4.5"
                    fill="#3b49df"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <circle
                    cx={x}
                    cy={getY(d.topUpVolume)}
                    r="4"
                    fill="#0d9488"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                </>
              )}
              <rect
                x={x - chartW / Math.max(1, data.length) / 2}
                y={padTop}
                width={chartW / Math.max(1, data.length)}
                height={chartH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
