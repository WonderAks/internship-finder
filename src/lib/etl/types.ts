export type ProviderName = "GREENHOUSE" | "LEVER" | "ASHBY" | "WORKABLE" | "HIMALAYAS" | "ADZUNA";
export type WorkplaceName = "REMOTE" | "HYBRID" | "ONSITE" | "UNKNOWN";

export type Source = { provider: ProviderName; board: string; company: string };

/** What every API is mapped to before any cleaning. Descriptions are already plain text. */
export type RawPosting = {
  externalId: string;
  /** Only set by sites that list many companies. Otherwise the company comes from the source list. */
  company?: string;
  title: string;
  description: string;
  department: string | null;
  /** Employment type as the company wrote it, such as "Internship" or "Full-time". */
  commitment: string | null;
  /** Other labels that hint at the kind of role: departments, teams and custom fields. */
  labels: string[];
  locations: string[];
  workplace: WorkplaceName;
  url: string;
  postedAt: Date;
  updatedAt: Date | null;
  expiresAt?: Date | null;
};

export type Alternate = { location: string; url: string };

export type NormalisedPosting = {
  externalId: string;
  company: string;
  title: string;
  description: string;
  department: string | null;
  commitment: string | null;
  locations: string[];
  locationText: string;
  workplace: WorkplaceName;
  skills: string[];
  url: string;
  alternates: Alternate[];
  postedAt: Date;
  sourceUpdatedAt: Date | null;
  classifierScore: number;
  classifierReasons: string[];
};
