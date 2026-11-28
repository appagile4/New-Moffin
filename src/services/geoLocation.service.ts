import type { Request } from "express";
import {
  type CountryEntry,
  DEFAULT_COUNTRY,
  findCountryByIso,
  findCountryByTimezone,
} from "../utils/countryCodes.js";

const IP_CACHE_TTL_MS = 15 * 60 * 1000;

export interface GeoDetectionResult {
  country: CountryEntry;
  detectionMethod:
    | "gps_coordinates"
    | "proxy_header"
    | "ip_geolocation"
    | "timezone"
    | "accept_language"
    | "default_fallback";
  ip: string | null;
  timezone: string | null;
  city?: string | null;
  region?: string | null;
}

interface IpLookupCacheValue {
  country: CountryEntry;
  ip: string | null;
  timezone: string | null;
  city: string | null;
  region: string | null;
}

const ipGeoCache = new Map<
  string,
  { result: IpLookupCacheValue; expiresAt: number }
>();

export const extractClientIp = (req?: Request): string => {
  if (!req) return "";

  const forwarded = req.headers?.["x-forwarded-for"];
  let rawIp = "";
  if (typeof forwarded === "string" && forwarded.trim()) {
    rawIp = forwarded.split(",")[0]?.trim() || "";
  } else if (typeof req.headers?.["x-real-ip"] === "string") {
    rawIp = req.headers["x-real-ip"].trim();
  } else {
    rawIp = req.ip || req.socket?.remoteAddress || "";
  }

  if (rawIp.startsWith("::ffff:")) {
    rawIp = rawIp.slice(7);
  }
  return rawIp.trim();
};

export const isPrivateOrLocalIp = (ip?: string): boolean => {
  if (!ip) return true;
  if (ip === "127.0.0.1" || ip === "::1" || ip === "localhost") return true;
  if (
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    ip.startsWith("169.254.")
  ) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  const lower = ip.toLowerCase();
  return (
    lower.startsWith("fe80:") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd")
  );
};

const detectFromProxyHeaders = (req?: Request): CountryEntry | null => {
  if (!req?.headers) return null;
  const headerKeys = [
    "cf-ipcountry",
    "x-vercel-ip-country",
    "cloudfront-viewer-country",
    "x-appengine-country",
    "x-country-code",
    "x-geo-country",
  ];

  for (const key of headerKeys) {
    const val = req.headers[key];
    if (typeof val === "string") {
      const code = val.trim().toUpperCase();
      if (code.length === 2 && code !== "XX" && code !== "T1") {
        const match = findCountryByIso(code);
        if (match) return match;
      }
    }
  }
  return null;
};

const detectFromAcceptLanguage = (req?: Request): CountryEntry | null => {
  const header = req?.headers?.["accept-language"];
  if (!header || typeof header !== "string") return null;

  const locales = header.split(",").map((part) => part.split(";")[0]?.trim() || "");
  for (const locale of locales) {
    const match = locale.match(/[-_]([A-Za-z]{2})$/);
    if (match?.[1]) {
      const country = findCountryByIso(match[1]);
      if (country) return country;
    }
  }
  return null;
};

