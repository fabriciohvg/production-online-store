import Type, { type Static } from 'typebox';
import Value from 'typebox/value';

const Int = (fallback: number, minimum = 0) => Type.Integer({ default: fallback, minimum });

const ConfigSchema = Type.Object({
  NODE_ENV: Type.Unsafe<'development' | 'test' | 'production'>(
    Type.String({ enum: ['development', 'test', 'production'], default: 'development' }),
  ),
  HOST: Type.String({ default: '0.0.0.0' }),
  PORT: Int(3000),
  LOG_LEVEL: Type.String({
    enum: ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'],
    default: 'info',
  }),
  /** Only enable behind a proxy that overwrites X-Forwarded-For. */
  TRUST_PROXY: Type.Boolean({ default: false }),

  DATABASE_URL: Type.String({ minLength: 1 }),
  DATABASE_POOL_SIZE: Int(10, 1),

  /** Public origin of the web app. Better Auth uses it for cookies and origin checks. */
  APP_ORIGIN: Type.String({ pattern: '^https?://[^/]+$' }),
  BETTER_AUTH_SECRET: Type.String({ minLength: 32 }),

  /** Where the API reaches storage, and where the browser reaches it. */
  STORAGE_ENDPOINT: Type.String({ pattern: '^https?://' }),
  STORAGE_PUBLIC_ENDPOINT: Type.String({ pattern: '^https?://' }),
  STORAGE_BUCKET: Type.String({ minLength: 3 }),
  STORAGE_ACCESS_KEY: Type.String({ minLength: 1 }),
  STORAGE_SECRET_KEY: Type.String({ minLength: 1 }),

  CACHE_URL: Type.String({ pattern: '^rediss?://' }),
  STATS_CACHE_TTL_SECONDS: Int(60, 1),

  WORKER_POLL_MS: Int(500, 10),
  WORKER_STEP_DELAY_MS: Int(4000),
  STATS_REFRESH_MS: Int(60_000, 1000),

  AUTH_RATE_LIMIT_PER_MINUTE: Int(20, 1),
  CHECKOUT_RATE_LIMIT_PER_MINUTE: Int(20, 1),

  CHAOS_LATENCY_MS: Int(0),
  CHAOS_ERROR_RATE: Type.Number({ default: 0, minimum: 0, maximum: 1 }),
});

export type Config = Static<typeof ConfigSchema>;

/** Reads and checks the environment once, so a bad value stops the process at startup. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const known = Object.fromEntries(
    Object.keys(ConfigSchema.properties)
      .filter((key) => env[key] !== undefined && env[key] !== '')
      .map((key) => [key, env[key]]),
  );
  const candidate = Value.Convert(ConfigSchema, Value.Default(ConfigSchema, known));
  if (!Value.Check(ConfigSchema, candidate)) {
    const problems = Value.Errors(ConfigSchema, candidate).map(
      (e) => `  ${e.instancePath.slice(1) || 'environment'}: ${e.message}`,
    );
    throw new Error(`Invalid configuration:\n${problems.join('\n')}`);
  }
  return candidate;
}
