import type { WorkplaceName } from "./types";

const US = "United States";
const STATES: Record<string, string> = Object.fromEntries(
  ("AL:Alabama AK:Alaska AZ:Arizona AR:Arkansas CA:California CO:Colorado CT:Connecticut DE:Delaware FL:Florida GA:Georgia " +
    "HI:Hawaii ID:Idaho IL:Illinois IN:Indiana IA:Iowa KS:Kansas KY:Kentucky LA:Louisiana ME:Maine MD:Maryland " +
    "MA:Massachusetts MI:Michigan MN:Minnesota MS:Mississippi MO:Missouri MT:Montana NE:Nebraska NV:Nevada " +
    "NH:New_Hampshire NJ:New_Jersey NM:New_Mexico NY:New_York NC:North_Carolina ND:North_Dakota OH:Ohio OK:Oklahoma " +
    "OR:Oregon PA:Pennsylvania RI:Rhode_Island SC:South_Carolina SD:South_Dakota TN:Tennessee TX:Texas UT:Utah " +
    "VT:Vermont VA:Virginia WA:Washington WV:West_Virginia WI:Wisconsin WY:Wyoming DC:District_of_Columbia")
    .split(" ").map((pair) => pair.replaceAll("_", " ").split(":") as [string, string]),
);
const STATE_CODES = Object.fromEntries(Object.entries(STATES).map(([code, name]) => [name.toLowerCase(), code]));

const COUNTRY_ALIASES: Record<string, string> = {
  us: US, usa: US, "u.s": US, "u.s.": US, "u.s.a.": US, "united states of america": US, "united states": US, america: US,
  uk: "United Kingdom", "u.k.": "United Kingdom", "great britain": "United Kingdom", england: "United Kingdom",
  scotland: "United Kingdom", "united kingdom": "United Kingdom", uae: "United Arab Emirates", korea: "South Korea",
  deutschland: "Germany", ie: "Ireland", ch: "Switzerland", can: "Canada", nz: "New Zealand", bc: "Canada", ontario: "Canada",
  quebec: "Canada", "british columbia": "Canada", "the netherlands": "Netherlands", czechia: "Czech Republic",
};

/** Cities that job boards often write without a region, or under a nickname. */
const CITIES: Record<string, string> = {
  "new york": "New York, NY", "new york city": "New York, NY", nyc: "New York, NY", sf: "San Francisco, CA",
  "san francisco": "San Francisco, CA", "san fransisco": "San Francisco, CA", "san francisco bay area": "San Francisco, CA",
  "bay area": "San Francisco, CA", "los angeles": "Los Angeles, CA", la: "Los Angeles, CA", seattle: "Seattle, WA",
  chicago: "Chicago, IL", boston: "Boston, MA", austin: "Austin, TX", atlanta: "Atlanta, GA", denver: "Denver, CO",
  miami: "Miami, FL", "palo alto": "Palo Alto, CA", "menlo park": "Menlo Park, CA", "mountain view": "Mountain View, CA",
  "washington dc": "Washington, DC", "washington d.c.": "Washington, DC", washington: "Washington, DC", dc: "Washington, DC",
  london: "London, United Kingdom", dublin: "Dublin, Ireland", paris: "Paris, France", berlin: "Berlin, Germany",
  munich: "Munich, Germany", münchen: "Munich, Germany", amsterdam: "Amsterdam, Netherlands", barcelona: "Barcelona, Spain",
  madrid: "Madrid, Spain", bucharest: "Bucharest, Romania", stockholm: "Stockholm, Sweden", zurich: "Zurich, Switzerland",
  toronto: "Toronto, Canada", vancouver: "Vancouver, Canada", montreal: "Montreal, Canada", singapore: "Singapore",
  tokyo: "Tokyo, Japan", sydney: "Sydney, Australia", melbourne: "Melbourne, Australia", "hong kong": "Hong Kong",
  shanghai: "Shanghai, China", "tel aviv": "Tel Aviv, Israel", "mexico city": "Mexico City, Mexico",
};

/** The only country this site covers. */
export const COUNTRY = "India";

