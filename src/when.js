// times are kept as one moment and shown in the reader's own time zone
export const saleTime = (ms, zone) => new Date(ms).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).replace(/^(\w+),/, "$1");

export function countdown(ms) {
  if (ms <= 0) return "";
  const s = Math.ceil(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  if (d) return `${d}d ${h}h`;
  return h ? `${h}h ${m}m` : `${m}:${String(s % 60).padStart(2, "0")}`;
}

// the value a date and time box wants, in this device's own time
export const toBox = (ms) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

const ZONES = { Singapore: "SGD", Kuala_Lumpur: "MYR", Kuching: "MYR", Jakarta: "IDR", Makassar: "IDR", Jayapura: "IDR", Pontianak: "IDR", Bangkok: "THB", Manila: "PHP", Ho_Chi_Minh: "VND", Saigon: "VND", Brunei: "BND", Phnom_Penh: "KHR", Vientiane: "LAK", Yangon: "MMK", Rangoon: "MMK", Seoul: "KRW", Tokyo: "JPY", Taipei: "TWD", Hong_Kong: "HKD", Shanghai: "CNY", Kolkata: "INR", Calcutta: "INR", Sydney: "AUD", Melbourne: "AUD", Brisbane: "AUD", Perth: "AUD", Adelaide: "AUD", Auckland: "NZD", London: "GBP" };
export function guessCurrency(zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  return ZONES[zone.split("/").at(-1)] ?? (zone.startsWith("Europe/") ? "EUR" : zone.startsWith("America/") ? "USD" : "SGD");
}
export const CURRENCY_NAMES = { SGD: "Singapore dollars", MYR: "Malaysian ringgit", IDR: "Indonesian rupiah", THB: "Thai baht", PHP: "Philippine pesos", VND: "Vietnamese dong", BND: "Brunei dollars", KHR: "Cambodian riel", LAK: "Lao kip", MMK: "Myanmar kyat", KRW: "Korean won", JPY: "Japanese yen", TWD: "Taiwan dollars", HKD: "Hong Kong dollars", CNY: "Chinese yuan", AUD: "Australian dollars", NZD: "New Zealand dollars", INR: "Indian rupees", USD: "US dollars", GBP: "British pounds", EUR: "Euros" };
