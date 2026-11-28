import { AppError } from "../middleware/errorHandler.js";

export interface CountryEntry {
  name: string;
  iso2: string;
  dialCode: string;
  flag: string;
}

export interface FormattedPhone {
  e164: string;
  spaced: string;
  localDigits: string;
  country: CountryEntry;
}

export const isoToFlag = (iso2: string): string => {
  if (!iso2 || iso2.length !== 2) return "🌐";
  return String.fromCodePoint(
    ...iso2
      .toUpperCase()
      .split("")
      .map((char) => 0x1f1e6 + char.charCodeAt(0) - 65)
  );
};

const RAW_COUNTRIES: readonly [string, string, string][] = [
  ["Afghanistan", "AF", "+93"],
  ["Aland Islands", "AX", "+358"],
  ["Albania", "AL", "+355"],
  ["Algeria", "DZ", "+213"],
  ["American Samoa", "AS", "+1684"],
  ["Andorra", "AD", "+376"],
  ["Angola", "AO", "+244"],
  ["Anguilla", "AI", "+1264"],
  ["Antarctica", "AQ", "+672"],
  ["Antigua and Barbuda", "AG", "+1268"],
  ["Argentina", "AR", "+54"],
  ["Armenia", "AM", "+374"],
  ["Aruba", "AW", "+297"],
  ["Australia", "AU", "+61"],
  ["Austria", "AT", "+43"],
  ["Azerbaijan", "AZ", "+994"],
  ["Bahamas", "BS", "+1242"],
  ["Bahrain", "BH", "+973"],
  ["Bangladesh", "BD", "+880"],
  ["Barbados", "BB", "+1246"],
  ["Belarus", "BY", "+375"],
  ["Belgium", "BE", "+32"],
  ["Belize", "BZ", "+501"],
  ["Benin", "BJ", "+229"],
  ["Bermuda", "BM", "+1441"],
  ["Bhutan", "BT", "+975"],
  ["Bolivia", "BO", "+591"],
  ["Bonaire, Sint Eustatius and Saba", "BQ", "+599"],
  ["Bosnia and Herzegovina", "BA", "+387"],
  ["Botswana", "BW", "+267"],
  ["Brazil", "BR", "+55"],
  ["British Indian Ocean Territory", "IO", "+246"],
  ["British Virgin Islands", "VG", "+1284"],
  ["Brunei Darussalam", "BN", "+673"],
  ["Bulgaria", "BG", "+359"],
  ["Burkina Faso", "BF", "+226"],
  ["Burundi", "BI", "+257"],
  ["Cambodia", "KH", "+855"],
  ["Cameroon", "CM", "+237"],
  ["Canada", "CA", "+1"],
  ["Cape Verde", "CV", "+238"],
  ["Cayman Islands", "KY", "+1345"],
  ["Central African Republic", "CF", "+236"],
  ["Chad", "TD", "+235"],
  ["Chile", "CL", "+56"],
  ["China", "CN", "+86"],
  ["Christmas Island", "CX", "+61"],
  ["Cocos (Keeling) Islands", "CC", "+61"],
  ["Colombia", "CO", "+57"],
  ["Comoros", "KM", "+269"],
  ["Congo (Republic)", "CG", "+242"],
  ["Congo (DRC)", "CD", "+243"],
  ["Cook Islands", "CK", "+682"],
  ["Costa Rica", "CR", "+506"],
  ["Cote d'Ivoire", "CI", "+225"],
  ["Croatia", "HR", "+385"],
  ["Cuba", "CU", "+53"],
  ["Curacao", "CW", "+599"],
  ["Cyprus", "CY", "+357"],
  ["Czech Republic", "CZ", "+420"],
  ["Denmark", "DK", "+45"],
  ["Djibouti", "DJ", "+253"],
  ["Dominica", "DM", "+1767"],
  ["Dominican Republic", "DO", "+1809"],
  ["Ecuador", "EC", "+593"],
  ["Egypt", "EG", "+20"],
  ["El Salvador", "SV", "+503"],
  ["Equatorial Guinea", "GQ", "+240"],
  ["Eritrea", "ER", "+291"],
  ["Estonia", "EE", "+372"],
  ["Eswatini", "SZ", "+268"],
  ["Ethiopia", "ET", "+251"],
  ["Falkland Islands", "FK", "+500"],
  ["Faroe Islands", "FO", "+298"],
  ["Fiji", "FJ", "+679"],
  ["Finland", "FI", "+358"],
  ["France", "FR", "+33"],
  ["French Guiana", "GF", "+594"],
  ["French Polynesia", "PF", "+689"],
  ["Gabon", "GA", "+241"],
  ["Gambia", "GM", "+220"],
  ["Georgia", "GE", "+995"],
  ["Germany", "DE", "+49"],
  ["Ghana", "GH", "+233"],
  ["Gibraltar", "GI", "+350"],
  ["Greece", "GR", "+30"],
  ["Greenland", "GL", "+299"],
  ["Grenada", "GD", "+1473"],
  ["Guadeloupe", "GP", "+590"],
  ["Guam", "GU", "+1671"],
  ["Guatemala", "GT", "+502"],
  ["Guernsey", "GG", "+44"],
  ["Guinea", "GN", "+224"],
  ["Guinea-Bissau", "GW", "+245"],
  ["Guyana", "GY", "+592"],
  ["Haiti", "HT", "+509"],
  ["Honduras", "HN", "+504"],
  ["Hong Kong", "HK", "+852"],
  ["Hungary", "HU", "+36"],
  ["Iceland", "IS", "+354"],
  ["India", "IN", "+91"],
  ["Indonesia", "ID", "+62"],
  ["Iran", "IR", "+98"],
  ["Iraq", "IQ", "+964"],
  ["Ireland", "IE", "+353"],
  ["Isle of Man", "IM", "+44"],
  ["Israel", "IL", "+972"],
  ["Italy", "IT", "+39"],
  ["Jamaica", "JM", "+1876"],
  ["Japan", "JP", "+81"],
  ["Jersey", "JE", "+44"],
  ["Jordan", "JO", "+962"],
  ["Kazakhstan", "KZ", "+7"],
  ["Kenya", "KE", "+254"],
  ["Kiribati", "KI", "+686"],
  ["Kosovo", "XK", "+383"],
  ["Kuwait", "KW", "+965"],
  ["Kyrgyzstan", "KG", "+996"],
  ["Laos", "LA", "+856"],
  ["Latvia", "LV", "+371"],
  ["Lebanon", "LB", "+961"],
  ["Lesotho", "LS", "+266"],
  ["Liberia", "LR", "+231"],
  ["Libya", "LY", "+218"],
  ["Liechtenstein", "LI", "+423"],
  ["Lithuania", "LT", "+370"],
  ["Luxembourg", "LU", "+352"],
  ["Macau", "MO", "+853"],
  ["Madagascar", "MG", "+261"],
  ["Malawi", "MW", "+265"],
  ["Malaysia", "MY", "+60"],
  ["Maldives", "MV", "+960"],
  ["Mali", "ML", "+223"],
  ["Malta", "MT", "+356"],
  ["Marshall Islands", "MH", "+692"],
  ["Martinique", "MQ", "+596"],
  ["Mauritania", "MR", "+222"],
  ["Mauritius", "MU", "+230"],
  ["Mayotte", "YT", "+262"],
  ["Mexico", "MX", "+52"],
  ["Micronesia", "FM", "+691"],
  ["Moldova", "MD", "+373"],
  ["Monaco", "MC", "+377"],
  ["Mongolia", "MN", "+976"],
  ["Montenegro", "ME", "+382"],
  ["Montserrat", "MS", "+1664"],
  ["Morocco", "MA", "+212"],
  ["Mozambique", "MZ", "+258"],
  ["Myanmar", "MM", "+95"],
  ["Namibia", "NA", "+264"],
  ["Nauru", "NR", "+674"],
  ["Nepal", "NP", "+977"],
  ["Netherlands", "NL", "+31"],
  ["New Caledonia", "NC", "+687"],
  ["New Zealand", "NZ", "+64"],
  ["Nicaragua", "NI", "+505"],
  ["Niger", "NE", "+227"],
  ["Nigeria", "NG", "+234"],
  ["Niue", "NU", "+683"],
  ["Norfolk Island", "NF", "+672"],
  ["North Korea", "KP", "+850"],
  ["North Macedonia", "MK", "+389"],
  ["Northern Mariana Islands", "MP", "+1670"],
  ["Norway", "NO", "+47"],
  ["Oman", "OM", "+968"],
  ["Pakistan", "PK", "+92"],
  ["Palau", "PW", "+680"],
  ["Palestine", "PS", "+970"],
  ["Panama", "PA", "+507"],
  ["Papua New Guinea", "PG", "+675"],
  ["Paraguay", "PY", "+595"],
  ["Peru", "PE", "+51"],
  ["Philippines", "PH", "+63"],
  ["Pitcairn Islands", "PN", "+64"],
  ["Poland", "PL", "+48"],
  ["Portugal", "PT", "+351"],
  ["Puerto Rico", "PR", "+1787"],
  ["Qatar", "QA", "+974"],
  ["Reunion", "RE", "+262"],
  ["Romania", "RO", "+40"],
  ["Russia", "RU", "+7"],
  ["Rwanda", "RW", "+250"],
  ["Saint Barthelemy", "BL", "+590"],
  ["Saint Helena", "SH", "+290"],
  ["Saint Kitts and Nevis", "KN", "+1869"],
  ["Saint Lucia", "LC", "+1758"],
  ["Saint Martin", "MF", "+590"],
  ["Saint Pierre and Miquelon", "PM", "+508"],
  ["Saint Vincent and the Grenadines", "VC", "+1784"],
  ["Samoa", "WS", "+685"],
  ["San Marino", "SM", "+378"],
  ["Sao Tome and Principe", "ST", "+239"],
  ["Saudi Arabia", "SA", "+966"],
  ["Senegal", "SN", "+221"],
  ["Serbia", "RS", "+381"],
  ["Seychelles", "SC", "+248"],
  ["Sierra Leone", "SL", "+232"],
  ["Singapore", "SG", "+65"],
  ["Sint Maarten", "SX", "+1721"],
  ["Slovakia", "SK", "+421"],
  ["Slovenia", "SI", "+386"],
  ["Solomon Islands", "SB", "+677"],
  ["Somalia", "SO", "+252"],
  ["South Africa", "ZA", "+27"],
  ["South Korea", "KR", "+82"],
  ["South Sudan", "SS", "+211"],
  ["Spain", "ES", "+34"],
  ["Sri Lanka", "LK", "+94"],
  ["Sudan", "SD", "+249"],
  ["Suriname", "SR", "+597"],
  ["Svalbard and Jan Mayen", "SJ", "+47"],
  ["Sweden", "SE", "+46"],
  ["Switzerland", "CH", "+41"],
  ["Syria", "SY", "+963"],
  ["Taiwan", "TW", "+886"],
  ["Tajikistan", "TJ", "+992"],
  ["Tanzania", "TZ", "+255"],
  ["Thailand", "TH", "+66"],
  ["Timor-Leste", "TL", "+670"],
  ["Togo", "TG", "+228"],
  ["Tokelau", "TK", "+690"],
  ["Tonga", "TO", "+676"],
  ["Trinidad and Tobago", "TT", "+1868"],
  ["Tunisia", "TN", "+216"],
  ["Turkey", "TR", "+90"],
  ["Turkmenistan", "TM", "+993"],
  ["Turks and Caicos Islands", "TC", "+1649"],
  ["Tuvalu", "TV", "+688"],
  ["Uganda", "UG", "+256"],
  ["Ukraine", "UA", "+380"],
  ["United Arab Emirates", "AE", "+971"],
  ["United Kingdom", "GB", "+44"],
  ["United States", "US", "+1"],
  ["United States Virgin Islands", "VI", "+1340"],
  ["Uruguay", "UY", "+598"],
  ["Uzbekistan", "UZ", "+998"],
  ["Vanuatu", "VU", "+678"],
  ["Vatican City", "VA", "+379"],
  ["Venezuela", "VE", "+58"],
  ["Vietnam", "VN", "+84"],
  ["Wallis and Futuna", "WF", "+681"],
  ["Western Sahara", "EH", "+212"],
  ["Yemen", "YE", "+967"],
  ["Zambia", "ZM", "+260"],
  ["Zimbabwe", "ZW", "+263"],
];

