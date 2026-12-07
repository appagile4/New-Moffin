import { ALL_COUNTRIES, type CountryCodeOption, findCountryByIso } from "./countryCodes";

export type WalletCurrency = string;

export interface CurrencyOption {
  code: string;
  name: string;
  symbol: string;
  flag: string;
  locale: string;
  decimals: number;
  rateFromInr: number;
  searchTerms?: string;
}

const INR_PER_USD = 84.5;
const INR_PER_EUR = 91.5;

const fromUsd = (unitsPerUsd: number): number => unitsPerUsd / INR_PER_USD;

type RawCurrencySpec = [
  code: string,
  name: string,
  symbol: string,
  flag: string,
  rateFromInr: number,
  decimals?: number,
  locale?: string,
  searchTerms?: string,
];

const RAW_CURRENCIES: readonly RawCurrencySpec[] = [
  ["INR", "Indian Rupee", "₹", "🇮🇳", 1, 2, "en-IN", "india rupee rs"],
  ["USD", "US Dollar", "$", "🇺🇸", 1 / INR_PER_USD, 2, "en-US", "united states america dollar"],
  ["EUR", "Euro", "€", "🇪🇺", 1 / INR_PER_EUR, 2, "en-US", "europe eurozone germany france italy spain"],
  ["GBP", "British Pound", "£", "🇬🇧", fromUsd(0.79), 2, "en-GB", "uk united kingdom britain pound sterling"],
  ["AED", "UAE Dirham", "AED", "🇦🇪", fromUsd(3.6725), 2, "en-US", "dubai uae united arab emirates dirham"],
  ["SAR", "Saudi Riyal", "SAR", "🇸🇦", fromUsd(3.75), 2, "en-US", "saudi arabia riyal"],
  ["QAR", "Qatari Riyal", "QAR", "🇶🇦", fromUsd(3.64), 2, "en-US", "qatar riyal"],
  ["KWD", "Kuwaiti Dinar", "KWD", "🇰🇼", fromUsd(0.307), 3, "en-US", "kuwait dinar"],
  ["BHD", "Bahraini Dinar", "BHD", "🇧🇭", fromUsd(0.376), 3, "en-US", "bahrain dinar"],
  ["OMR", "Omani Rial", "OMR", "🇴🇲", fromUsd(0.3845), 3, "en-US", "oman rial"],
  ["SGD", "Singapore Dollar", "S$", "🇸🇬", fromUsd(1.34), 2, "en-US", "singapore dollar"],
  ["AUD", "Australian Dollar", "A$", "🇦🇺", fromUsd(1.54), 2, "en-US", "australia dollar"],
  ["CAD", "Canadian Dollar", "C$", "🇨🇦", fromUsd(1.4), 2, "en-US", "canada dollar"],
  ["CHF", "Swiss Franc", "CHF", "🇨🇭", fromUsd(0.88), 2, "en-US", "switzerland swiss franc"],
  ["JPY", "Japanese Yen", "¥", "🇯🇵", fromUsd(152), 0, "en-US", "japan yen"],
  ["CNY", "Chinese Yuan", "CN¥", "🇨🇳", fromUsd(7.24), 2, "en-US", "china renminbi yuan rmb"],
  ["AFN", "Afghan Afghani", "AFN", "🇦🇫", fromUsd(68), 2, "en-US", "afghanistan"],
  ["ALL", "Albanian Lek", "ALL", "🇦🇱", fromUsd(92), 2, "en-US", "albania"],
  ["AMD", "Armenian Dram", "AMD", "🇦🇲", fromUsd(388), 2, "en-US", "armenia"],
  ["ANG", "Netherlands Antillean Guilder", "ANG", "🇨🇼", fromUsd(1.79), 2, "en-US", "curacao sint maarten"],
  ["AOA", "Angolan Kwanza", "AOA", "🇦🇴", fromUsd(912), 2, "en-US", "angola"],
  ["ARS", "Argentine Peso", "ARS", "🇦🇷", fromUsd(1010), 2, "en-US", "argentina"],
  ["AWG", "Aruban Florin", "AWG", "🇦🇼", fromUsd(1.79), 2, "en-US", "aruba"],
  ["AZN", "Azerbaijani Manat", "AZN", "🇦🇿", fromUsd(1.7), 2, "en-US", "azerbaijan"],
  ["BAM", "Bosnia-Herzegovina Mark", "BAM", "🇧🇦", fromUsd(1.8), 2, "en-US", "bosnia herzegovina"],
  ["BBD", "Barbadian Dollar", "BBD", "🇧🇧", fromUsd(2), 2, "en-US", "barbados"],
  ["BDT", "Bangladeshi Taka", "৳", "🇧🇩", fromUsd(119.5), 2, "en-IN", "bangladesh taka"],
  ["BGN", "Bulgarian Lev", "BGN", "🇧🇬", fromUsd(1.8), 2, "en-US", "bulgaria"],
  ["BIF", "Burundian Franc", "BIF", "🇧🇮", fromUsd(2900), 0, "en-US", "burundi"],
  ["BMD", "Bermudian Dollar", "BMD", "🇧🇲", fromUsd(1), 2, "en-US", "bermuda"],
  ["BND", "Brunei Dollar", "BND", "🇧🇳", fromUsd(1.34), 2, "en-US", "brunei"],
  ["BOB", "Bolivian Boliviano", "BOB", "🇧🇴", fromUsd(6.91), 2, "en-US", "bolivia"],
  ["BRL", "Brazilian Real", "R$", "🇧🇷", fromUsd(5.8), 2, "en-US", "brazil real"],
  ["BSD", "Bahamian Dollar", "BSD", "🇧🇸", fromUsd(1), 2, "en-US", "bahamas"],
  ["BTN", "Bhutanese Ngultrum", "BTN", "🇧🇹", 1, 2, "en-IN", "bhutan"],
  ["BWP", "Botswanan Pula", "BWP", "🇧🇼", fromUsd(13.6), 2, "en-US", "botswana"],
  ["BYN", "Belarusian Ruble", "BYN", "🇧🇾", fromUsd(3.27), 2, "en-US", "belarus"],
  ["BZD", "Belize Dollar", "BZD", "🇧🇿", fromUsd(2), 2, "en-US", "belize"],
  ["CDF", "Congolese Franc", "CDF", "🇨🇩", fromUsd(2850), 2, "en-US", "congo drc"],
  ["CLP", "Chilean Peso", "CLP", "🇨🇱", fromUsd(970), 0, "en-US", "chile"],
  ["COP", "Colombian Peso", "COP", "🇨🇴", fromUsd(4380), 0, "en-US", "colombia"],
  ["CRC", "Costa Rican Colón", "₡", "🇨🇷", fromUsd(510), 2, "en-US", "costa rica"],
  ["CUP", "Cuban Peso", "CUP", "🇨🇺", fromUsd(24), 2, "en-US", "cuba"],
  ["CVE", "Cape Verdean Escudo", "CVE", "🇨🇻", fromUsd(102), 2, "en-US", "cape verde"],
  ["CZK", "Czech Koruna", "Kč", "🇨🇿", fromUsd(23.8), 2, "en-US", "czech republic czechia"],
  ["DJF", "Djiboutian Franc", "DJF", "🇩🇯", fromUsd(177.7), 0, "en-US", "djibouti"],
  ["DKK", "Danish Krone", "kr", "🇩🇰", fromUsd(6.92), 2, "en-US", "denmark greenland faroe"],
  ["DOP", "Dominican Peso", "DOP", "🇩🇴", fromUsd(60.2), 2, "en-US", "dominican republic"],
  ["DZD", "Algerian Dinar", "DZD", "🇩🇿", fromUsd(133.5), 2, "en-US", "algeria"],
  ["EGP", "Egyptian Pound", "EGP", "🇪🇬", fromUsd(49.5), 2, "en-US", "egypt"],
  ["ERN", "Eritrean Nakfa", "ERN", "🇪🇷", fromUsd(15), 2, "en-US", "eritrea"],
  ["ETB", "Ethiopian Birr", "ETB", "🇪🇹", fromUsd(124), 2, "en-US", "ethiopia"],
  ["FJD", "Fijian Dollar", "FJ$", "🇫🇯", fromUsd(2.26), 2, "en-US", "fiji"],
  ["FKP", "Falkland Islands Pound", "FKP", "🇫🇰", fromUsd(0.79), 2, "en-US", "falkland islands"],
  ["GEL", "Georgian Lari", "₾", "🇬🇪", fromUsd(2.73), 2, "en-US", "georgia"],
  ["GHS", "Ghanaian Cedi", "₵", "🇬🇭", fromUsd(15.6), 2, "en-US", "ghana"],
  ["GIP", "Gibraltar Pound", "GIP", "🇬🇮", fromUsd(0.79), 2, "en-US", "gibraltar"],
  ["GMD", "Gambian Dalasi", "GMD", "🇬🇲", fromUsd(71), 2, "en-US", "gambia"],
  ["GNF", "Guinean Franc", "GNF", "🇬🇳", fromUsd(8600), 0, "en-US", "guinea"],
  ["GTQ", "Guatemalan Quetzal", "GTQ", "🇬🇹", fromUsd(7.72), 2, "en-US", "guatemala"],
  ["GYD", "Guyanese Dollar", "GYD", "🇬🇾", fromUsd(209), 2, "en-US", "guyana"],
  ["HKD", "Hong Kong Dollar", "HK$", "🇭🇰", fromUsd(7.78), 2, "en-US", "hong kong"],
  ["HNL", "Honduran Lempira", "HNL", "🇭🇳", fromUsd(25.2), 2, "en-US", "honduras"],
  ["HTG", "Haitian Gourde", "HTG", "🇭🇹", fromUsd(131.5), 2, "en-US", "haiti"],
  ["HUF", "Hungarian Forint", "Ft", "🇭🇺", fromUsd(382), 0, "en-US", "hungary"],
  ["IDR", "Indonesian Rupiah", "Rp", "🇮🇩", fromUsd(15850), 0, "en-US", "indonesia rupiah"],
  ["ILS", "Israeli New Shekel", "₪", "🇮🇱", fromUsd(3.72), 2, "en-US", "israel palestine shekel"],
  ["IQD", "Iraqi Dinar", "IQD", "🇮🇶", fromUsd(1310), 0, "en-US", "iraq"],
  ["IRR", "Iranian Rial", "IRR", "🇮🇷", fromUsd(42000), 0, "en-US", "iran"],
  ["ISK", "Icelandic Króna", "ISK", "🇮🇸", fromUsd(138), 0, "en-US", "iceland"],
  ["JMD", "Jamaican Dollar", "J$", "🇯🇲", fromUsd(157), 2, "en-US", "jamaica"],
  ["JOD", "Jordanian Dinar", "JOD", "🇯🇴", fromUsd(0.709), 3, "en-US", "jordan"],
  ["KES", "Kenyan Shilling", "KES", "🇰🇪", fromUsd(129), 2, "en-US", "kenya shilling"],
  ["KGS", "Kyrgyzstani Som", "KGS", "🇰🇬", fromUsd(86.5), 2, "en-US", "kyrgyzstan"],
  ["KHR", "Cambodian Riel", "KHR", "🇰🇭", fromUsd(4050), 0, "en-US", "cambodia"],
  ["KMF", "Comorian Franc", "KMF", "🇰🇲", fromUsd(456), 0, "en-US", "comoros"],
  ["KPW", "North Korean Won", "KPW", "🇰🇵", fromUsd(900), 0, "en-US", "north korea"],
  ["KRW", "South Korean Won", "₩", "🇰🇷", fromUsd(1395), 0, "en-US", "south korea won"],
  ["KYD", "Cayman Islands Dollar", "KYD", "🇰🇾", fromUsd(0.83), 2, "en-US", "cayman islands"],
  ["KZT", "Kazakhstani Tenge", "₸", "🇰🇿", fromUsd(495), 2, "en-US", "kazakhstan"],
  ["LAK", "Laotian Kip", "LAK", "🇱🇦", fromUsd(21900), 0, "en-US", "laos"],
  ["LBP", "Lebanese Pound", "LBP", "🇱🇧", fromUsd(89500), 0, "en-US", "lebanon"],
  ["LKR", "Sri Lankan Rupee", "LKR", "🇱🇰", fromUsd(292), 2, "en-IN", "sri lanka rupee"],
  ["LRD", "Liberian Dollar", "LRD", "🇱🇷", fromUsd(185), 2, "en-US", "liberia"],
  ["LSL", "Lesotho Loti", "LSL", "🇱🇸", fromUsd(18.1), 2, "en-US", "lesotho"],
  ["LYD", "Libyan Dinar", "LYD", "🇱🇾", fromUsd(4.85), 2, "en-US", "libya"],
  ["MAD", "Moroccan Dirham", "MAD", "🇲🇦", fromUsd(9.95), 2, "en-US", "morocco western sahara"],
  ["MDL", "Moldovan Leu", "MDL", "🇲🇩", fromUsd(18.1), 2, "en-US", "moldova"],
  ["MGA", "Malagasy Ariary", "MGA", "🇲🇬", fromUsd(4650), 0, "en-US", "madagascar"],
  ["MKD", "Macedonian Denar", "MKD", "🇲🇰", fromUsd(57), 2, "en-US", "north macedonia"],
  ["MMK", "Myanmar Kyat", "MMK", "🇲🇲", fromUsd(2100), 0, "en-US", "myanmar burma"],
  ["MNT", "Mongolian Tugrik", "₮", "🇲🇳", fromUsd(3410), 0, "en-US", "mongolia"],
  ["MOP", "Macanese Pataca", "MOP", "🇲🇴", fromUsd(8.01), 2, "en-US", "macau"],
  ["MRU", "Mauritanian Ouguiya", "MRU", "🇲🇷", fromUsd(39.8), 2, "en-US", "mauritania"],
  ["MUR", "Mauritian Rupee", "MUR", "🇲🇺", fromUsd(46.5), 2, "en-US", "mauritius"],
  ["MVR", "Maldivian Rufiyaa", "MVR", "🇲🇻", fromUsd(15.4), 2, "en-US", "maldives"],
  ["MWK", "Malawian Kwacha", "MWK", "🇲🇼", fromUsd(1735), 2, "en-US", "malawi"],
  ["MXN", "Mexican Peso", "MX$", "🇲🇽", fromUsd(20.2), 2, "en-US", "mexico peso"],
  ["MYR", "Malaysian Ringgit", "RM", "🇲🇾", fromUsd(4.44), 2, "en-US", "malaysia ringgit"],
  ["MZN", "Mozambican Metical", "MZN", "🇲🇿", fromUsd(63.9), 2, "en-US", "mozambique"],
  ["NAD", "Namibian Dollar", "NAD", "🇳🇦", fromUsd(18.1), 2, "en-US", "namibia"],
  ["NGN", "Nigerian Naira", "₦", "🇳🇬", fromUsd(1660), 2, "en-US", "nigeria naira"],
  ["NIO", "Nicaraguan Córdoba", "NIO", "🇳🇮", fromUsd(36.8), 2, "en-US", "nicaragua"],
  ["NOK", "Norwegian Krone", "NOK", "🇳🇴", fromUsd(11.05), 2, "en-US", "norway svalbard"],
  ["NPR", "Nepalese Rupee", "NPR", "🇳🇵", 1.6, 2, "en-IN", "nepal rupee"],
  ["NZD", "New Zealand Dollar", "NZ$", "🇳🇿", fromUsd(1.69), 2, "en-US", "new zealand cook islands niue pitcairn tokelau"],
  ["PAB", "Panamanian Balboa", "PAB", "🇵🇦", fromUsd(1), 2, "en-US", "panama"],
  ["PEN", "Peruvian Sol", "S/", "🇵🇪", fromUsd(3.78), 2, "en-US", "peru sol"],
  ["PGK", "Papua New Guinean Kina", "PGK", "🇵🇬", fromUsd(4), 2, "en-US", "papua new guinea"],
  ["PHP", "Philippine Peso", "₱", "🇵🇭", fromUsd(58.6), 2, "en-US", "philippines peso"],
  ["PKR", "Pakistani Rupee", "PKR", "🇵🇰", fromUsd(277.8), 2, "en-IN", "pakistan rupee"],
  ["PLN", "Polish Złoty", "zł", "🇵🇱", fromUsd(4.05), 2, "en-US", "poland zloty"],
  ["PYG", "Paraguayan Guaraní", "PYG", "🇵🇾", fromUsd(7800), 0, "en-US", "paraguay"],
  ["RON", "Romanian Leu", "RON", "🇷🇴", fromUsd(4.62), 2, "en-US", "romania"],
  ["RSD", "Serbian Dinar", "RSD", "🇷🇸", fromUsd(108.5), 2, "en-US", "serbia"],
  ["RUB", "Russian Ruble", "₽", "🇷🇺", fromUsd(98), 2, "en-US", "russia ruble"],
  ["RWF", "Rwandan Franc", "RWF", "🇷🇼", fromUsd(1365), 0, "en-US", "rwanda"],
  ["SBD", "Solomon Islands Dollar", "SBD", "🇸🇧", fromUsd(8.4), 2, "en-US", "solomon islands"],
  ["SCR", "Seychellois Rupee", "SCR", "🇸🇨", fromUsd(13.8), 2, "en-US", "seychelles"],
  ["SDG", "Sudanese Pound", "SDG", "🇸🇩", fromUsd(601), 2, "en-US", "sudan"],
  ["SEK", "Swedish Krona", "SEK", "🇸🇪", fromUsd(10.85), 2, "en-US", "sweden"],
  ["SHP", "Saint Helena Pound", "SHP", "🇸🇭", fromUsd(0.79), 2, "en-US", "saint helena"],
  ["SLE", "Sierra Leonean Leone", "SLE", "🇸🇱", fromUsd(22.6), 2, "en-US", "sierra leone"],
  ["SOS", "Somali Shilling", "SOS", "🇸🇴", fromUsd(571), 2, "en-US", "somalia"],
  ["SRD", "Surinamese Dollar", "SRD", "🇸🇷", fromUsd(35.3), 2, "en-US", "suriname"],
  ["SSP", "South Sudanese Pound", "SSP", "🇸🇸", fromUsd(3350), 2, "en-US", "south sudan"],
  ["STN", "São Tomé & Príncipe Dobra", "STN", "🇸🇹", fromUsd(22.7), 2, "en-US", "sao tome"],
  ["SYP", "Syrian Pound", "SYP", "🇸🇾", fromUsd(13000), 0, "en-US", "syria"],
  ["SZL", "Swazi Lilangeni", "SZL", "🇸🇿", fromUsd(18.1), 2, "en-US", "eswatini swaziland"],
  ["THB", "Thai Baht", "฿", "🇹🇭", fromUsd(34.3), 2, "en-US", "thailand baht"],
  ["TJS", "Tajikistani Somoni", "TJS", "🇹🇯", fromUsd(10.65), 2, "en-US", "tajikistan"],
  ["TMT", "Turkmenistani Manat", "TMT", "🇹🇲", fromUsd(3.5), 2, "en-US", "turkmenistan"],
  ["TND", "Tunisian Dinar", "TND", "🇹🇳", fromUsd(3.13), 3, "en-US", "tunisia"],
  ["TOP", "Tongan Paʻanga", "TOP", "🇹🇴", fromUsd(2.35), 2, "en-US", "tonga"],
  ["TRY", "Turkish Lira", "₺", "🇹🇷", fromUsd(34.5), 2, "en-US", "turkey turkiye lira"],
  ["TTD", "Trinidad & Tobago Dollar", "TTD", "🇹🇹", fromUsd(6.78), 2, "en-US", "trinidad tobago"],
  ["TWD", "New Taiwan Dollar", "NT$", "🇹🇼", fromUsd(32.4), 2, "en-US", "taiwan dollar"],
  ["TZS", "Tanzanian Shilling", "TZS", "🇹🇿", fromUsd(2640), 0, "en-US", "tanzania"],
  ["UAH", "Ukrainian Hryvnia", "₴", "🇺🇦", fromUsd(41.4), 2, "en-US", "ukraine"],
  ["UGX", "Ugandan Shilling", "UGX", "🇺🇬", fromUsd(3680), 0, "en-US", "uganda"],
  ["UYU", "Uruguayan Peso", "UYU", "🇺🇾", fromUsd(42.5), 2, "en-US", "uruguay"],
  ["UZS", "Uzbekistani Som", "UZS", "🇺🇿", fromUsd(12850), 0, "en-US", "uzbekistan"],
  ["VES", "Venezuelan Bolívar", "VES", "🇻🇪", fromUsd(46), 2, "en-US", "venezuela"],
  ["VND", "Vietnamese Dong", "₫", "🇻🇳", fromUsd(25400), 0, "en-US", "vietnam dong"],
  ["VUV", "Vanuatu Vatu", "VUV", "🇻🇺", fromUsd(120), 0, "en-US", "vanuatu"],
  ["WST", "Samoan Tala", "WST", "🇼🇸", fromUsd(2.74), 2, "en-US", "samoa"],
  ["XAF", "Central African CFA Franc", "XAF", "🇨🇲", fromUsd(608), 0, "en-US", "cameroon chad congo gabon central african"],
  ["XCD", "East Caribbean Dollar", "XCD", "🇦🇬", fromUsd(2.7), 2, "en-US", "antigua dominica grenada saint kitts saint lucia"],
  ["XOF", "West African CFA Franc", "XOF", "🇸🇳", fromUsd(608), 0, "en-US", "senegal benin burkina mali niger togo ivory coast"],
  ["XPF", "CFP Franc", "XPF", "🇵🇫", fromUsd(110.5), 0, "en-US", "french polynesia new caledonia wallis"],
  ["YER", "Yemeni Rial", "YER", "🇾🇪", fromUsd(250), 0, "en-US", "yemen"],
  ["ZAR", "South African Rand", "R", "🇿🇦", fromUsd(18.1), 2, "en-US", "south africa rand"],
  ["ZMW", "Zambian Kwacha", "ZMW", "🇿🇲", fromUsd(27.2), 2, "en-US", "zambia"],
  ["ZWL", "Zimbabwean Dollar", "ZWL", "🇿🇼", fromUsd(25.6), 2, "en-US", "zimbabwe"],
];

