import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { createServer } from 'http';
import { app } from '../server.js';

const testDbPath = './test_auth.db';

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
  // Create fresh database connection for each test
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

describe('Auth API', () => {
  describe('POST /api/auth/register', () => {
    it('should register a new user successfully', async () => {
      const res = await request
        .post('/api/auth/register')
        .send({ name: 'Test User', email: 'test@example.com', password: 'password123' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.user.email).toBe('test@example.com');
      expect(res.body.user.name).toBe('Test User');
    });

    it('should reject missing email', async () => {
      const res = await request
        .post('/api/auth/register')
        .send({ name: 'Test', password: 'password123' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Email and password are required.');
    });

    it('should reject missing password', async () => {
      const res = await request
        .post('/api/auth/register')
        .send({ name: 'Test', email: 'test@example.com' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Email and password are required.');
    });

    it('should reject duplicate email', async () => {
      await request
        .post('/api/auth/register')
        .send({ name: 'Test User', email: 'test@example.com', password: 'password123' });

      const res = await request
        .post('/api/auth/register')
        .send({ name: 'Test User 2', email: 'test@example.com', password: 'password123' });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Email already registered.');
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request
        .post('/api/auth/register')
        .send({ name: 'Test User', email: 'test@example.com', password: 'password123' });
    });

    it('should login successfully with correct credentials', async () => {
      const res = await request
        .post('/api/auth/login')
        .send({ email: 'test@example.com', password: 'password123' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.user.email).toBe('test@example.com');
    });

    it('should reject wrong password', async () => {
      const res = await request
        .post('/api/auth/login')
        .send({ email: 'test@example.com', password: 'wrongpassword' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Invalid credentials.');
    });

    it('should reject non-existent user', async () => {
      const res = await request
        .post('/api/auth/login')
        .send({ email: 'nonexistent@example.com', password: 'password123' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Invalid credentials.');
    });
  });

  describe('GET /api/auth/me', () => {
    it('should return user info with valid token', async () => {
      await request
        .post('/api/auth/register')
        .send({ name: 'Test User', email: 'test@example.com', password: 'password123' });

      const loginRes = await request
        .post('/api/auth/login')
        .send({ email: 'test@example.com', password: 'password123' });

      const cookies = loginRes.headers['set-cookie'];

      const res = await request
        .get('/api/auth/me')
        .set('Cookie', cookies);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.user.email).toBe('test@example.com');
    });

    it('should return 401 without token', async () => {
      const res = await request.get('/api/auth/me');
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('should logout successfully', async () => {
      await request
        .post('/api/auth/register')
        .send({ name: 'Test User', email: 'test@example.com', password: 'password123' });

      const loginRes = await request
        .post('/api/auth/login')
        .send({ email: 'test@example.com', password: 'password123' });

      const cookies = loginRes.headers['set-cookie'];

      const res = await request
        .post('/api/auth/logout')
        .set('Cookie', cookies);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});