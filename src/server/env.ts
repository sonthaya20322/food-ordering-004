import "server-only";

// Read and validate server env lazily (never at build time). Missing secret = refuse to run.
export type ServerEnv = {
  db: { host: string; port: number; user: string; password: string; database: string; poolLimit: number };
  sessionSecret: Uint8Array;
};

let cached: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const e = process.env;
  const missing = ["DB_HOST", "DB_USER", "DB_NAME", "SESSION_SECRET"].filter((k) => !e[k]);
  if (missing.length) throw new Error(`Server misconfigured: missing ${missing.join(", ")}`);
  if (e.SESSION_SECRET!.length < 32) throw new Error("Server misconfigured: SESSION_SECRET must be >= 32 chars");
  cached = {
    db: {
      host: e.DB_HOST!,
      port: Number(e.DB_PORT ?? 3306),
      user: e.DB_USER!,
      password: e.DB_PASSWORD ?? "",
      database: e.DB_NAME!,
      poolLimit: Math.min(Math.max(Number(e.DB_POOL_LIMIT ?? 3), 1), 10),
    },
    sessionSecret: new TextEncoder().encode(e.SESSION_SECRET!),
  };
  return cached;
}