export const ALL_CURRENCIES: CurrencyOption[] = RAW_CURRENCIES.map(
  ([code, name, symbol, flag, rateFromInr, decimals = 2, locale = "en-US", searchTerms]) => ({
    code,
    name,
    symbol,
    flag,
    decimals,
    locale,
    rateFromInr,
    searchTerms,
  })
);

const CURRENCY_BY_CODE = new Map<string, CurrencyOption>(
  ALL_CURRENCIES.map((c) => [c.code, c])
);

export const FALLBACK_CURRENCY = CURRENCY_BY_CODE.get("INR")!;

const COUNTRY_ISO_TO_CURRENCY: Record<string, string> = {
  AF: "AFN",
  AX: "EUR",
  AL: "ALL",
  DZ: "DZD",
  AS: "USD",
  AD: "EUR",
  AO: "AOA",
  AI: "XCD",
  AQ: "USD",
  AG: "XCD",
  AR: "ARS",
  AM: "AMD",
  AW: "AWG",
  AU: "AUD",
  AT: "EUR",
  AZ: "AZN",
  BS: "BSD",
  BH: "BHD",
  BD: "BDT",
  BB: "BBD",
  BY: "BYN",
  BE: "EUR",
  BZ: "BZD",
  BJ: "XOF",
  BM: "BMD",
  BT: "BTN",
  BO: "BOB",
  BQ: "USD",
  BA: "BAM",
  BW: "BWP",
  BR: "BRL",
  IO: "USD",
  VG: "USD",
  BN: "BND",
  BG: "BGN",
  BF: "XOF",
  BI: "BIF",
  KH: "KHR",
  CM: "XAF",
  CA: "CAD",
  CV: "CVE",
  KY: "KYD",
  CF: "XAF",
  TD: "XAF",
  CL: "CLP",
  CN: "CNY",
  CX: "AUD",
  CC: "AUD",
  CO: "COP",
  KM: "KMF",
  CG: "XAF",
  CD: "CDF",
  CK: "NZD",
  CR: "CRC",
  CI: "XOF",
  HR: "EUR",
  CU: "CUP",
  CW: "ANG",
  CY: "EUR",
  CZ: "CZK",
  DK: "DKK",
  DJ: "DJF",
  DM: "XCD",
  DO: "DOP",
  EC: "USD",
  EG: "EGP",
  SV: "USD",
  GQ: "XAF",
  ER: "ERN",
  EE: "EUR",
  SZ: "SZL",
  ET: "ETB",
  FK: "FKP",
  FO: "DKK",
  FJ: "FJD",
  FI: "EUR",
  FR: "EUR",
  GF: "EUR",
  PF: "XPF",
  GA: "XAF",
  GM: "GMD",
  GE: "GEL",
  DE: "EUR",
  GH: "GHS",
  GI: "GIP",
  GR: "EUR",
  GL: "DKK",
  GD: "XCD",
  GP: "EUR",
  GU: "USD",
  GT: "GTQ",
  GG: "GBP",
  GN: "GNF",
  GW: "XOF",
  GY: "GYD",
  HT: "HTG",
  HN: "HNL",
  HK: "HKD",
  HU: "HUF",
  IS: "ISK",
  IN: "INR",
  ID: "IDR",
  IR: "IRR",
  IQ: "IQD",
  IE: "EUR",
  IM: "GBP",
  IL: "ILS",
  IT: "EUR",
  JM: "JMD",
  JP: "JPY",
  JE: "GBP",
  JO: "JOD",
  KZ: "KZT",
  KE: "KES",
  KI: "AUD",
  XK: "EUR",
  KW: "KWD",
  KG: "KGS",
  LA: "LAK",
  LV: "EUR",
  LB: "LBP",
  LS: "LSL",
  LR: "LRD",
  LY: "LYD",
  LI: "CHF",
  LT: "EUR",
  LU: "EUR",
  MO: "MOP",
  MG: "MGA",
  MW: "MWK",
  MY: "MYR",
  MV: "MVR",
  ML: "XOF",
  MT: "EUR",
  MH: "USD",
  MQ: "EUR",
  MR: "MRU",
  MU: "MUR",
  YT: "EUR",
  MX: "MXN",
  FM: "USD",
  MD: "MDL",
  MC: "EUR",
  MN: "MNT",
  ME: "EUR",
  MS: "XCD",
  MA: "MAD",
  MZ: "MZN",
  MM: "MMK",
  NA: "NAD",
  NR: "AUD",
  NP: "NPR",
  NL: "EUR",
  NC: "XPF",
  NZ: "NZD",
  NI: "NIO",
  NE: "XOF",
  NG: "NGN",
  NU: "NZD",
  NF: "AUD",
  KP: "KPW",
  MK: "MKD",
  MP: "USD",
  NO: "NOK",
  OM: "OMR",
  PK: "PKR",
  PW: "USD",
  PS: "ILS",
  PA: "PAB",
  PG: "PGK",
  PY: "PYG",
  PE: "PEN",
  PH: "PHP",
  PN: "NZD",
  PL: "PLN",
  PT: "EUR",
  PR: "USD",
  QA: "QAR",
  RE: "EUR",
  RO: "RON",
  RU: "RUB",
  RW: "RWF",
  BL: "EUR",
  SH: "SHP",
  KN: "XCD",
  LC: "XCD",
  MF: "EUR",
  PM: "EUR",
  VC: "XCD",
  WS: "WST",
  SM: "EUR",
  ST: "STN",
  SA: "SAR",
  SN: "XOF",
  RS: "RSD",
  SC: "SCR",
  SL: "SLE",
  SG: "SGD",
  SX: "ANG",
  SK: "EUR",
  SI: "EUR",
  SB: "SBD",
  SO: "SOS",
  ZA: "ZAR",
  KR: "KRW",
  SS: "SSP",
  ES: "EUR",
  LK: "LKR",
  SD: "SDG",
  SR: "SRD",
  SJ: "NOK",
  SE: "SEK",
  CH: "CHF",
  SY: "SYP",
  TW: "TWD",
  TJ: "TJS",
  TZ: "TZS",
  TH: "THB",
  TL: "USD",
  TG: "XOF",
  TK: "NZD",
  TO: "TOP",
  TT: "TTD",
  TN: "TND",
  TR: "TRY",
  TM: "TMT",
  TC: "USD",
  TV: "AUD",
  UG: "UGX",
  UA: "UAH",
  AE: "AED",
  GB: "GBP",
  US: "USD",
  VI: "USD",
  UY: "UYU",
  UZ: "UZS",
  VU: "VUV",
  VA: "EUR",
  VE: "VES",
  VN: "VND",
  WF: "XPF",
  EH: "MAD",
  YE: "YER",
  ZM: "ZMW",
  ZW: "ZWL",
};

