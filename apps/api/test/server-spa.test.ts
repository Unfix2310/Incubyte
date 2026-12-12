import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { startServer } from '../src/server.js';
import { createTestDb, getTestDatabaseUrl } from './helpers/db.js';
import { makeFixedClock, makeTestConfig } from './helpers/app.js';

describe('SPA single-origin serving', () => {
  const { pool, db } = createTestDb();
  let tempDist: string;

  beforeAll(() => {
    tempDist = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-web-dist-'));
    fs.mkdirSync(path.join(tempDist, 'assets'), { recursive: true });
    fs.writeFileSync(
      path.join(tempDist, 'index.html'),
      '<!doctype html><html><body><div id="root">SPA-SHELL</div></body></html>',
    );
    fs.writeFileSync(path.join(tempDist, 'assets', 'app-abc123.js'), 'console.log("asset");');
  });

  afterAll(async () => {
    fs.rmSync(tempDist, { recursive: true, force: true });
    await pool.end();
  });

  it('spa static: serves index.html on client routes, immutable cache on /assets, and JSON 404 on unknown /api', async () => {
    const app = createApp({
      db,
      clock: makeFixedClock(),
      config: makeTestConfig(),
      webDistDir: tempDist,
    });

    const homeRes = await request(app).get('/');
    expect(homeRes.status).toBe(200);
    expect(homeRes.headers['content-type']).toMatch(/text\/html/);
    expect(homeRes.headers['cache-control']).toMatch(/no-cache/);
    expect(homeRes.text).toContain('SPA-SHELL');

    const routeRes = await request(app).get('/events/some-uuid-here');
    expect(routeRes.status).toBe(200);
    expect(routeRes.text).toContain('SPA-SHELL');

    const assetRes = await request(app).get('/assets/app-abc123.js');
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers['cache-control']).toMatch(/immutable/);

    const missingApi = await request(app).get('/api/does-not-exist');
    expect(missingApi.status).toBe(404);
    expect(missingApi.body).toMatchObject({
      error: {
        code: 'NOT_FOUND',
      },
    });
  });

  it('server bootstrap: listens on configured port, serves /api/health, and closes cleanly', async () => {
    const config = makeTestConfig({
      DATABASE_URL: getTestDatabaseUrl(),
    });
    const started = await startServer(config, { port: 0, webDistDir: tempDist });
    try {
      expect(started.port).toBeGreaterThan(0);
      const res = await fetch(`http://127.0.0.1:${started.port}/api/health`);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ status: 'ok', db: 'ok' });

      const spaRes = await fetch(`http://127.0.0.1:${started.port}/events/any`);
      expect(spaRes.status).toBe(200);
      await expect(spaRes.text()).resolves.toContain('SPA-SHELL');

      // POST to non-existent client path is not intercepted by GET SPA fallback
      const postUnknown = await fetch(`http://127.0.0.1:${started.port}/unknown-form`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'ticketcraft' },
      });
      expect(postUnknown.status).toBe(404);
    } finally {
      await started.close();
    }
  });
});