/** Indian cities with the older names and spellings that job boards still use. */
const INDIA_CITIES: Record<string, string> = Object.fromEntries(
  ("Bengaluru:bangalore,bengaluru urban,bangalore urban,blr Hyderabad:secunderabad,hyd Mumbai:bombay,navi_mumbai,thane Delhi:new_delhi,delhi_ncr,ncr " +
    "Gurugram:gurgaon Noida:greater_noida Pune:poona Chennai:madras Kolkata:calcutta Ahmedabad: Jaipur: Kochi:cochin,ernakulam " +
    "Coimbatore: Indore: Thiruvananthapuram:trivandrum Chandigarh: Mohali: Vadodara:baroda Mysuru:mysore Visakhapatnam:vizag " +
    "Nagpur: Goa:panaji,panjim Lucknow: Bhubaneswar: Surat: Faridabad: Ghaziabad: Gandhinagar:gift_city Mangaluru:mangalore " +
    "Bhopal: Nashik: Vijayawada: Madurai: Patna: Dehradun: Guwahati: Ludhiana: Rajkot: Kozhikode:calicut Hubballi:hubli Manipal: Hosur:")
    .replace("bengaluru urban", "bengaluru_urban").replace("bangalore urban", "bangalore_urban")
    .split(" ")
    .flatMap((entry) => {
      const [city, others] = entry.split(":") as [string, string];
      return [city.toLowerCase(), ...others.split(",").filter(Boolean)].map((name) => [name.replaceAll("_", " "), city]);
    }),
);
const INDIA_STATES = new Set(
  ("andhra pradesh|assam|bihar|chhattisgarh|goa|gujarat|haryana|himachal pradesh|jharkhand|karnataka|kerala|madhya pradesh|maharashtra|odisha|" +
    "punjab|rajasthan|tamil nadu|telangana|uttar pradesh|uttarakhand|west bengal|ka|mh|tn|ts|tg|hr|up|dl|gj|kl|wb").split("|"),
);
/** Lets a search for a state or for "Delhi NCR" find the cities in it. */
const REGIONS: Record<string, string> = Object.fromEntries(
  ("Karnataka:Bengaluru,Mysuru,Mangaluru,Hubballi,Manipal Telangana:Hyderabad Maharashtra:Mumbai,Pune,Nagpur,Nashik Delhi_NCR:Delhi " +
    "Haryana_Delhi_NCR:Gurugram,Faridabad Uttar_Pradesh_Delhi_NCR:Noida,Ghaziabad Uttar_Pradesh:Lucknow Tamil_Nadu:Chennai,Coimbatore,Madurai,Hosur " +
    "West_Bengal:Kolkata Gujarat:Ahmedabad,Vadodara,Surat,Gandhinagar,Rajkot Rajasthan:Jaipur Kerala:Kochi,Thiruvananthapuram,Kozhikode " +
    "Madhya_Pradesh:Indore,Bhopal Punjab_Chandigarh:Chandigarh,Mohali Punjab:Ludhiana Andhra_Pradesh:Visakhapatnam,Vijayawada Odisha:Bhubaneswar " +
    "Bihar:Patna Uttarakhand:Dehradun Assam:Guwahati")
    .split(" ")
    .flatMap((entry) => {
      const [region, cities] = entry.split(":") as [string, string];
      return cities.split(",").map((city) => [city, region.replaceAll("_", " ")]);
    }),
);
const IS_INDIA = /^(?:india|ind|in|bharat|pan[- ]india)$/i;
const INDIA_CITY = new RegExp(`\\b(?:${Object.keys(INDIA_CITIES).sort((a, b) => b.length - a.length).join("|")})\\b`, "i");

/** "Bangalore, Karnataka", "IN-Bengaluru" and "Bengaluru Office, India" are all "Bengaluru, India". Undefined when the place is elsewhere. */
function indianPlace(parts: string[]): string | undefined {
  const keys = parts.map((part) => part.toLowerCase().replaceAll(".", ""));
  const last = keys.at(-1)!;
  const city = INDIA_CITY.exec(keys[0]!)?.[0];
  // "IN" alone also means Indiana, so it only counts next to a known Indian city.
  const saysIndia = keys.some((key) => key !== "in" && IS_INDIA.test(key)) || keys.some((key) => /\bindia\b/.test(key));
  const nothingElse = keys.slice(1).every((key) => IS_INDIA.test(key) || INDIA_STATES.has(key) || INDIA_CITY.test(key));
  if (city && (saysIndia || nothingElse)) return `${INDIA_CITIES[city]}, ${COUNTRY}`;
  if (!saysIndia) return keys.length === 1 && last.length > 2 && INDIA_STATES.has(last) ? COUNTRY : undefined;
  const first = parts[0]!;
  return /\bindia\b|^ind$/i.test(first) || INDIA_STATES.has(keys[0]!) ? COUNTRY : `${first}, ${COUNTRY}`;
}

/** Keeps the Indian places of a posting. An empty list means that the posting is not for India. */
export const inIndia = (locations: string[]) => locations.filter((location) => location === COUNTRY || location.endsWith(`, ${COUNTRY}`));

/** The whole site is about India, so repeating the country in every row only adds noise. */
export const withoutCountry = (location: string) => location.replace(`, ${COUNTRY}`, "");

const lookup = (table: Record<string, string>, key: string) => (Object.hasOwn(table, key) ? table[key] : undefined);
/** Things companies write in the location field that are not places. */
const NOT_A_PLACE = /^(?:in[- ]office|on[- ]?site|hybrid|blank|n\/?a|tbd|various|flexible\b.*|multiple locations|(?:all|any) locations?|worldwide|global)$/i;
const clean = (part: string) => part.replace(/\s+/g, " ").replace(/^[\s\-–,]+|[\s\-–,]+$/g, "");

const REMOTE = /\bremote\b|\bwork from home\b|\banywhere\b/i;