const DIAL_CODE_ENTRIES: readonly [string, string][] = ALL_COUNTRIES.map(
  (c) => [c.dialCode, COUNTRY_ISO_TO_CURRENCY[c.iso2] ?? "INR"] as [string, string]
).sort((a, b) => b[0].length - a[0].length);

export const normalizeCurrencyCode = (code?: string | null): string => {
  const clean = (code || "").trim().toUpperCase();
  return CURRENCY_BY_CODE.has(clean) ? clean : "INR";
};

export const getCurrencyInfo = (code?: string | null): CurrencyOption => {
  const normalized = normalizeCurrencyCode(code);
  return CURRENCY_BY_CODE.get(normalized) ?? FALLBACK_CURRENCY;
};

export const resolveVendorCountry = (vendor?: {
  countryIso?: string | null;
  countryName?: string | null;
  countryCode?: string | null;
  mobileNumber?: string | null;
} | null): CountryCodeOption | null => {
  if (!vendor) return null;

  const byIso = findCountryByIso(vendor.countryIso);
  if (byIso) return byIso;

  const nameClean = (vendor.countryName || "").trim().toLowerCase();
  if (nameClean) {
    const byName = ALL_COUNTRIES.find(
      (c) => c.name.toLowerCase() === nameClean
    );
    if (byName) return byName;
  }

  const dial = (vendor.countryCode || "").trim();
  if (dial) {
    const normalizedDial = dial.startsWith("+") ? dial : `+${dial}`;
    const matches = ALL_COUNTRIES.filter((c) => c.dialCode === normalizedDial);
    if (matches.length === 1) return matches[0];
    if (normalizedDial === "+1") {
      return findCountryByIso("US");
    }
    if (normalizedDial === "+44") {
      return findCountryByIso("GB");
    }
    if (normalizedDial === "+7") {
      return findCountryByIso("RU");
    }
    if (matches.length > 0) return matches[0];
  }

  const mobileClean = (vendor.mobileNumber || "").trim();
  if (mobileClean.startsWith("+")) {
    const sorted = [...ALL_COUNTRIES].sort(
      (a, b) => b.dialCode.length - a.dialCode.length
    );
    const matched = sorted.find((c) => mobileClean.startsWith(c.dialCode));
    if (matched) return matched;
  }

  return null;
};

