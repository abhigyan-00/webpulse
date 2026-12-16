require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const cookieParser = require("cookie-parser");
const { PrismaClient } = require("@prisma/client");
const { v4: uuidv4 } = require("uuid");
const cron = require("node-cron");

const app = express();
const prisma = new PrismaClient();

// --- Configuration ---
const JWT_SECRET = process.env.JWT_SECRET || "change-me-to-a-strong-secret";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "15m";
const REFRESH_TOKEN_EXPIRES_IN = process.env.REFRESH_TOKEN_EXPIRES_IN || "7d";
const PORT = process.env.PORT || 4000;
const NODE_ENV = process.env.NODE_ENV || "development";
const ALLOWED_ORIGINS = (process.env.FRONTEND_URL || "http://localhost:3000,http://localhost:3001,https://webpulse-9qwo52ek3-abhigyan72s-projects.vercel.app,https://webpulse-cngc70eed-abhigyan72s-projects.vercel.app,https://webpulse-hf9kcnrpq-abhigyan72s-projects.vercel.app").split(",").map(s => s.trim());

// --- Trust proxy (needed for rate-limit behind Render proxy) ---
app.set('trust proxy', 1);

// --- Middleware ---
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    // Allow any Vercel domain + localhost
    if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    if (origin && origin.includes('vercel.app')) return callback(null, true);
    return callback(new Error("Not allowed by CORS"));
  },
  credentials: true,
}));
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

// --- Global Rate Limiter ---
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { error: "Too many requests from this IP, please try again later." },
});
app.use(globalLimiter);

// --- Auth Rate Limiter ---
const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: "Too many authentication attempts, please try again later." },
});

// --- SSRF Protection ---
function validateURL(urlString) {
  try {
    const parsed = new URL(urlString);

    if (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1" ||
      !parsed.hostname
    ) {
      return { valid: false, error: "Localhost addresses are blocked" };
    }

    const privateIpRegex = /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/;
    if (privateIpRegex.test(parsed.hostname)) return { valid: false, error: "Private IP ranges are blocked" };

    if (parsed.hostname.startsWith("169.254")) return { valid: false, error: "Link-local addresses are blocked" };

    const forbiddenPorts = [22, 23, 25, 110, 143, 993, 995, 587, 3389, 8080, 8443, 9000];
    if (parsed.port && forbiddenPorts.includes(parseInt(parsed.port))) return { valid: false, error: "Forbidden ports are blocked" };

    const allowedProtocols = ["http:", "https:"];
    if (!allowedProtocols.includes(parsed.protocol)) return { valid: false, error: "Only HTTP/HTTPS protocols are allowed" };

    return { valid: true };
  } catch (e) {
    return { valid: false, error: "Invalid URL format" };
  }
}

// --- Auth Middleware ---
function authenticateToken(req, res, next) {
  const accessToken = req.cookies.accessToken;
  if (!accessToken) return res.status(401).json({ error: "No access token provided." });

  jwt.verify(accessToken, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(403).json({ error: "Invalid or expired access token." });
    req.user = decoded;
    next();
  });
}

// --- Auth Routes ---

// Register
app.post("/api/auth/register", authLimiter, async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!email || !password) return res.status(400).json({ error: "Email and password required" });

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return res.status(409).json({ error: "Email already registered" });

    const userId = uuidv4();
    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: { id: userId, name: name || "User", email, passwordHash },
    });

    const accessToken = jwt.sign({ userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    const refreshToken = jwt.sign({ userId }, JWT_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRES_IN });

    await prisma.refreshToken.create({
      data: { hash: refreshToken, userId, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
    });

    const isSecure = NODE_ENV === "production";
    res.cookie("accessToken", accessToken, { httpOnly: true, secure: isSecure, sameSite: isSecure ? "none" : "lax", maxAge: 15 * 60 * 1000 });
    res.cookie("refreshToken", refreshToken, { httpOnly: true, secure: isSecure, sameSite: isSecure ? "none" : "lax", maxAge: 7 * 24 * 60 * 60 * 1000 });

    res.status(201).json({ success: true, user: { id: userId, name: name || "User", email }, message: "Registered successfully" });
  } catch (error) {
    console.error("Register error:", error);
    res.status(500).json({ error: "Server error" });
  }
});

