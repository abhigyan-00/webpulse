const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const cookieParser = require('cookie-parser');
const Database = require('sqlite3').Database;
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const cron = require('node-cron');

require('dotenv').config();

// --- Configuration ---
const JWT_SECRET = process.env.JWT_SECRET || 'change-me-to-a-strong-secret-in-production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m';
const REFRESH_TOKEN_EXPIRES_IN = process.env.REFRESH_TOKEN_EXPIRES_IN || '7d';
const PORT = process.env.PORT || 4000;
const NODE_ENV = process.env.NODE_ENV || 'development';
const ALLOWED_ORIGINS = (process.env.FRONTEND_URL || 'http://localhost:3000,http://localhost:3001').split(',').map(s => s.trim());
const BCRYPT_SALT_ROUNDS = process.env.BCRYPT_SALT_ROUNDS || 12;
const DATABASE_URL = process.env.DATABASE_URL || './webpulse.db';

// Rate Limiting Config
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 900000;
const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX) || 100;
const AUTH_RATE_LIMIT_WINDOW_MS = parseInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 60000;
const AUTH_RATE_LIMIT_MAX = parseInt(process.env.AUTH_RATE_LIMIT_MAX) || 10;

// --- Initialize Express ---
const app = express();

// --- Middleware ---
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (ALLOWED_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());

// --- Global Rate Limiter ---
const globalLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_MAX,
  message: { error: 'Too many requests from this IP, please try again later.' },
});
app.use(globalLimiter);

// --- Auth Rate Limiter ---
const authLimiter = rateLimit({
  windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
  max: AUTH_RATE_LIMIT_MAX,
  message: { error: 'Too many authentication attempts, please try again later.' },
});

// --- Database Setup (SQLite) ---
const db = new Database(path.resolve(DATABASE_URL), (err) => {
  if (err) {
    console.error('Database connection error:', err.message);
  } else {
    console.log('Connected to SQLite database.');
  }
});