export const ALL_COUNTRIES: CountryEntry[] = RAW_COUNTRIES.map(
  ([name, iso2, dialCode]) => ({
    name,
    iso2,
    dialCode,
    flag: isoToFlag(iso2),
  })
);

const PRIMARY_ISO_BY_DIAL_CODE: Record<string, string> = {
  "+1": "US",
  "+7": "RU",
  "+44": "GB",
  "+61": "AU",
  "+64": "NZ",
  "+47": "NO",
  "+212": "MA",
  "+262": "RE",
  "+358": "FI",
  "+590": "GP",
  "+599": "CW",
  "+672": "NF",
};

const COUNTRIES_BY_DIAL_LENGTH = [...ALL_COUNTRIES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length
);

export const DEFAULT_COUNTRY =
  ALL_COUNTRIES.find((c) => c.iso2 === "IN") ?? ALL_COUNTRIES[0];

export const normalizeDialCode = (code?: string | null): string | null => {
  if (!code) return null;
  const digits = String(code).replace(/[^\d]/g, "");
  return digits ? `+${digits}` : null;
};

export const findCountryByIso = (iso2?: string | null): CountryEntry | null => {
  if (!iso2 || typeof iso2 !== "string") return null;
  const cleanIso = iso2.trim().toUpperCase();
  return ALL_COUNTRIES.find((c) => c.iso2 === cleanIso) ?? null;
};

