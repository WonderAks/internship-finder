type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const RANK: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export type Logger = Record<Level, (message: string, fields?: Fields) => void> & {
  child(fields: Fields): Logger;
};

const serialise = (_key: string, value: unknown) =>
  value instanceof Error ? { name: value.name, message: value.message, stack: value.stack } : value;

/** One JSON object per line on stdout or stderr, which Docker and hosting platforms can index as it is. */
export function createLogger(base: Fields = {}, write?: (line: string, level: Level) => void): Logger {
  const configured = process.env.LOG_LEVEL as Level | undefined;
  const threshold = RANK[configured ?? "info"] ?? RANK.info;
  const output = write ?? ((line, level) => (RANK[level] >= RANK.warn ? console.error(line) : console.log(line)));
  const at = (level: Level) => (message: string, fields: Fields = {}) => {
    if (RANK[level] < threshold) return;
    output(JSON.stringify({ time: new Date().toISOString(), level, message, ...base, ...fields }, serialise), level);
  };
  return {
    debug: at("debug"),
    info: at("info"),
    warn: at("warn"),
    error: at("error"),
    child: (fields) => createLogger({ ...base, ...fields }, write),
  };
}

export const logger = createLogger({ app: "internship-finder" });
