import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { createTestApp, type TestApp } from './helpers.ts';

let app: TestApp;
beforeAll(async () => {
  app = await createTestApp({ NODE_ENV: 'development', LOG_LEVEL: 'silent' });
});
afterAll(() => app.close());

describe('config', () => {
  it('names every bad variable', () => {
    expect(() => loadConfig({ ...process.env, PORT: 'abc', DATABASE_URL: '' })).toThrow(
      /DATABASE_URL[\s\S]*PORT|PORT[\s\S]*DATABASE_URL/,
    );
  });
});

describe('health and errors', () => {
  it('answers liveness and readiness', async () => {
    for (const url of ['/health', '/api/health', '/ready']) {
      expect((await app.inject(url)).statusCode).toBe(200);
    }
  });

  it('uses problem details for unknown routes and broken JSON', async () => {
    const missing = await app.inject('/api/nope');
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ title: 'Route not found', status: 404 });
    expect(missing.headers['x-request-id']).toBe(missing.json().requestId);

    const broken = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });
    expect(broken.statusCode).toBe(400);
    expect(broken.headers['content-type']).toContain('application/problem+json');
  });
});

describe('chaos headers', () => {
  it('delay or fail a single request in development', async () => {
    const failed = await app.inject({ url: '/api/categories', headers: { 'x-debug-fail': '503' } });
    expect(failed.statusCode).toBe(503);
    const started = performance.now();
    await app.inject({ url: '/api/categories', headers: { 'x-debug-delay': '300' } });
    expect(performance.now() - started).toBeGreaterThan(290);
  });

  it('do nothing outside development', async () => {
    const other = await createTestApp();
    const response = await other.inject({
      url: '/api/categories',
      headers: { 'x-debug-fail': '503' },
    });
    await other.close();
    expect(response.statusCode).toBe(200);
  });
});