export const findCountryByDialCode = (
  dialCode?: string | null,
  preferredIso2?: string | null
): CountryEntry | null => {
  const normalized = normalizeDialCode(dialCode);
  if (!normalized) return null;

  if (preferredIso2) {
    const cleanPref = preferredIso2.trim().toUpperCase();
    const exactMatch = ALL_COUNTRIES.find(
      (c) => c.dialCode === normalized && c.iso2 === cleanPref
    );
    if (exactMatch) return exactMatch;
  }

  const primaryIso = PRIMARY_ISO_BY_DIAL_CODE[normalized];
  if (primaryIso) {
    const primaryMatch = ALL_COUNTRIES.find(
      (c) => c.dialCode === normalized && c.iso2 === primaryIso
    );
    if (primaryMatch) return primaryMatch;
  }

  return ALL_COUNTRIES.find((c) => c.dialCode === normalized) ?? null;
};

export const findCountryFromPhone = (
  phone?: string | null
): CountryEntry | null => {
  if (!phone || typeof phone !== "string") return null;
  const cleaned = phone.trim().replace(/[\s\-().]/g, "");
  if (!cleaned.startsWith("+")) return null;

  for (const country of COUNTRIES_BY_DIAL_LENGTH) {
    if (cleaned.startsWith(country.dialCode)) {
      const primaryIso = PRIMARY_ISO_BY_DIAL_CODE[country.dialCode];
      if (primaryIso) {
        return findCountryByIso(primaryIso) ?? country;
      }
      return country;
    }
  }
  return null;
};

