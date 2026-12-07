"use client";

import { memo, useMemo, useState } from "react";
import { formatCompactINR, formatINR } from "@/lib/apiClient";

interface TimelinePoint {
  date: string;
  orderVolume: number;
  topUpVolume: number;
  commission: number;
}

const CHART_WIDTH = 680;
const CHART_HEIGHT = 240;
const PAD_LEFT = 56;
const PAD_RIGHT = 18;
const PAD_TOP = 18;
const PAD_BOTTOM = 30;
const INNER_W = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
const INNER_H = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
const GRID_TICKS = [0, 0.25, 0.5, 0.75, 1];

export const VolumeAreaChart = memo(function VolumeAreaChart({
  data,
}: {
  data: TimelinePoint[];
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const geometry = useMemo(() => {
    if (!data || data.length === 0) return null;

    const maxVal = Math.max(
      1,
      ...data.map((d) => Math.max(d.orderVolume, d.topUpVolume))
    );

    const getX = (idx: number) =>
      data.length === 1
        ? PAD_LEFT + INNER_W / 2
        : PAD_LEFT + (idx / (data.length - 1)) * INNER_W;
    const getY = (val: number) => PAD_TOP + INNER_H - (val / maxVal) * INNER_H;

    const buildPath = (key: "orderVolume" | "topUpVolume") =>
      data
        .map(
          (d, idx) =>
            `${idx === 0 ? "M" : "L"}${getX(idx).toFixed(1)},${getY(d[key]).toFixed(1)}`
        )
        .join(" ");

    const buildArea = (line: string) => {
      const lastX = getX(data.length - 1).toFixed(1);
      const firstX = getX(0).toFixed(1);
      const baseY = (PAD_TOP + INNER_H).toFixed(1);
      return `${line} L${lastX},${baseY} L${firstX},${baseY} Z`;
    };

    const orderLine = buildPath("orderVolume");
    const topUpLine = buildPath("topUpVolume");

    return {
      maxVal,
      orderLine,
      topUpLine,
      orderArea: buildArea(orderLine),
      topUpArea: buildArea(topUpLine),
      points: data.map((d, idx) => ({
        ...d,
        x: getX(idx),
        orderY: getY(d.orderVolume),
        topUpY: getY(d.topUpVolume),
        showLabel: idx === 0 || idx === data.length - 1 || idx % 3 === 0,
      })),
    };
  }, [data]);

  if (!geometry) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-900/10 text-sm text-slate-500">
        No activity recorded in the 14-day window yet.
      </div>
    );
  }

  const activePoint =
    hoverIdx !== null ? geometry.points[hoverIdx] ?? null : null;
  const hitWidth = INNER_W / Math.max(1, geometry.points.length);

  return (
    <div className="relative w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2477FB]" />
            Client Order Volume
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#1CDEF7]" />
            Verified Vendor Top-Ups
          </span>
        </div>
        {activePoint ? (
          <div className="glass-subtle rounded-xl px-3 py-1.5 text-xs tabular-nums flex items-center gap-3">
            <span className="font-semibold text-[#132243]">{activePoint.date}</span>
            <span className="font-semibold text-[#2477FB]">
              Orders: {formatINR(activePoint.orderVolume)}
            </span>
            <span className="font-semibold text-[#0E7490]">
              Top-Ups: {formatINR(activePoint.topUpVolume)}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-500">
            Hover any day to inspect volume
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        className="h-60 w-full overflow-visible"
        role="img"
        aria-label="14-day order volume and top-up liquidity chart"
      >
        <defs>
          <linearGradient id="orderGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2477FB" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#2477FB" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="topupGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1CDEF7" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#1CDEF7" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {GRID_TICKS.map((ratio, idx) => {
          const y = PAD_TOP + INNER_H * (1 - ratio);
          return (
            <g key={idx}>
              <line
                x1={PAD_LEFT}
                x2={CHART_WIDTH - PAD_RIGHT}
                y1={y}
                y2={y}
                stroke="rgba(19, 34, 67, 0.08)"
                strokeDasharray="3 4"
              />
              <text
                x={PAD_LEFT - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {formatCompactINR(geometry.maxVal * ratio)}
              </text>
            </g>
          );
        })}

        <path d={geometry.topUpArea} fill="url(#topupGrad)" />
        <path d={geometry.orderArea} fill="url(#orderGrad)" />

        <path
          d={geometry.topUpLine}
          fill="none"
          stroke="#1CDEF7"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d={geometry.orderLine}
          fill="none"
          stroke="#2477FB"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {geometry.points.map((pt, idx) => (
          <g key={pt.date}>
            {pt.showLabel && (
              <text
                x={pt.x}
                y={CHART_HEIGHT - 6}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-mono"
              >
                {pt.date.slice(5)}
              </text>
            )}
            {hoverIdx === idx && (
              <>
                <line
                  x1={pt.x}
                  x2={pt.x}
                  y1={PAD_TOP}
                  y2={PAD_TOP + INNER_H}
                  stroke="rgba(19, 34, 67, 0.22)"
                  strokeWidth="1"
                />
                <circle
                  cx={pt.x}
                  cy={pt.orderY}
                  r="4.5"
                  fill="#2477FB"
                  stroke="#ffffff"
                  strokeWidth="2"
                />
                <circle
                  cx={pt.x}
                  cy={pt.topUpY}
                  r="4"
                  fill="#1CDEF7"
                  stroke="#ffffff"
                  strokeWidth="2"
                />
              </>
            )}
            <rect
              x={pt.x - hitWidth / 2}
              y={PAD_TOP}
              width={hitWidth}
              height={INNER_H}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          </g>
        ))}
      </svg>
    </div>
  );
});