/**
 * Resolves the default currency code from the vendor's country ISO or phone dial code.
 */
export const getDefaultCurrencyForVendor = (vendor?: {
  countryIso?: string | null;
  countryName?: string | null;
  countryCode?: string | null;
  mobileNumber?: string | null;
} | null): string => {
  const iso = (vendor?.countryIso || "").trim().toUpperCase();
  if (iso && COUNTRY_ISO_TO_CURRENCY[iso]) {
    return normalizeCurrencyCode(COUNTRY_ISO_TO_CURRENCY[iso]);
  }

  const resolvedCountry = resolveVendorCountry(vendor);
  if (resolvedCountry && COUNTRY_ISO_TO_CURRENCY[resolvedCountry.iso2]) {
    return normalizeCurrencyCode(COUNTRY_ISO_TO_CURRENCY[resolvedCountry.iso2]);
  }

  const rawDial = (vendor?.countryCode || vendor?.mobileNumber || "").trim();
  if (rawDial) {
    const normalizedDial = rawDial.startsWith("+") ? rawDial : `+${rawDial}`;
    if (normalizedDial === "+1") return "USD";
    if (normalizedDial === "+44") return "GBP";
    if (normalizedDial === "+91") return "INR";
    const matched = DIAL_CODE_ENTRIES.find(([prefix]) =>
      normalizedDial.startsWith(prefix)
    );
    if (matched) {
      return normalizeCurrencyCode(matched[1]);
    }
  }

  return "INR";
};

