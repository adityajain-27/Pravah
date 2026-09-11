import { isProd } from "./env.js";

const LEVELS = ["error", "warn", "info", "debug"];
const currentLevel = isProd ? "info" : "debug";

function log(level, ...args) {
  if (LEVELS.indexOf(level) > LEVELS.indexOf(currentLevel)) return;
  const ts = new Date().toISOString();
  const line = `[${ts}] [${level.toUpperCase()}]`;

  console[level === "debug" ? "log" : level](line, ...args);
}

export const logger = {
  error: (...args) => log("error", ...args),
  warn: (...args) => log("warn", ...args),
  info: (...args) => log("info", ...args),
  debug: (...args) => log("debug", ...args),
};