// Login
app.post("/api/auth/login", authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: "Email and password required" });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return res.status(401).json({ error: "Invalid credentials" });

    await prisma.refreshToken.updateMany({ where: { userId: user.id, revoked: false }, data: { revoked: true } });

    const refreshToken = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRES_IN });
    const accessToken = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    await prisma.refreshToken.create({ data: { hash: refreshToken, userId: user.id, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } });

    const isSecure = NODE_ENV === "production";
    res.cookie("accessToken", accessToken, { httpOnly: true, secure: isSecure, sameSite: isSecure ? "none" : "lax", maxAge: 15 * 60 * 1000 });
    res.cookie("refreshToken", refreshToken, { httpOnly: true, secure: isSecure, sameSite: isSecure ? "none" : "lax", maxAge: 7 * 24 * 60 * 60 * 1000 });

    res.json({ success: true, user: { id: user.id, name: user.name, email: user.email }, message: "Logged in" });
  } catch (e) { console.error(e); res.status(500).json({ error: "Server error" }); }
});

// Logout
app.post("/api/auth/logout", async (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    if (refreshToken) await prisma.refreshToken.updateMany({ where: { hash: refreshToken, revoked: false }, data: { revoked: true } });
    res.clearCookie("accessToken");
    res.clearCookie("refreshToken");
    res.json({ success: true, message: "Logged out" });
  } catch (e) { console.error(e); res.status(500).json({ error: "Server error" }); }
});

// Me
app.get("/api/auth/me", authenticateToken, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.userId }, select: { id: true, name: true, email: true } });
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({ success: true, user });
  } catch (e) { console.error(e); res.status(500).json({ error: "Server error" }); }
});

// --- Website Routes ---

// Get all websites
app.get("/api/websites", authenticateToken, async (req, res) => {
  try {
    const websites = await prisma.website.findMany({ where: { userId: req.user.userId }, orderBy: { createdAt: "desc" } });
    res.json({ success: true, websites });
  } catch (error) { console.error(error); res.status(500).json({ error: "Server error" }); }
});

// Add website
app.post("/api/websites", authenticateToken, async (req, res) => {
  try {
    const { name, url } = req.body;
    if (!name || !url) return res.status(400).json({ error: "Name and URL required" });
    const validation = validateURL(url);
    if (!validation.valid) return res.status(400).json({ error: validation.error });

    const existing = await prisma.website.findFirst({ where: { url, userId: req.user.userId } });
    if (existing) return res.status(409).json({ error: "Website already added" });

    let title = name, canonical = url;
    try {
      const response = await fetch(url, { method: "GET", headers: { "User-Agent": "Mozilla/5.0" } });
      if (response.ok) {
        const html = await response.text();
        const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
        if (titleMatch) title = titleMatch[1].trim();
        const canonicalMatch = html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
        if (canonicalMatch) canonical = canonicalMatch[1];
      }
    } catch (e) { console.warn("Fetch error:", e.message); }

    const website = await prisma.website.create({ data: { name, url, title, canonical, userId: req.user.userId } });
    res.status(201).json({ success: true, website, message: "Website added" });
  } catch (error) { console.error(error); res.status(500).json({ error: "Server error" }); }
});

// Get website by ID
app.get("/api/websites/:id", authenticateToken, async (req, res) => {
  try {
    const website = await prisma.website.findFirst({ where: { id: req.params.id, userId: req.user.userId } });
    if (!website) return res.status(404).json({ error: "Website not found" });
    res.json({ success: true, website });
  } catch (error) { console.error(error); res.status(500).json({ error: "Server error" }); }
});