// --- Database Initialization ---
function initDatabase() {
  return new Promise((resolve, reject) => {
    const schemaSQL = `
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
    `;

    db.exec(schemaSQL, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

// --- SSRF Protection ---
function validateURL(urlString) {
  try {
    const parsed = new URL(urlString);

    // Block localhost
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1' ||
      !parsed.hostname
    ) {
      return { valid: false, error: 'Localhost addresses are blocked' };
    }

    // Block private IPv4 ranges
    const privateIpRegex = /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/;
    if (privateIpRegex.test(parsed.hostname)) {
      return { valid: false, error: 'Private IP ranges are blocked' };
    }

    // Block link-local addresses
    if (parsed.hostname.startsWith('169.254')) {
      return { valid: false, error: 'Link-local addresses are blocked' };
    }

    // Block forbidden ports
    const forbiddenPorts = [22, 23, 25, 110, 143, 993, 995, 587, 3389, 8080, 8443, 9000];
    if (parsed.port && forbiddenPorts.includes(parseInt(parsed.port))) {
      return { valid: false, error: 'Forbidden ports are blocked' };
    }

    // Block unsupported protocols
    const allowedProtocols = ['http:', 'https:'];
    if (!allowedProtocols.includes(parsed.protocol)) {
      return { valid: false, error: 'Only HTTP/HTTPS protocols are allowed' };
    }

    return { valid: true };
  } catch (e) {
    return { valid: false, error: 'Invalid URL format' };
  }
}

// --- Auth Middleware ---
function authenticateToken(req, res, next) {
  const token = req.cookies.accessToken;
  if (!token) {
    return res.status(401).json({ error: 'No access token provided.' });
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired access token.' });
    }
    req.user = decoded;
    next();
  });
}

// --- Routes ---

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Register
app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    // Check if user exists
    const existingUser = await new Promise((resolve, reject) => {
      db.get('SELECT id FROM users WHERE email = ?', [email], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (existingUser) {
      return res.status(409).json({ error: 'Email already registered.' });
    }

    const userId = uuidv4();
    const saltRounds = 12;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    db.run(
      'INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)',
      [userId, name || 'User', email, passwordHash],
      async (err) => {
        if (err) {
          return res.status(500).json({ error: 'Failed to create user.' });
        }

        const accessToken = jwt.sign({ userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
        const refreshToken = jwt.sign({ userId }, JWT_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRES_IN });

        // Store refresh token
        const refreshTokenId = uuidv4();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        db.run(
          'INSERT INTO refresh_tokens (id, token, user_id, expires_at) VALUES (?, ?, ?, ?)',
          [refreshTokenId, refreshToken, userId, expiresAt]
        );

        // Set cookies
        const isSecure = process.env.NODE_ENV === 'production';
        res.cookie('accessToken', accessToken, {
          httpOnly: true,
          secure: isSecure,
          sameSite: isSecure ? 'none' : 'lax',
          maxAge: 15 * 60 * 1000,
        });
        res.cookie('refreshToken', refreshToken, {
          httpOnly: true,
          secure: isSecure,
          sameSite: isSecure ? 'none' : 'lax',
          maxAge: 7 * 24 * 60 * 60 * 1000,
        });

        res.status(201).json({
          success: true,
          user: { id: userId, name: name || 'User', email },
          message: 'User registered successfully.',
        });
      }
    );
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Login
app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM users WHERE email = ?', [email], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    // Revoke old refresh tokens
    db.run('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ? AND revoked = 0', [user.id]);

    const accessToken = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    const refreshToken = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRES_IN });

    const refreshTokenId = uuidv4();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    db.run(
      'INSERT INTO refresh_tokens (id, token, user_id, expires_at) VALUES (?, ?, ?, ?)',
      [refreshTokenId, refreshToken, user.id, expiresAt]
    );

    const isSecure = process.env.NODE_ENV === 'production';
    res.cookie('accessToken', accessToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: isSecure ? 'none' : 'lax',
      maxAge: 15 * 60 * 1000,
    });
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: isSecure ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      user: { id: user.id, name: user.name, email: user.email },
      message: 'Logged in successfully.',
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Logout
app.post('/api/auth/logout', authenticateToken, async (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    if (refreshToken) {
      db.run('UPDATE refresh_tokens SET revoked = 1 WHERE token = ?', [refreshToken]);
    }

    res.clearCookie('accessToken');
    res.clearCookie('refreshToken');

    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Get current user
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await new Promise((resolve, reject) => {
      db.get('SELECT id, name, email, created_at FROM users WHERE id = ?', [req.user.userId], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    res.json({ success: true, user });
  } catch (error) {
    console.error('Me error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Refresh token
app.post('/api/auth/refresh', authLimiter, async (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    if (!refreshToken) {
      return res.status(401).json({ error: 'No refresh token provided.' });
    }

    jwt.verify(refreshToken, JWT_SECRET, (err, decoded) => {
      if (err) {
        return res.status(403).json({ error: 'Invalid or expired refresh token.' });
      }

      const newAccessToken = jwt.sign({ userId: decoded.userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

      const isSecure = process.env.NODE_ENV === 'production';
      res.cookie('accessToken', newAccessToken, {
        httpOnly: true,
        secure: isSecure,
        sameSite: isSecure ? 'none' : 'lax',
        maxAge: 15 * 60 * 1000,
      });

      res.json({ success: true, accessToken: newAccessToken, message: 'Access token refreshed.' });
    });
  } catch (error) {
    console.error('Refresh error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// --- Website Routes ---

// Get all websites for user
app.get('/api/websites', authenticateToken, async (req, res) => {
  try {
    const websites = await new Promise((resolve, reject) => {
      db.all(
        'SELECT * FROM websites WHERE user_id = ? ORDER BY created_at DESC',
        [req.user.userId],
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        }
      );
    });

    res.json({ success: true, websites });
  } catch (error) {
    console.error('Websites fetch error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Add website
app.post('/api/websites', authenticateToken, async (req, res) => {
  try {
    const { name, url } = req.body;

    if (!name || !url) {
      return res.status(400).json({ error: 'Name and URL are required.' });
    }

    const urlValidation = validateURL(url);
    if (!urlValidation.valid) {
      return res.status(400).json({ error: urlValidation.error });
    }

    // Check if URL already exists for this user
    const existing = await new Promise((resolve, reject) => {
      db.get('SELECT id FROM websites WHERE url = ? AND user_id = ?', [url, req.user.userId], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (existing) {
      return res.status(409).json({ error: 'Website already added.' });
    }

    const websiteId = uuidv4();
    const now = new Date().toISOString();

    // Try to fetch website metadata
    let title = name;
    let canonical = url;

    try {
      const fetchResponse = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
        signal: AbortController ? new AbortController().signal : null,
      });

      if (fetchResponse.ok) {
        const html = await fetchResponse.text();
        const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
        if (titleMatch) title = titleMatch[1].trim();

        const canonicalMatch = html.match(/<link[^>]*rel=[\"']canonical[\"'][^>]*href=[\"']([^\"']+)[\"']/i);
        if (canonicalMatch) canonical = canonicalMatch[1];
      }
    } catch (fetchErr) {
      console.warn('Could not fetch website metadata:', fetchErr.message);
    }

    db.run(
      'INSERT INTO websites (id, name, url, title, canonical, user_id) VALUES (?, ?, ?, ?, ?, ?)',
      [websiteId, name, url, title, canonical, req.user.userId],
      function (err) {
        if (err) {
          return res.status(500).json({ error: 'Failed to add website.' });
        }

        res.status(201).json({
          success: true,
          website: {
            id: websiteId,
            name,
            url,
            title,
            canonical,
            user_id: req.user.userId,
          },
          message: 'Website added successfully.',
        });
      }
    );
  } catch (error) {
    console.error('Website add error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Get website by ID
app.get('/api/websites/:id', authenticateToken, async (req, res) => {
  try {
    const website = await new Promise((resolve, reject) => {
      db.get(
        'SELECT * FROM websites WHERE id = ? AND user_id = ?',
        [req.params.id, req.user.userId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });

    if (!website) {
      return res.status(404).json({ error: 'Website not found.' });
    }

    res.json({ success: true, website });
  } catch (error) {
    console.error('Website detail error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Update website
app.put('/api/websites/:id', authenticateToken, async (req, res) => {
  try {
    const { name, url } = req.body;

    const website = await new Promise((resolve, reject) => {
      db.get(
        'SELECT * FROM websites WHERE id = ? AND user_id = ?',
        [req.params.id, req.user.userId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });

    if (!website) {
      return res.status(404).json({ error: 'Website not found.' });
    }

    const newName = name || website.name;
    const newUrl = url || website.url;

    if (url && url !== website.url) {
      const urlValidation = validateURL(url);
      if (!urlValidation.valid) {
        return res.status(400).json({ error: urlValidation.error });
      }
    }

    db.run(
      'UPDATE websites SET name = ?, url = ? WHERE id = ?',
      [newName, newUrl, req.params.id],
      function (err) {
        if (err) {
          return res.status(500).json({ error: 'Failed to update website.' });
        }
        res.json({ success: true, website: { ...website, name: newName, url: newUrl }, message: 'Website updated.' });
      }
    );
  } catch (error) {
    console.error('Website update error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Delete website
app.delete('/api/websites/:id', authenticateToken, async (req, res) => {
  try {
    const website = await new Promise((resolve, reject) => {
      db.get(
        'SELECT id FROM websites WHERE id = ? AND user_id = ?',
        [req.params.id, req.user.userId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });

    if (!website) {
      return res.status(404).json({ error: 'Website not found.' });
    }

    db.run('DELETE FROM websites WHERE id = ?', [req.params.id], function (err) {
      if (err) {
        return res.status(500).json({ error: 'Failed to delete website.' });
      }
      res.json({ success: true, message: 'Website deleted.' });
    });
  } catch (error) {
    console.error('Website delete error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Manual scrape
app.post('/api/scrape/manual', authenticateToken, async (req, res) => {
  try {
    const { websiteId } = req.body;

    if (!websiteId) {
      return res.status(400).json({ error: 'Website ID is required.' });
    }

    const website = await new Promise((resolve, reject) => {
      db.get(
        'SELECT * FROM websites WHERE id = ? AND user_id = ?',
        [websiteId, req.user.userId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });

    if (!website) {
      return res.status(404).json({ error: 'Website not found.' });
    }

    const scrapeJobId = uuidv4();
    const now = new Date().toISOString();

    // Update scrape started time
    db.run('UPDATE websites SET scrape_started_at = ? WHERE id = ?', [now, websiteId]);

    // Try to scrape
    let scrapeResult = { status: 'failed', message: 'Scrape failed.' };

    try {
      const fetchResponse = await fetch(website.url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: AbortController ? new AbortController().signal : null,
      });

      if (fetchResponse.ok) {
        const html = await fetchResponse.text();
        const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
        const title = titleMatch ? titleMatch[1].trim() : 'Untitled';

        // Create snapshot
        const snapshotId = uuidv4();
        db.run(
          'INSERT INTO page_snapshots (id, website_id, data, fingerprint, scrape_job_id) VALUES (?, ?, ?, ?, ?)',
          [snapshotId, websiteId, JSON.stringify({ title, contentLength: html.length }), `snapshot_${websiteId}_${Date.now()}`, scrapeJobId]
        );

        // Create notification
        const notificationId = uuidv4();
        db.run(
          'INSERT INTO notifications (id, user_id, type, related_id, message) VALUES (?, ?, ?, ?, ?)',
          [notificationId, req.user.userId, 'scrape_completed', scrapeJobId, `Scrape completed for ${website.name}`]
        );

        // Update last scraped
        db.run('UPDATE websites SET last_scraped_at = ? WHERE id = ?', [now, websiteId]);

        scrapeResult = {
          status: 'completed',
          message: 'Scrape completed successfully.',
          jobId: scrapeJobId,
          title,
          contentLength: html.length,
        };
      } else {
        scrapeResult = { status: 'failed', message: `HTTP ${fetchResponse.status}` };
      }
    } catch (fetchErr) {
      scrapeResult = { status: 'failed', message: fetchErr.message };
    }

    res.json({ success: true, ...scrapeResult });
  } catch (error) {
    console.error('Scrape error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Get page snapshots for a website
app.get('/api/page-snapshots', authenticateToken, async (req, res) => {
  try {
    const { websiteId } = req.query;

    if (!websiteId) {
      return res.status(400).json({ error: 'Website ID is required.' });
    }

    const snapshots = await new Promise((resolve, reject) => {
      db.all(
        'SELECT * FROM page_snapshots WHERE website_id = ? ORDER BY created_at DESC',
        [websiteId],
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        }
      );
    });

    res.json({ success: true, snapshots });
  } catch (error) {
    console.error('Snapshots fetch error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Get notifications for user
app.get('/api/notifications', authenticateToken, async (req, res) => {
  try {
    const notifications = await new Promise((resolve, reject) => {
      db.all(
        'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC',
        [req.user.userId],
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        }
      );
    });

    res.json({ success: true, notifications });
  } catch (error) {
    console.error('Notifications fetch error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Mark notification as read
app.put('/api/notifications/:id/read', authenticateToken, async (req, res) => {
  try {
    db.run(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.userId],
      function (err) {
        if (err) {
          return res.status(500).json({ error: 'Failed to update notification.' });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Notification not found.' });
        }
        res.json({ success: true, message: 'Notification marked as read.' });
      }
    );
  } catch (error) {
    console.error('Notification update error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// --- Schedules Routes ---

// Get all schedules for user
app.get('/api/schedules', authenticateToken, async (req, res) => {
  try {
    const schedules = await new Promise((resolve, reject) => {
      db.all(
        `SELECT s.*, w.name as websiteName, w.url as websiteUrl 
         FROM schedules s 
         JOIN websites w ON s.websiteId = w.id 
         WHERE w.user_id = ? 
         ORDER BY s.createdAt DESC`,
        [req.user.userId],
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        }
      );
    });

    res.json({ success: true, schedules });
  } catch (error) {
    console.error('Schedules fetch error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Create a new schedule
app.post('/api/schedules', authenticateToken, async (req, res) => {
  try {
    const { websiteId, interval, timezone } = req.body;

    if (!websiteId || !interval || !timezone) {
      return res.status(400).json({ error: 'Website ID, interval, and timezone are required.' });
    }

    // Verify website belongs to user
    const website = await new Promise((resolve, reject) => {
      db.get(
        'SELECT id FROM websites WHERE id = ? AND user_id = ?',
        [websiteId, req.user.userId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });

    if (!website) {
      return res.status(404).json({ error: 'Website not found.' });
    }

    const scheduleId = uuidv4();
    const now = new Date().toISOString();

    db.run(
      'INSERT INTO schedules (id, websiteId, interval, timezone, enabled, nextRunAt, createdAt) VALUES (?, ?, ?, ?, 1, ?, ?)',
      [scheduleId, websiteId, interval, timezone, now, now],
      function (err) {
        if (err) {
          return res.status(500).json({ error: 'Failed to create schedule.' });
        }

        res.status(201).json({
          success: true,
          schedule: {
            id: scheduleId,
            websiteId,
            interval,
            timezone,
            enabled: true,
            nextRunAt: now,
            createdAt: now,
          },
          message: 'Schedule created successfully.',
        });
      }
    );
  } catch (error) {
    console.error('Schedule create error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Update schedule (toggle enabled)
app.put('/api/schedules/:id', authenticateToken, async (req, res) => {
  try {
    const { enabled } = req.body;

    const schedule = await new Promise((resolve, reject) => {
      db.get(
        `SELECT s.* FROM schedules s 
         JOIN websites w ON s.websiteId = w.id 
         WHERE s.id = ? AND w.user_id = ?`,
        [req.params.id, req.user.userId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });

    if (!schedule) {
      return res.status(404).json({ error: 'Schedule not found.' });
    }

    db.run(
      'UPDATE schedules SET enabled = ? WHERE id = ?',
      [enabled ? 1 : 0, req.params.id],
      function (err) {
        if (err) {
          return res.status(500).json({ error: 'Failed to update schedule.' });
        }
        res.json({ success: true, message: 'Schedule updated.' });
      }
    );
  } catch (error) {
    console.error('Schedule update error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Delete schedule
app.delete('/api/schedules/:id', authenticateToken, async (req, res) => {
  try {
    const schedule = await new Promise((resolve, reject) => {
      db.get(
        `SELECT s.* FROM schedules s 
         JOIN websites w ON s.websiteId = w.id 
         WHERE s.id = ? AND w.user_id = ?`,
        [req.params.id, req.user.userId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });

    if (!schedule) {
      return res.status(404).json({ error: 'Schedule not found.' });
    }

    db.run('DELETE FROM schedules WHERE id = ?', [req.params.id], function (err) {
      if (err) {
        return res.status(500).json({ error: 'Failed to delete schedule.' });
      }
      res.json({ success: true, message: 'Schedule deleted.' });
    });
  } catch (error) {
    console.error('Schedule delete error:', error);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// --- Scheduler Background Worker ---
// Runs every minute to check and execute scheduled scrapes
function performScheduledScrape(websiteId, userId) {
  return new Promise(async (resolve, reject) => {
    try {
      const website = await new Promise((resolveDb, rejectDb) => {
        db.get(
          'SELECT * FROM websites WHERE id = ? AND user_id = ?',
          [websiteId, userId],
          (err, row) => {
            if (err) rejectDb(err);
            else resolveDb(row);
          }
        );
      });

      if (!website) {
        resolve({ status: 'skipped', reason: 'Website not found' });
        return;
      }

      const scrapeJobId = uuidv4();
      const now = new Date().toISOString();

      // Update scrape started time
      db.run('UPDATE websites SET scrape_started_at = ? WHERE id = ?', [now, websiteId]);

      // Try to scrape
      try {
        const fetchResponse = await fetch(website.url, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
          signal: AbortController ? new AbortController().signal : null,
        });

        if (fetchResponse.ok) {
          const html = await fetchResponse.text();
          const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
          const title = titleMatch ? titleMatch[1].trim() : 'Untitled';

          // Get previous snapshot for change detection
          const prevSnapshot = await new Promise((resolveDb, rejectDb) => {
            db.get(
              'SELECT data, fingerprint FROM page_snapshots WHERE website_id = ? ORDER BY created_at DESC LIMIT 1',
              [websiteId],
              (err, row) => {
                if (err) rejectDb(err);
                else resolveDb(row);
              }
            );
          });

          // Detect content change
          let contentChanged = true;
          let newFingerprint = `snapshot_${websiteId}_${Date.now()}`;

          if (prevSnapshot) {
            try {
              const prevData = JSON.parse(prevSnapshot.data);
              const newData = { title, contentLength: html.length };
              contentChanged = JSON.stringify(prevData) !== JSON.stringify(newData);
              newFingerprint = prevSnapshot.fingerprint + '_v' + Date.now();
            } catch {
              contentChanged = true;
            }
          }

          // Create snapshot
          const snapshotId = uuidv4();
          db.run(
            'INSERT INTO page_snapshots (id, website_id, data, fingerprint, scrape_job_id) VALUES (?, ?, ?, ?, ?)',
            [snapshotId, websiteId, JSON.stringify({ title, contentLength: html.length }), newFingerprint, scrapeJobId]
          );

          // Create notification only if content changed (or first scrape)
          if (contentChanged || !prevSnapshot) {
            const notificationId = uuidv4();
            db.run(
              'INSERT INTO notifications (id, user_id, type, related_id, message) VALUES (?, ?, ?, ?, ?)',
              [notificationId, userId, 'scrape_completed', scrapeJobId, `Auto-scrape completed for ${website.name}${contentChanged ? ' - Content changed!' : ''}`]
            );
          }

          // Update last scraped and next run
          db.run('UPDATE websites SET last_scraped_at = ? WHERE id = ?', [now, websiteId]);

          resolve({
            status: 'completed',
            message: contentChanged ? 'Content changed detected!' : 'No changes detected.',
            jobId: scrapeJobId,
            title,
            contentLength: html.length,
            contentChanged
          });
        } else {
          resolve({ status: 'failed', message: `HTTP ${fetchResponse.status}` });
        }
      } catch (fetchErr) {
        resolve({ status: 'failed', message: fetchErr.message });
      }
    } catch (error) {
      console.error('Scheduled scrape error:', error);
      resolve({ status: 'error', message: error.message });
    }
  });
}

// Cron job: Check and run scheduled scrapes every minute
cron.schedule('* * * * *', async () => {
  console.log(`[${new Date().toISOString()}] Running scheduled scrape check...`);

  try {
    const schedules = await new Promise((resolve, reject) => {
      db.all(
        `SELECT s.*, w.name as websiteName, w.url as websiteUrl, w.user_id 
         FROM schedules s 
         JOIN websites w ON s.websiteId = w.id 
         WHERE s.enabled = 1`,
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        }
      );
    });

    const now = new Date();
    const currentMinute = now.getMinutes();
    const currentHour = now.getHours();

    for (const schedule of schedules) {
      const interval = schedule.interval;
      let shouldRun = false;

      if (interval === '1h') {
        // Run every hour at minute 0
        shouldRun = currentMinute === 0;
      } else if (interval === '6h') {
        // Run every 6 hours at minute 0 (0, 6, 12, 18)
        shouldRun = currentMinute === 0 && [0, 6, 12, 18].includes(currentHour);
      } else if (interval === '12h') {
        // Run every 12 hours at minute 0 (0, 12)
        shouldRun = currentMinute === 0 && [0, 12].includes(currentHour);
      } else if (interval === '24h') {
        // Run daily at midnight (0 hour, 0 minute)
        shouldRun = currentHour === 0 && currentMinute === 0;
      }

      if (shouldRun) {
        console.log(`[${new Date().toISOString()}] Running scheduled scrape for website ${schedule.websiteId} (interval: ${interval})`);
        await performScheduledScrape(schedule.websiteId, schedule.user_id);

        // Update next run time
        let nextRun = new Date();
        if (interval === '1h') {
          nextRun = new Date(Date.now() + 60 * 60 * 1000);
        } else if (interval === '6h') {
          nextRun = new Date(Date.now() + 6 * 60 * 60 * 1000);
        } else if (interval === '12h') {
          nextRun = new Date(Date.now() + 12 * 60 * 60 * 1000);
        } else if (interval === '24h') {
          nextRun = new Date(Date.now() + 24 * 60 * 60 * 1000);
        }

        db.run('UPDATE schedules SET nextRunAt = ? WHERE id = ?', [nextRun.toISOString(), schedule.id]);
      }
    }
  } catch (error) {
    console.error('Scheduler error:', error);
  }
});

console.log('📅 Auto-scheduler started (runs every minute)');

// --- Start Server ---
async function startServer() {
  try {
    await initDatabase();

    app.listen(PORT, () => {
      console.log(`🚀 WebPulse Backend running on port ${PORT}`);
      console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Only start server if run directly, not when imported for testing
if (require.main === module) {
  startServer();
}

module.exports = { app, initDatabase };

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('Shutting down...');
  db.close((err) => {
    if (err) console.error('Error closing database:', err.message);
    else console.log('Database closed.');
  });
  process.exit(0);
});