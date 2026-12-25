import { betterAuth } from 'better-auth';
import { admin } from 'better-auth/plugins';
import type pg from 'pg';
import type { Config } from './config.ts';

const DAY_SECONDS = 24 * 60 * 60;

export function createAuth(
  pool: pg.Pool,
  config: Pick<Config, 'APP_ORIGIN' | 'BETTER_AUTH_SECRET'>,
) {
  return betterAuth({
    database: pool,
    baseURL: config.APP_ORIGIN,
    basePath: '/api/auth',
    secret: config.BETTER_AUTH_SECRET,
    trustedOrigins: [config.APP_ORIGIN],
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    // Sliding expiry: a session lives 7 days, and using it after a day extends it again.
    session: { expiresIn: 7 * DAY_SECONDS, updateAge: DAY_SECONDS },
    advanced: { database: { generateId: 'uuid' } },
    // @fastify/rate-limit covers these routes, so there is a single limiter to reason about.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    plugins: [admin({ defaultRole: 'user', adminRoles: ['admin'] })],
  });
}

export type Auth = ReturnType<typeof createAuth>;
