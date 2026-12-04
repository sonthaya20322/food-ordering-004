// Shared env reader for db scripts. Fails fast when a required value is missing.
export function dbConfigFromEnv() {
  const need = ["DB_HOST", "DB_USER", "DB_NAME"];
  const missing = need.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing env: ${missing.join(", ")}`);
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD ?? "",
    database: process.env.DB_NAME,
    charset: "utf8mb4",
    timezone: "Z",
  };
}