export const lookupCountryByCoordinates = async (
  lat: unknown,
  lon: unknown
): Promise<CountryEntry | null> => {
  const numLat = Number(lat);
  const numLon = Number(lon);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLon)) return null;
  if (numLat < -90 || numLat > 90 || numLon < -180 || numLon > 180) return null;

  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      numLat
    )}&longitude=${encodeURIComponent(numLon)}&localityLanguage=en`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    const data = (await res.json()) as { countryCode?: string };
    if (data?.countryCode) {
      return findCountryByIso(data.countryCode);
    }
  } catch {
    // Non-fatal fallback to IP / headers
  }
  return null;
};

export const lookupCountryByIp = async (
  ip: string
): Promise<IpLookupCacheValue | null> => {
  const isLocal = isPrivateOrLocalIp(ip);
  const cacheKey = isLocal ? "__self__" : ip;

  const cached = ipGeoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const targetSegment = isLocal ? "" : encodeURIComponent(ip);
  let resolved: IpLookupCacheValue | null = null;

  try {
    const res = await fetch(`https://ipwho.is/${targetSegment}`, {
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        success?: boolean;
        country_code?: string;
        ip?: string;
        timezone?: { id?: string };
        city?: string;
        region?: string;
      };
      if (data && data.success !== false && data.country_code) {
        const country = findCountryByIso(data.country_code);
        if (country) {
          resolved = {
            country,
            ip: data.ip || ip || null,
            timezone: data.timezone?.id || null,
            city: data.city || null,
            region: data.region || null,
          };
        }
      }
    }
  } catch {
    // Try secondary provider below.
  }

  if (!resolved) {
    try {
      const fallbackUrl = isLocal
        ? "https://ipapi.co/json/"
        : `https://ipapi.co/${targetSegment}/json/`;
      const res = await fetch(fallbackUrl, {
        headers: { "User-Agent": "Moffin-Main-Backend/1.0" },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          error?: unknown;
          country_code?: string;
          ip?: string;
          timezone?: string;
          city?: string;
          region?: string;
        };
        if (data && !data.error && data.country_code) {
          const country = findCountryByIso(data.country_code);
          if (country) {
            resolved = {
              country,
              ip: data.ip || ip || null,
              timezone: data.timezone || null,
              city: data.city || null,
              region: data.region || null,
            };
          }
        }
      }
    } catch {
      // Fallback safely below.
    }
  }

  if (resolved) {
    ipGeoCache.set(cacheKey, {
      result: resolved,
      expiresAt: Date.now() + IP_CACHE_TTL_MS,
    });
  }

  return resolved;
};

export const detectCountryFromRequest = async (
  req?: Request,
  options: { lat?: unknown; lon?: unknown; timezone?: string } = {}
): Promise<GeoDetectionResult> => {
  const { lat, lon, timezone } = options;

  if (lat !== undefined && lon !== undefined && lat !== "" && lon !== "") {
    const gpsCountry = await lookupCountryByCoordinates(lat, lon);
    if (gpsCountry) {
      return {
        country: gpsCountry,
        detectionMethod: "gps_coordinates",
        ip: extractClientIp(req) || null,
        timezone: timezone || null,
      };
    }
  }

  const headerCountry = detectFromProxyHeaders(req);
  if (headerCountry) {
    return {
      country: headerCountry,
      detectionMethod: "proxy_header",
      ip: extractClientIp(req) || null,
      timezone: timezone || null,
    };
  }

  const clientIp = extractClientIp(req);
  const ipResult = await lookupCountryByIp(clientIp);
  if (ipResult?.country) {
    return {
      country: ipResult.country,
      detectionMethod: "ip_geolocation",
      ip: ipResult.ip,
      timezone: ipResult.timezone || timezone || null,
      city: ipResult.city,
      region: ipResult.region,
    };
  }

  const runtimeTz =
    timezone ||
    (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return null;
      }
    })();

  if (runtimeTz) {
    const tzCountry = findCountryByTimezone(runtimeTz);
    if (tzCountry) {
      return {
        country: tzCountry,
        detectionMethod: "timezone",
        ip: clientIp || null,
        timezone: runtimeTz,
      };
    }
  }

  const langCountry = detectFromAcceptLanguage(req);
  if (langCountry) {
    return {
      country: langCountry,
      detectionMethod: "accept_language",
      ip: clientIp || null,
      timezone: runtimeTz || null,
    };
  }

  return {
    country: DEFAULT_COUNTRY,
    detectionMethod: "default_fallback",
    ip: clientIp || null,
    timezone: runtimeTz || null,
  };
};

export const clearGeoCache = (): void => {
  ipGeoCache.clear();
};
