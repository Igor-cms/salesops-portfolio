export interface TimezoneInfo {
  value: string;      // IANA timezone (ex: "America/New_York")
  label: string;      // Display name (ex: "New York (ET)")
  abbr: string;       // Short abbreviation
  country: string;    // Country name for search
  region: string;     // Region for grouping (Americas, Europe, Asia/Pacific, Africa/Middle East)
}

// Helper to extract city name for sorting
const getCityName = (label: string): string => label.split(" (")[0];

export const TIMEZONES: TimezoneInfo[] = [
  // Americas
  { value: "America/Bogota", label: "Bogotá (COT)", abbr: "COT", country: "Colombia", region: "Americas" },
  { value: "America/Buenos_Aires", label: "Buenos Aires (ART)", abbr: "ART", country: "Argentina", region: "Americas" },
  { value: "America/Chicago", label: "Chicago (CT)", abbr: "CT", country: "USA", region: "Americas" },
  { value: "America/Cuiaba", label: "Cuiabá (AMT)", abbr: "AMT", country: "Brazil", region: "Americas" },
  { value: "America/Denver", label: "Denver (MT)", abbr: "MT", country: "USA", region: "Americas" },
  { value: "America/Panama", label: "EST (fixo)", abbr: "EST", country: "Panama", region: "Americas" },
  { value: "America/Fortaleza", label: "Fortaleza (BRT)", abbr: "BRT", country: "Brazil", region: "Americas" },
  { value: "America/Phoenix", label: "Phoenix (MST)", abbr: "MST", country: "USA", region: "Americas" },
  { value: "America/Lima", label: "Lima (PET)", abbr: "PET", country: "Peru", region: "Americas" },
  { value: "America/Los_Angeles", label: "Los Angeles (PT)", abbr: "PT", country: "USA", region: "Americas" },
  { value: "America/Manaus", label: "Manaus (AMT)", abbr: "AMT", country: "Brazil", region: "Americas" },
  { value: "America/Mexico_City", label: "Mexico City (CST)", abbr: "CST", country: "Mexico", region: "Americas" },
  { value: "America/New_York", label: "New York (ET)", abbr: "ET", country: "USA", region: "Americas" },
  { value: "America/Recife", label: "Recife (BRT)", abbr: "BRT", country: "Brazil", region: "Americas" },
  { value: "America/Santiago", label: "Santiago (CLT)", abbr: "CLT", country: "Chile", region: "Americas" },
  { value: "America/Regina", label: "Saskatoon (CST)", abbr: "CST", country: "Canada", region: "Americas" },
  { value: "America/Sao_Paulo", label: "São Paulo (BRT)", abbr: "BRT", country: "Brazil", region: "Americas" },
  { value: "America/Toronto", label: "Toronto (ET)", abbr: "ET", country: "Canada", region: "Americas" },
  { value: "America/Vancouver", label: "Vancouver (PT)", abbr: "PT", country: "Canada", region: "Americas" },

  // Europe
  { value: "Europe/Amsterdam", label: "Amsterdam (CET)", abbr: "CET", country: "Netherlands", region: "Europe" },
  { value: "Europe/Athens", label: "Athens (EET)", abbr: "EET", country: "Greece", region: "Europe" },
  { value: "Europe/Berlin", label: "Berlin (CET)", abbr: "CET", country: "Germany", region: "Europe" },
  { value: "Europe/Bratislava", label: "Bratislava (CET)", abbr: "CET", country: "Slovakia", region: "Europe" },
  { value: "Europe/Brussels", label: "Brussels (CET)", abbr: "CET", country: "Belgium", region: "Europe" },
  { value: "Europe/Bucharest", label: "Bucharest (EET)", abbr: "EET", country: "Romania", region: "Europe" },
  { value: "Europe/Budapest", label: "Budapest (CET)", abbr: "CET", country: "Hungary", region: "Europe" },
  // O dropdown mostra o que vem antes do " (" — daí o rótulo com país e cidade.
  // Offset e horário local saem do IANA Europe/Sofia, como nas demais.
  { value: "Europe/Sofia", label: "Bulgária / Sofia (EET)", abbr: "EET", country: "Bulgaria", region: "Europe" },
  { value: "Europe/Copenhagen", label: "Copenhagen (CET)", abbr: "CET", country: "Denmark", region: "Europe" },
  { value: "Europe/Dublin", label: "Dublin (GMT/IST)", abbr: "GMT", country: "Ireland", region: "Europe" },
  { value: "Europe/Helsinki", label: "Helsinki (EET)", abbr: "EET", country: "Finland", region: "Europe" },
  { value: "Europe/Istanbul", label: "Istanbul (TRT)", abbr: "TRT", country: "Turkey", region: "Europe" },
  { value: "Europe/Kyiv", label: "Kyiv (EET)", abbr: "EET", country: "Ukraine", region: "Europe" },
  { value: "Europe/Lisbon", label: "Lisbon (WET)", abbr: "WET", country: "Portugal", region: "Europe" },
  { value: "Europe/London", label: "London (GMT/BST)", abbr: "GMT", country: "UK", region: "Europe" },
  { value: "Europe/Madrid", label: "Madrid (CET)", abbr: "CET", country: "Spain", region: "Europe" },
  { value: "Europe/Moscow", label: "Moscow (MSK)", abbr: "MSK", country: "Russia", region: "Europe" },
  { value: "Europe/Oslo", label: "Oslo (CET)", abbr: "CET", country: "Norway", region: "Europe" },
  { value: "Europe/Paris", label: "Paris (CET)", abbr: "CET", country: "France", region: "Europe" },
  { value: "Europe/Prague", label: "Prague (CET)", abbr: "CET", country: "Czech Republic", region: "Europe" },
  { value: "Europe/Rome", label: "Rome (CET)", abbr: "CET", country: "Italy", region: "Europe" },
  { value: "Europe/Stockholm", label: "Stockholm (CET)", abbr: "CET", country: "Sweden", region: "Europe" },
  { value: "Europe/Vienna", label: "Vienna (CET)", abbr: "CET", country: "Austria", region: "Europe" },
  { value: "Europe/Warsaw", label: "Warsaw (CET)", abbr: "CET", country: "Poland", region: "Europe" },
  { value: "Europe/Zagreb", label: "Zagreb (CET)", abbr: "CET", country: "Croatia", region: "Europe" },
  { value: "Europe/Zurich", label: "Zurich (CET)", abbr: "CET", country: "Switzerland", region: "Europe" },

  // Asia/Pacific
  { value: "Pacific/Auckland", label: "Auckland (NZST)", abbr: "NZST", country: "New Zealand", region: "Asia/Pacific" },
  { value: "Asia/Bangkok", label: "Bangkok (ICT)", abbr: "ICT", country: "Thailand", region: "Asia/Pacific" },
  { value: "Asia/Dubai", label: "Dubai (GST)", abbr: "GST", country: "UAE", region: "Asia/Pacific" },
  { value: "Asia/Hong_Kong", label: "Hong Kong (HKT)", abbr: "HKT", country: "Hong Kong", region: "Asia/Pacific" },
  { value: "Asia/Jakarta", label: "Jakarta (WIB)", abbr: "WIB", country: "Indonesia", region: "Asia/Pacific" },
  { value: "Asia/Makassar", label: "Makassar (WITA)", abbr: "WITA", country: "Indonesia", region: "Asia/Pacific" },
  { value: "Australia/Melbourne", label: "Melbourne (AEST)", abbr: "AEST", country: "Australia", region: "Asia/Pacific" },
  { value: "Asia/Kolkata", label: "Mumbai (IST)", abbr: "IST", country: "India", region: "Asia/Pacific" },
  { value: "Asia/Seoul", label: "Seoul (KST)", abbr: "KST", country: "South Korea", region: "Asia/Pacific" },
  { value: "Asia/Shanghai", label: "Shanghai (CST)", abbr: "CST", country: "China", region: "Asia/Pacific" },
  { value: "Asia/Singapore", label: "Singapore (SGT)", abbr: "SGT", country: "Singapore", region: "Asia/Pacific" },
  { value: "Australia/Sydney", label: "Sydney (AEST)", abbr: "AEST", country: "Australia", region: "Asia/Pacific" },
  { value: "Asia/Tokyo", label: "Tokyo (JST)", abbr: "JST", country: "Japan", region: "Asia/Pacific" },

  // Africa/Middle East
  { value: "Africa/Cairo", label: "Cairo (EET)", abbr: "EET", country: "Egypt", region: "Africa/Middle East" },
  { value: "Africa/Johannesburg", label: "Johannesburg (SAST)", abbr: "SAST", country: "South Africa", region: "Africa/Middle East" },
  { value: "Africa/Lagos", label: "Lagos (WAT)", abbr: "WAT", country: "Nigeria", region: "Africa/Middle East" },
  { value: "Africa/Nairobi", label: "Nairobi (EAT)", abbr: "EAT", country: "Kenya", region: "Africa/Middle East" },
  { value: "Asia/Riyadh", label: "Riyadh (AST)", abbr: "AST", country: "Saudi Arabia", region: "Africa/Middle East" },
  { value: "Asia/Tel_Aviv", label: "Tel Aviv (IST)", abbr: "IST", country: "Israel", region: "Africa/Middle East" },
];

export const TIMEZONE_REGIONS = ["Americas", "Europe", "Asia/Pacific", "Africa/Middle East"] as const;
export type TimezoneRegion = typeof TIMEZONE_REGIONS[number];

// Helper para obter offset UTC dinamico (considera DST)
export const getTimezoneOffset = (timezone: string, date: Date = new Date()): string => {
  const formatter = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    timeZoneName: 'shortOffset'
  });
  const parts = formatter.formatToParts(date);
  const offsetPart = parts.find(p => p.type === 'timeZoneName');
  return offsetPart?.value || '';
};

// Get timezones by region
export const getTimezonesByRegion = (region: TimezoneRegion): TimezoneInfo[] => {
  return TIMEZONES.filter(tz => tz.region === region);
};

// Find timezone by value
export const findTimezone = (value: string): TimezoneInfo | undefined => {
  return TIMEZONES.find(tz => tz.value === value);
};
