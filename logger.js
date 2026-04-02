/**
 * Structured logger for Cal.com MCP Server
 */

const LOG_LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const CURRENT_LEVEL = LOG_LEVELS[process.env.LOG_LEVEL || "info"];

function formatEntry(level, tool, message, extra = {}) {
  return JSON.stringify({
    ts: new Date().toISOString(),
    level,
    tool,
    message,
    ...extra,
  });
}

export const logger = {
  debug: (tool, msg, extra) => {
    if (CURRENT_LEVEL <= 0) console.debug(formatEntry("debug", tool, msg, extra));
  },
  info: (tool, msg, extra) => {
    if (CURRENT_LEVEL <= 1) console.log(formatEntry("info", tool, msg, extra));
  },
  warn: (tool, msg, extra) => {
    if (CURRENT_LEVEL <= 2) console.warn(formatEntry("warn", tool, msg, extra));
  },
  error: (tool, msg, extra) => {
    if (CURRENT_LEVEL <= 3) console.error(formatEntry("error", tool, msg, extra));
  },
};