export const resolvePhoneWithCountry = ({
  rawNumber,
  countryIso,
  countryCode,
  defaultCountry = DEFAULT_COUNTRY,
  label = "phone number",
}: {
  rawNumber: string;
  countryIso?: string | null;
  countryCode?: string | null;
  defaultCountry?: CountryEntry;
  label?: string;
}): FormattedPhone => {
  let matchedCountry: CountryEntry | null = null;

  if (countryIso && String(countryIso).trim()) {
    matchedCountry = findCountryByIso(countryIso);
    if (!matchedCountry) {
      throw new AppError(`Invalid country ISO code for ${label}: ${countryIso}`, 400);
    }
  }

  if (countryCode && String(countryCode).trim()) {
    const byDial = findCountryByDialCode(countryCode, matchedCountry?.iso2);
    if (!byDial) {
      throw new AppError(`Invalid country dial code for ${label}: ${countryCode}`, 400);
    }
    if (!matchedCountry) {
      matchedCountry = byDial;
    }
  }

  const stripped = String(rawNumber ?? "").trim().replace(/[\s\-().]/g, "");
  if (stripped.startsWith("+")) {
    const digitsAll = stripped.slice(1).replace(/\D/g, "");
    if (!digitsAll) {
      throw new AppError(`Please provide a valid ${label}`, 400);
    }
    const fullPlus = `+${digitsAll}`;
    const country = matchedCountry ?? findCountryFromPhone(fullPlus) ?? defaultCountry;
    const localDigits = fullPlus.startsWith(country.dialCode)
      ? fullPlus.slice(country.dialCode.length)
      : digitsAll;
    if (localDigits.length < 4) {
      throw new AppError(`Please provide a valid ${label}`, 400);
    }
    return {
      e164: `${country.dialCode}${localDigits}`,
      spaced: `${country.dialCode} ${localDigits}`,
      localDigits,
      country,
    };
  }

  const localDigits = stripped.replace(/\D/g, "");
  if (!localDigits || localDigits.length < 4) {
    throw new AppError(`Please provide a valid ${label}`, 400);
  }
  const activeCountry = matchedCountry ?? defaultCountry;
  return {
    e164: `${activeCountry.dialCode}${localDigits}`,
    spaced: `${activeCountry.dialCode} ${localDigits}`,
    localDigits,
    country: activeCountry,
  };
};

