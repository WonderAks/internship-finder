import { fetchAdzuna, parseAdzunaJob } from "./adzuna";
import { fetchAshby, parseAshbyJob } from "./ashby";
import { fetchGreenhouse, parseGreenhouseJob } from "./greenhouse";
import { fetchHimalayas, parseHimalayasJob } from "./himalayas";
import type { FetchOptions } from "./http";
import { fetchLever, parseLeverJob } from "./lever";
import type { ProviderName, RawPosting } from "./types";
import { fetchWorkable, parseWorkableJob } from "./workable";

export type ProviderOptions = FetchOptions & { baseUrl?: string; crawlDelayMs?: number };
type Provider = {
  /** Reads one board completely, or throws. */
  fetch: (board: string, options: ProviderOptions) => Promise<unknown[]>;
  parse: (item: unknown) => RawPosting;
  /**
   * Boards with stage 0 are read first and in parallel. Later stages run one board at a time and leave out
   * roles that an earlier stage already has, so a role is shown once, with the link closest to the company.
   */
  stage: number;
};

export const PROVIDERS: Record<ProviderName, Provider> = {
  GREENHOUSE: { fetch: fetchGreenhouse, parse: parseGreenhouseJob, stage: 0 },
  LEVER: { fetch: fetchLever, parse: parseLeverJob, stage: 0 },
  ASHBY: { fetch: fetchAshby, parse: parseAshbyJob, stage: 0 },
  WORKABLE: { fetch: fetchWorkable, parse: parseWorkableJob, stage: 1 },
  HIMALAYAS: { fetch: fetchHimalayas, parse: parseHimalayasJob, stage: 2 },
  ADZUNA: { fetch: fetchAdzuna, parse: parseAdzunaJob, stage: 3 },
};

export const providersBefore = (stage: number) =>
  (Object.keys(PROVIDERS) as ProviderName[]).filter((name) => PROVIDERS[name].stage < stage);