/** Splits "SF, NYC", "Dublin/London" and "Paris; Berlin", but keeps "Austin, TX, USA" whole. */
function splitPlaces(raw: string): string[] {
  return raw
    .replace(/\(([^)]*\bindia\b[^)]*)\)/gi, ", $1")
    .replace(/\([^)]*\)/g, " ")
    .split(/\s*(?:[;|•·/\n]|\s+or\s+|\s+&\s+)\s*/i)
    .flatMap((piece) => {
      const parts = piece.split(",").map(clean).filter(Boolean);
      const isPlace = (p: string) => lookup(CITIES, p.toLowerCase()) !== undefined || lookup(INDIA_CITIES, p.toLowerCase()) !== undefined || REMOTE.test(p);
      // "New York, New York" is a city and its state, not two cities.
      const repeated = parts.length === 2 && parts[0]!.toLowerCase() === parts[1]!.toLowerCase();
      return parts.length > 1 && !repeated && parts.every(isPlace) ? parts : [parts.join(", ")];
    })
    .filter(Boolean);
}

/** "Austin, TX, USA" and "Austin, Texas" both become "Austin, TX". Unknown places are kept as written. */
export function canonicalPlace(raw: string): string {
  // "China - Shanghai" and "California - Pleasanton" put the larger place first.
  let text = raw.trim().replace(/^(?:IN|IND)\s?[-–]\s?(?=\p{L}{3})/u, "India - ");
  // "Bangalore - DD" ends with the company's own code for an office.
  if (INDIA_CITY.test(text)) text = text.replace(/ [-–] ([A-Z]{1,3})$/, (whole, code: string) => (Object.hasOwn(STATES, code) && code !== "IN" ? whole : ""));
  const reversed = /^([\p{L} .]+?) [-–] ([\p{L} .]+)$/u.exec(text);
  const ordered = reversed ? `${reversed[2]}, ${reversed[1]}` : text.replace(/\b([A-Z]{2}) (United States|USA?)$/, "$1, $2");
  const parts = ordered.split(",").map(clean).filter((part) => part && !NOT_A_PLACE.test(part));
  if (parts.length === 0) return "";
  const indian = indianPlace(parts);
  if (indian) return indian;
  if (parts.length === 1) {
    const only = parts[0]!;
    return lookup(CITIES, only.toLowerCase()) ?? lookup(COUNTRY_ALIASES, only.toLowerCase()) ?? only;
  }
  const last = parts.at(-1)!;
  const country = lookup(COUNTRY_ALIASES, last.toLowerCase()) ?? last;
  const rest = country === US ? parts.slice(0, -1) : parts;
  const region = rest.at(-1)!;
  const regionKey = region.replaceAll(".", "");
  const code = Object.hasOwn(STATES, regionKey.toUpperCase()) ? regionKey.toUpperCase() : lookup(STATE_CODES, region.toLowerCase());
  if (rest.length > 1 && code) {
    // "Toronto, CA" means Canada, although CA is also California.
    const known = lookup(CITIES, rest[0]!.toLowerCase());
    return code === "CA" && known?.endsWith("Canada") ? known : `${rest[0]}, ${code}`;
  }
  if (country === US) return lookup(CITIES, rest[0]!.toLowerCase()) ?? `${rest[0]}, ${US}`;
  return parts[0]!.toLowerCase() === country.toLowerCase() ? country : `${parts[0]}, ${country}`;
}

export function normaliseLocations(raw: string[]): { locations: string[]; mentionsRemote: boolean; mentionsHybrid: boolean } {
  const joined = raw.join(" ; ");
  const places = raw.flatMap(splitPlaces).map((place) => {
    if (!REMOTE.test(place)) return canonicalPlace(place.replace(/\bhybrid\b/gi, ""));
    const where = canonicalPlace(clean(place.replace(REMOTE, "").replace(/^\s*(?:in\b|within\b|[-–:,])\s*/i, "").replace(/:.*$/, "")));
    return where ? `Remote, ${where}` : "Remote";
  });
  return {
    locations: [...new Set(places.filter(Boolean))].slice(0, 25),
    mentionsRemote: REMOTE.test(joined),
    mentionsHybrid: /\bhybrid\b/i.test(joined),
  };
}

const plainWords = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Words used by the location filter, padded with spaces so that whole words can be matched:
 * " goa " must not match " goalpara ". The state is added, so "Karnataka" finds Bengaluru.
 */
export function locationText(locations: string[]): string {
  const words = locations.map((location) => {
    const city = withoutCountry(location).replace(/^Remote, /, "");
    return plainWords(`${location} ${lookup(REGIONS, city) ?? ""}`);
  });
  return ` ${words.join(" | ")} `;
}

/** Applies the same nicknames to what a visitor types, so "Bangalore" and "bengaluru" find the same jobs. */
export function locationNeedle(input: string): string {
  const typed = plainWords(input);
  if (/^(?:delhi )?ncr$/.test(typed)) return " delhi ncr ";
  if (INDIA_STATES.has(typed)) return ` ${typed} `;
  return ` ${plainWords(withoutCountry(canonicalPlace(input)))} `;
}

export function resolveWorkplace(fromSource: WorkplaceName, remote: boolean, hybrid: boolean): WorkplaceName {
  if (fromSource !== "UNKNOWN") return fromSource;
  return hybrid ? "HYBRID" : remote ? "REMOTE" : "UNKNOWN";
}