export const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  "Asia/Kolkata": "IN",
  "Asia/Calcutta": "IN",
  "Asia/Dubai": "AE",
  "Asia/Muscat": "OM",
  "Asia/Riyadh": "SA",
  "Asia/Qatar": "QA",
  "Asia/Kuwait": "KW",
  "Asia/Bahrain": "BH",
  "Asia/Singapore": "SG",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Bangkok": "TH",
  "Asia/Jakarta": "ID",
  "Asia/Manila": "PH",
  "Asia/Ho_Chi_Minh": "VN",
  "Asia/Saigon": "VN",
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Shanghai": "CN",
  "Asia/Hong_Kong": "HK",
  "Asia/Taipei": "TW",
  "Asia/Dhaka": "BD",
  "Asia/Karachi": "PK",
  "Asia/Kathmandu": "NP",
  "Asia/Colombo": "LK",
  "Asia/Tehran": "IR",
  "Asia/Baghdad": "IQ",
  "Asia/Jerusalem": "IL",
  "Asia/Tel_Aviv": "IL",
  "Asia/Amman": "JO",
  "Asia/Beirut": "LB",
  "Asia/Almaty": "KZ",
  "Asia/Tashkent": "UZ",
  "Europe/London": "GB",
  "Europe/Dublin": "IE",
  "Europe/Paris": "FR",
  "Europe/Berlin": "DE",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL",
  "Europe/Brussels": "BE",
  "Europe/Zurich": "CH",
  "Europe/Vienna": "AT",
  "Europe/Stockholm": "SE",
  "Europe/Oslo": "NO",
  "Europe/Copenhagen": "DK",
  "Europe/Helsinki": "FI",
  "Europe/Warsaw": "PL",
  "Europe/Prague": "CZ",
  "Europe/Athens": "GR",
  "Europe/Lisbon": "PT",
  "Europe/Bucharest": "RO",
  "Europe/Budapest": "HU",
  "Europe/Kiev": "UA",
  "Europe/Kyiv": "UA",
  "Europe/Moscow": "RU",
  "Europe/Istanbul": "TR",
  "Asia/Istanbul": "TR",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "America/Phoenix": "US",
  "America/Anchorage": "US",
  "Pacific/Honolulu": "US",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Edmonton": "CA",
  "America/Winnipeg": "CA",
  "America/Halifax": "CA",
  "America/Mexico_City": "MX",
  "America/Sao_Paulo": "BR",
  "America/Argentina/Buenos_Aires": "AR",
  "America/Bogota": "CO",
  "America/Lima": "PE",
  "America/Santiago": "CL",
  "Africa/Cairo": "EG",
  "Africa/Johannesburg": "ZA",
  "Africa/Lagos": "NG",
  "Africa/Nairobi": "KE",
  "Africa/Casablanca": "MA",
  "Africa/Accra": "GH",
  "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU",
  "Australia/Brisbane": "AU",
  "Australia/Perth": "AU",
  "Australia/Adelaide": "AU",
  "Pacific/Auckland": "NZ",
};

export const findCountryByTimezone = (
  timezone?: string | null
): CountryEntry | null => {
  if (!timezone || typeof timezone !== "string") return null;
  const iso = TIMEZONE_TO_COUNTRY[timezone.trim()];
  return iso ? findCountryByIso(iso) : null;
};

export const resolveVendorCountry = (
  vendor?: {
    countryIso?: string | null;
    countryCode?: string | null;
    mobileNumber?: string | null;
  } | null
): CountryEntry => {
  if (!vendor) return DEFAULT_COUNTRY;
  if (vendor.countryIso) {
    const byIso = findCountryByIso(vendor.countryIso);
    if (byIso) return byIso;
  }
  if (vendor.countryCode) {
    const byDial = findCountryByDialCode(vendor.countryCode);
    if (byDial) return byDial;
  }
  if (vendor.mobileNumber) {
    const byPhone = findCountryFromPhone(vendor.mobileNumber);
    if (byPhone) return byPhone;
  }
  return DEFAULT_COUNTRY;
};

export const searchCountries = (search?: string | null): CountryEntry[] => {
  const q = search ? String(search).trim().toLowerCase() : "";
  if (!q) return ALL_COUNTRIES;
  const qNoPlus = q.startsWith("+") ? q.slice(1) : q;

  const scoreMatch = (c: CountryEntry) => {
    const name = c.name.toLowerCase();
    const iso = c.iso2.toLowerCase();
    const dial = c.dialCode.toLowerCase();
    if (name === q || iso === q || dial === q || (qNoPlus && dial === `+${qNoPlus}`)) return 0;
    if (name.startsWith(q)) return 1;
    if (dial.startsWith(q) || (qNoPlus && dial.startsWith(`+${qNoPlus}`))) return 2;
    return 3;
  };

  return ALL_COUNTRIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.iso2.toLowerCase().includes(q) ||
      c.dialCode.toLowerCase().includes(q) ||
      (qNoPlus && c.dialCode.slice(1).startsWith(qNoPlus))
  ).sort((a, b) => scoreMatch(a) - scoreMatch(b));
};