/**
 * Returns 3 distinct default Balance Hero Card currencies centered on the vendor's default currency.
 */
export const getDefaultHeroCurrencies = (
  defaultCurrency: string
): [string, string, string] => {
  const primary = normalizeCurrencyCode(defaultCurrency);
  const candidates = ["INR", "USD", "EUR", "AED", "GBP"];
  const picked: string[] = [primary];

  for (const code of candidates) {
    if (picked.length >= 3) break;
    if (!picked.includes(code)) {
      picked.push(code);
    }
  }

  return [picked[0], picked[1], picked[2]];
};

export const normalizeHeroCurrencies = (
  currencies: readonly (string | null | undefined)[] | null | undefined,
  defaultCurrency: string
): [string, string, string] => {
  const defaults = getDefaultHeroCurrencies(defaultCurrency);
  const result: string[] = [];

  for (const raw of currencies ?? []) {
    const norm = normalizeCurrencyCode(raw);
    if (!result.includes(norm)) {
      result.push(norm);
    }
    if (result.length >= 3) break;
  }

  for (const fallback of defaults) {
    if (result.length >= 3) break;
    if (!result.includes(fallback)) {
      result.push(fallback);
    }
  }

  return [result[0], result[1], result[2]];
};

export const convertInrToCurrency = (
  amountInr: number,
  currencyCode: string
): number => {
  const info = getCurrencyInfo(currencyCode);
  return (Number(amountInr) || 0) * info.rateFromInr;
};

