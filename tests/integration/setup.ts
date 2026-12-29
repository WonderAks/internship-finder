import "dotenv/config";
import { expect } from "vitest";
import { databaseUrlFor, suiteOf } from "./databases";

process.env.DATABASE_URL = databaseUrlFor(suiteOf(expect.getState().testPath!));
process.env.LOG_LEVEL = "error";
