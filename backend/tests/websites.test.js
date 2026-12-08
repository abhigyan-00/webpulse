import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { createServer } from 'http';
import { app } from '../server.js';

const testDbPath = './test_websites.db';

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

async function registerAndLogin() {
  await request
    .post('/api/auth/register')
    .send({ name: 'Test User', email: 'test@example.com', password: 'password123' });

  const loginRes = await request
    .post('/api/auth/login')
    .send({ email: 'test@example.com', password: 'password123' });

  return loginRes.headers['set-cookie'];
}

describe('Website API', () => {
  describe('POST /api/websites', () => {
    it('should add a new website', async () => {
      const cookies = await registerAndLogin();

      const res = await request
        .post('/api/websites')
        .set('Cookie', cookies)
        .send({ name: 'Example Site', url: 'https://example.com' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.website.name).toBe('Example Site');
      expect(res.body.website.url).toBe('https://example.com');
    });

    it('should reject missing name', async () => {
      const cookies = await registerAndLogin();

      const res = await request
        .post('/api/websites')
        .set('Cookie', cookies)
        .send({ url: 'https://example.com' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Name and URL are required.');
    });

    it('should block localhost URLs (SSRF protection)', async () => {
      const cookies = await registerAndLogin();

      const res = await request
        .post('/api/websites')
        .set('Cookie', cookies)
        .send({ name: 'Local', url: 'http://localhost:3000' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Localhost addresses are blocked');
    });

    it('should reject duplicate URL', async () => {
      const cookies = await registerAndLogin();

      await request
        .post('/api/websites')
        .set('Cookie', cookies)
        .send({ name: 'Site 1', url: 'https://example.com' });

      const res = await request
        .post('/api/websites')
        .set('Cookie', cookies)
        .send({ name: 'Site 2', url: 'https://example.com' });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Website already added.');
    });
  });

  describe('GET /api/websites', () => {
    it('should return user websites', async () => {
      const cookies = await registerAndLogin();

      await request
        .post('/api/websites')
        .set('Cookie', cookies)
        .send({ name: 'Site 1', url: 'https://example1.com' });

      await request
        .post('/api/websites')
        .set('Cookie', cookies)
        .send({ name: 'Site 2', url: 'https://example2.com' });

      const res = await request
        .get('/api/websites')
        .set('Cookie', cookies);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.websites.length).toBe(2);
    });

    it('should return empty array for no websites', async () => {
      const cookies = await registerAndLogin();

      const res = await request
        .get('/api/websites')
        .set('Cookie', cookies);

      expect(res.status).toBe(200);
      expect(res.body.websites).toEqual([]);
    });
  });

  describe('PUT /api/websites/:id', () => {
    it('should update a website', async () => {
      const cookies = await registerAndLogin();

      const addRes = await request
        .post('/api/websites')
        .set('Cookie', cookies)
        .send({ name: 'Old Name', url: 'https://oldsite.com' });

      const websiteId = addRes.body.website.id;

      const res = await request
        .put(`/api/websites/${websiteId}`)
        .set('Cookie', cookies)
        .send({ name: 'New Name', url: 'https://newsite.com' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.website.name).toBe('New Name');
      expect(res.body.website.url).toBe('https://newsite.com');
    });

    it('should return 404 for non-existent website', async () => {
      const cookies = await registerAndLogin();

      const res = await request
        .put('/api/websites/nonexistent-id')
        .set('Cookie', cookies)
        .send({ name: 'New Name' });

      expect(res.status).toBe(404);
    });
  });

  describe('DELETE /api/websites/:id', () => {
    it('should delete a website', async () => {
      const cookies = await registerAndLogin();

      const addRes = await request
        .post('/api/websites')
        .set('Cookie', cookies)
        .send({ name: 'To Delete', url: 'https://todelete.com' });

      const websiteId = addRes.body.website.id;

      const res = await request
        .delete(`/api/websites/${websiteId}`)
        .set('Cookie', cookies);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const getRes = await request
        .get('/api/websites')
        .set('Cookie', cookies);
      expect(getRes.body.websites.length).toBe(0);
    });
  });
});