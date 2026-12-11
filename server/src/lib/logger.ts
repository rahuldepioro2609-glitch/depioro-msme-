import { config } from "../config.js";

type Level = "info" | "warn" | "error";

function emit(level: Level, msg: string, meta?: Record<string, unknown>) {
  if (config.isProd) {
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      msg,
      ...(meta ?? {}),
    });
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
    return;
  }
  const suffix = meta ? ` ${JSON.stringify(meta)}` : "";
  if (level === "error") console.error(`[${level}] ${msg}${suffix}`);
  else if (level === "warn") console.warn(`[${level}] ${msg}${suffix}`);
  else console.log(`[${level}] ${msg}${suffix}`);
}

export const logger = {
  info: (msg: string, meta?: Record<string, unknown>) => emit("info", msg, meta),
  warn: (msg: string, meta?: Record<string, unknown>) => emit("warn", msg, meta),
  error: (msg: string, meta?: Record<string, unknown>) => emit("error", msg, meta),
};