const NUMBER_FORMATTER_CACHE = new Map<string, Intl.NumberFormat>();

const getNumberFormatter = (
  locale: string,
  minDigits: number,
  maxDigits: number
): Intl.NumberFormat | null => {
  const key = `${locale}|${minDigits}|${maxDigits}`;
  const cached = NUMBER_FORMATTER_CACHE.get(key);
  if (cached) return cached;

  try {
    const formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: minDigits,
      maximumFractionDigits: maxDigits,
    });
    NUMBER_FORMATTER_CACHE.set(key, formatter);
    return formatter;
  } catch {
    return null;
  }
};

export const formatAmountForCurrency = (
  amountInr: number,
  currencyCode: string,
  options?: { maximumFractionDigits?: number; minimumFractionDigits?: number }
): string => {
  const info = getCurrencyInfo(currencyCode);
  const converted = (Number(amountInr) || 0) * info.rateFromInr;
  const maxDigits = options?.maximumFractionDigits ?? info.decimals;
  const minDigits = Math.min(
    options?.minimumFractionDigits ?? info.decimals,
    maxDigits
  );

  const formatter = getNumberFormatter(info.locale, minDigits, maxDigits);
  const formatted = formatter
    ? formatter.format(converted)
    : converted.toFixed(maxDigits);

  return `${info.symbol} ${formatted}`;
};

export const formatSecondaryEquivalent = (
  amountInr: number,
  currencyCode: string,
  heroCurrencies?: readonly string[]
): string => {
  const active = normalizeCurrencyCode(currencyCode);
  let targetCode = "INR";

  if (active === "INR") {
    const otherHero = (heroCurrencies ?? []).find(
      (c) => normalizeCurrencyCode(c) !== "INR"
    );
    targetCode = otherHero ? normalizeCurrencyCode(otherHero) : "USD";
  }

  return `~ ${formatAmountForCurrency(amountInr, targetCode)} ${targetCode}`;
};