// Update website
app.put("/api/websites/:id", authenticateToken, async (req, res) => {
  try {
    const { name, url } = req.body;
    const website = await prisma.website.findFirst({ where: { id: req.params.id, userId: req.user.userId } });
    if (!website) return res.status(404).json({ error: "Website not found" });

    if (url) {
      const validation = validateURL(url);
      if (!validation.valid) return res.status(400).json({ error: validation.error });
    }
    if (url && url !== website.url) {
      const existing = await prisma.website.findFirst({ where: { url, userId: req.user.userId } });
      if (existing) return res.status(409).json({ error: "URL already added" });
    }

    const updated = await prisma.website.update({ where: { id: req.params.id }, data: { name: name || website.name, url: url || website.url } });
    res.json({ success: true, website: updated, message: "Website updated" });
  } catch (error) { console.error(error); res.status(500).json({ error: "Server error" }); }
});

// Delete website
app.delete("/api/websites/:id", authenticateToken, async (req, res) => {
  try {
    const website = await prisma.website.findFirst({ where: { id: req.params.id, userId: req.user.userId } });
    if (!website) return res.status(404).json({ error: "Website not found" });
    await prisma.website.delete({ where: { id: req.params.id } });
    res.json({ success: true, message: "Website deleted" });
  } catch (error) { console.error(error); res.status(500).json({ error: "Server error" }); }
});

// --- Manual Scrape ---
app.post("/api/scrape/manual", authenticateToken, async (req, res) => {
  try {
    const { websiteId } = req.body;
    if (!websiteId) return res.status(400).json({ error: "Website ID required" });

    const website = await prisma.website.findFirst({ where: { id: websiteId, userId: req.user.userId } });
    if (!website) return res.status(404).json({ error: "Website not found" });

    const jobId = uuidv4();
    await prisma.website.update({ where: { id: websiteId }, data: { scrapeStartedAt: new Date() } });

    try {
      const response = await fetch(website.url, { method: "GET", headers: { "User-Agent": "Mozilla/5.0" } });
      if (response.ok) {
        const html = await response.text();
        const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
        const title = titleMatch ? titleMatch[1].trim() : "Untitled";

        const prevSnapshot = await prisma.pageSnapshot.findFirst({ where: { websiteId }, orderBy: { createdAt: "desc" } });

        let contentChanged = true;
        let newFingerprint = `snapshot_${websiteId}_${Date.now()}`;
        if (prevSnapshot) {
          try {
            const prevData = prevSnapshot.data;
            const newData = { title, contentLength: html.length };
            contentChanged = JSON.stringify(prevData) !== JSON.stringify(newData);
            newFingerprint = prevSnapshot.fingerprint + "_v" + Date.now();
          } catch { contentChanged = true; }
        }

        await prisma.pageSnapshot.create({
          data: { id: uuidv4(), websiteId, data: { title, contentLength: html.length }, fingerprint: newFingerprint, scrapeJobId: jobId },
        });

        if (contentChanged || !prevSnapshot) {
          await prisma.notification.create({
            data: { id: uuidv4(), userId: website.userId, type: "scrape_completed", relatedId: jobId, message: `Scrape completed for ${website.name}${contentChanged ? " - Content changed!" : ""}` },
          });
        }

        await prisma.website.update({ where: { id: websiteId }, data: { scrapeStartedAt: new Date() } });

        res.json({ success: true, status: "completed", message: contentChanged ? "Content changed!" : "No changes", jobId, title, contentLength: html.length });
      } else {
        res.json({ success: false, status: "failed", message: `HTTP ${response.status}` });
      }
    } catch (e) { res.json({ success: false, status: "failed", message: e.message }); }
  } catch (error) { console.error(error); res.status(500).json({ error: "Server error" }); }
});

// --- Health Check ---
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Start Server with DB Connection ---
async function startServer() {
  try {
    await prisma.$connect();
    console.log('✅ Database connected successfully');

    app.listen(PORT, () => {
      console.log(`🚀 WebPulse Backend running on port ${PORT}`);
      console.log(`📊 Health: http://localhost:${PORT}/api/health`);
    });
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    console.error('💡 Make sure DATABASE_URL is set and run: npx prisma migrate deploy');
    process.exit(1);
  }
}

startServer();

module.exports = app;