import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { createServer } from 'http';
import { app } from '../server.js';

const testDbPath = './test_schedules.db';

const testServer = createServer(app);
let request;
let db;

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function dbExec(sql) {
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

async function initTestDb() {
  await dbExec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL,
      user_id TEXT NOT NULL,
      expires_at DATETIME NOT NULL,
      revoked INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS websites (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      title TEXT,
      canonical TEXT,
      user_id TEXT NOT NULL,
      scrape_started_at DATETIME,
      last_scraped_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS page_snapshots (
      id TEXT PRIMARY KEY,
      website_id TEXT NOT NULL,
      config_hash TEXT,
      data TEXT,
      fingerprint TEXT,
      scrape_job_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (website_id) REFERENCES websites(id)
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      related_id TEXT,
      is_read INTEGER DEFAULT 0,
      message TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      websiteId TEXT NOT NULL,
      interval TEXT NOT NULL,
      timezone TEXT NOT NULL,
      enabled INTEGER DEFAULT 1,
      nextRunAt DATETIME,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (websiteId) REFERENCES websites(id)
    );
  `);
}

beforeEach(async () => {
  const Database = require('sqlite3').Database;
  db = new Database(testDbPath);
  await initTestDb();

  await new Promise((resolve) => testServer.listen(0, resolve));
  const port = testServer.address().port;
  const { default: supertest } = await import('supertest');
  request = supertest(`http://localhost:${port}`);
});

afterEach(async () => {
  await new Promise((resolve) => testServer.close(resolve));
  await new Promise((resolve) => db.close(resolve));
});

afterAll(async () => {
  const fs = await import('fs');
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }
});

async function registerLoginAndAddWebsite() {
  await request
    .post('/api/auth/register')
    .send({ name: 'Test User', email: 'test@example.com', password: 'password123' });

  const loginRes = await request
    .post('/api/auth/login')
    .send({ email: 'test@example.com', password: 'password123' });
  const cookies = loginRes.headers['set-cookie'];

  const webRes = await request
    .post('/api/websites')
    .set('Cookie', cookies)
    .send({ name: 'Test Site', url: 'https://example.com' });

  return { cookies, websiteId: webRes.body.website.id };
}

describe('Schedule API', () => {
  describe('POST /api/schedules', () => {
    it('should create a new schedule', async () => {
      const { cookies, websiteId } = await registerLoginAndAddWebsite();

      const res = await request
        .post('/api/schedules')
        .set('Cookie', cookies)
        .send({ websiteId, interval: '1h', timezone: 'UTC' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.schedule.interval).toBe('1h');
      expect(res.body.schedule.timezone).toBe('UTC');
      expect(res.body.schedule.enabled).toBe(true);
    });

    it('should reject missing fields', async () => {
      const cookies = await registerLoginAndAddWebsite();

      const res = await request
        .post('/api/schedules')
        .set('Cookie', cookies)
        .send({ websiteId: 'some-id' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Website ID, interval, and timezone are required.');
    });

    it('should reject non-existent website', async () => {
      const cookies = await registerLoginAndAddWebsite();

      const res = await request
        .post('/api/schedules')
        .set('Cookie', cookies)
        .send({ websiteId: 'nonexistent-id', interval: '1h', timezone: 'UTC' });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Website not found.');
    });
  });

  describe('GET /api/schedules', () => {
    it('should return user schedules', async () => {
      const { cookies, websiteId } = await registerLoginAndAddWebsite();

      await request
        .post('/api/schedules')
        .set('Cookie', cookies)
        .send({ websiteId, interval: '1h', timezone: 'UTC' });

      const res = await request
        .get('/api/schedules')
        .set('Cookie', cookies);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.schedules.length).toBe(1);
    });
  });

  describe('PUT /api/schedules/:id', () => {
    it('should toggle schedule enabled status', async () => {
      const { cookies, websiteId } = await registerLoginAndAddWebsite();

      const createRes = await request
        .post('/api/schedules')
        .set('Cookie', cookies)
        .send({ websiteId, interval: '1h', timezone: 'UTC' });

      const scheduleId = createRes.body.schedule.id;

      const res = await request
        .put(`/api/schedules/${scheduleId}`)
        .set('Cookie', cookies)
        .send({ enabled: false });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should return 404 for non-existent schedule', async () => {
      const cookies = await registerLoginAndAddWebsite();

      const res = await request
        .put('/api/schedules/nonexistent-id')
        .set('Cookie', cookies)
        .send({ enabled: false });

      expect(res.status).toBe(404);
    });
  });

  describe('DELETE /api/schedules/:id', () => {
    it('should delete a schedule', async () => {
      const { cookies, websiteId } = await registerLoginAndAddWebsite();

      const createRes = await request
        .post('/api/schedules')
        .set('Cookie', cookies)
        .send({ websiteId, interval: '1h', timezone: 'UTC' });

      const scheduleId = createRes.body.schedule.id;

      const res = await request
        .delete(`/api/schedules/${scheduleId}`)
        .set('Cookie', cookies);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const getRes = await request
        .get('/api/schedules')
        .set('Cookie', cookies);
      expect(getRes.body.schedules.length).toBe(0);
    });
  });
});