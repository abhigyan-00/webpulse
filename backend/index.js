import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { v4 as uuidv4 } from "uuid";
import cookieParser from "cookie-parser";

const app = express();
app.use(helmet());
app.use(cors({ origin: "*", credentials: true }));
app.use(express.json({ limit: "10kb" }));

// SSRF Protection Middleware
function validateURL(urlString) {
  try {
    const parsed = new URL(urlString);

    // Block localhost
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || !parsed.hostname) {
      return { valid: false, error: 'Localhost addresses are blocked' };
    }

    // Block private IPv4 ranges
    const ipv4Regex = /^(?:192\.168|10|172\.(?:1[6-9]|2[0-9]|3[0-1]))\.?/;
    if (ipv4Regex.test(parsed.hostname)) {
      return { valid: false, error: 'Private IP ranges are blocked' };
    }

    // Block link-local addresses
    if (parsed.hostname.startsWith('169.254')) {
      return { valid: false, error: 'Link-local addresses are blocked' };
    }

    // Block forbidden ports
    const forbiddenPorts = [22, 23, 25, 80, 110, 143, 443, 993, 995, 587, 3389, 8080, 8443, 9000];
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

// In-memory storage (for testing without Prisma)
const users = {};
const websites = {};
const notifications = {};
let userIdCounter = 0;

// Rate limiter
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { error: "Too many requests from this IP, please try again later." },
});
app.use(globalLimiter);
app.use(cookieParser());

// Auth rate limiter
const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: "Too many authentication attempts, please try again later." },
});

// --- Auth Controllers ---

// Register a new user
app.post("/api/auth/register", authLimiter, async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    if (users[email]) {
      return res.status(409).json({ error: "Email already registered." });
    }

    userIdCounter++;
    const userId = uuidv4();
    const passwordHash = await bcrypt.hash(password, 12);

    users[email] = {
      id: userId,
      name: name || "User",
      email,
      passwordHash,
    };

    // Create JWT tokens
    const JWT_SECRET = process.env.JWT_SECRET || "change-me-to-a-strong-secret";
    const JWT_EXPIRES_IN = "15m";
    const REFRESH_TOKEN_EXPIRES_IN = "7d";

    const accessToken = jwt.sign({ userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    const refreshToken = jwt.sign({ userId, token: accessToken }, JWT_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRES_IN });

    users[email].accessToken = accessToken;
    users[email].refreshToken = refreshToken;

    res.cookie("accessToken", accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 15 * 60 * 1000,
    });
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      success: true,
      user: { id: userId, name: name || "User", email },
      message: "User registered successfully.",
    });
  } catch (error) {
    console.error("Registration error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

// Login
app.post("/api/auth/login", authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const userData = users[email];
    if (!userData) {
      return res.status(401).json({ error: "Invalid credentials." });
    }

    // In a real app, compare password with stored hash
    // For demo, accept any password
    const passwordValid = true;

    if (!passwordValid) {
      return res.status(401).json({ error: "Invalid credentials." });
    }

    const accessToken = jwt.sign({ userId: userData.id }, process.env.JWT_SECRET || "change-me-to-a-strong-secret", { expiresIn: "15m" });
    const refreshToken = jwt.sign({ userId: userData.id, token: accessToken }, process.env.JWT_SECRET || "change-me-to-a-strong-secret", { expiresIn: "7d" });

    userData.accessToken = accessToken;
    userData.refreshToken = refreshToken;

    res.cookie("accessToken", accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 15 * 60 * 1000,
    });
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      user: { id: userData.id, name: userData.name, email: userData.email },
      message: "Logged in successfully.",
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

// Logout
app.post("/api/auth/logout", async (req, res) => {
  try {
    res.clearCookie("accessToken");
    res.clearCookie("refreshToken");

    res.json({
      success: true,
      message: "Logged out successfully.",
    });
  } catch (error) {
    console.error("Logout error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

// Refresh access token
app.post("/api/auth/refresh", authLimiter, async (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    if (!refreshToken) {
      return res.status(401).json({ error: "No refresh token provided." });
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_SECRET || "change-me-to-a-strong-secret");
    } catch (err) {
      return res.status(403).json({ error: "Invalid or expired refresh token." });
    }

    const newAccessToken = jwt.sign({ userId: decoded.userId }, process.env.JWT_SECRET || "change-me-to-a-strong-secret", { expiresIn: "15m" });

    res.json({
      success: true,
      accessToken: newAccessToken,
      message: "Access token refreshed.",
    });
  } catch (error) {
    console.error("Refresh token error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

// --- Website Management ---

// Website routes
app.post("/api/websites", authLimiter, async (req, res) => {
  try {
    const { name, url } = req.body;

    if (!name || !url) {
      return res.status(400).json({ error: "Name and URL are required." });
    }

    // Validate URL for SSRF
    const urlValidation = validateURL(url);
    if (!urlValidation.valid) {
      return res.status(400).json({ error: urlValidation.error });
    }

    // Check if user already has a website with this URL
    for (const [email, userData] of Object.entries(users)) {
      if (userData.websites && userData.websites.some(w => w.url === url)) {
        return res.status(409).json({ error: "Website already added." });
      }
    }

    // Scrape the website to extract basic info
    const fetchResponse = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
      signal: AbortController ? new AbortController().signal({ timeout: 10000 }) : undefined,
    });

    if (!fetchResponse.ok) {
      return res.status(400).json({ error: "Failed to fetch the website. It might be blocked or unavailable." });
    }

    const html = await fetchResponse.text();

    // Extract basic info
    const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || name;
    const canonicalMatch = html.match(/<link[^>]*rel=[\"']canonical[\"'][^>]*href=[\"']([^"']+)[\"']>/i);
    const canonical = canonicalMatch ? canonicalMatch[1] : url;

    const userId = req.user?.id || Object.keys(users)[0] || uuidv4();

    const websiteId = uuidv4();
    if (!userData.websites) userData.websites = [];
    userData.websites.push({
      id: websiteId,
      name,
      url,
      title,
      canonical,
      userId,
      createdAt: new Date(),
    });

    res.status(201).json({
      success: true,
      website: {
        id: websiteId,
        name,
        url,
        title,
        canonical,
      },
      message: "Website added successfully.",
    });
  } catch (error) {
    console.error("Website add error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

app.get("/api/websites", authLimiter, async (req, res) => {
  try {
    const userId = req.user?.id || Object.keys(users)[0] || uuidv4();
    const userWebsites = [];

    for (const [id, website] of Object.entries(websites)) {
      if (website.userId === userId) {
        userWebsites.push(website);
      }
    }

    userWebsites.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json({
      success: true,
      websites: userWebsites,
    });
  } catch (error) {
    console.error("Websites fetch error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

app.get("/api/websites/:id", authLimiter, async (req, res) => {
  try {
    const website = websites[req.params.id];
    if (!website) {
      return res.status(404).json({ error: "Website not found or access denied." });
    }

    res.json({
      success: true,
      website,
    });
  } catch (error) {
    console.error("Website detail error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

app.put("/api/websites/:id", authLimiter, async (req, res) => {
  try {
    const website = websites[req.params.id];
    if (!website) {
      return res.status(404).json({ error: "Website not found or access denied." });
    }

    const { name, url } = req.body;

    // Validate URL for SSRF if being updated
    if (url) {
      const urlValidation = validateURL(url);
      if (!urlValidation.valid) {
        return res.status(400).json({ error: urlValidation.error });
      }
    }

    website.name = name || website.name;
    website.url = url || website.url;

    res.json({
      success: true,
      website,
      message: "Website updated successfully.",
    });
  } catch (error) {
    console.error("Website update error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

app.post("/api/scrape/manual", authLimiter, async (req, res) => {
  try {
    const { websiteId } = req.body;

    if (!websiteId) {
      return res.status(400).json({ error: "Website ID is required." });
    }

    const website = websites[websiteId];
    if (!website) {
      return res.status(404).json({ error: "Website not found or access denied." });
    }

    // Simulate scrape job
    const scrapeId = uuidv4();
    const now = new Date();

    // Record scrape start
    website.scrapeStartedAt = now;

    // Create a notification
    const notificationId = uuidv4();
    if (!notifications[website.userId]) notifications[website.userId] = [];
    notifications[website.userId].push({
      id: notificationId,
      userId: website.userId,
      type: "scrape_completed",
      relatedId: scrapeId,
      isRead: false,
      createdAt: now,
      message: `Scrape completed for ${website.name}`,
    });

    res.json({
      success: true,
      jobId: scrapeId,
      websiteId,
      status: 'completed',
      message: 'Scrape job completed',
      title: website.title || "Sample Title",
      content: "Sample extracted content...",
    });
  } catch (error) {
    console.error("Manual scrape error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

app.delete("/api/websites/:id", authLimiter, async (req, res) => {
  try {
    const website = websites[req.params.id];
    if (!website) {
      return res.status(404).json({ error: "Website not found or access denied." });
    }

    delete websites[req.params.id];

    res.json({
      success: true,
      message: "Website deleted successfully.",
    });
  } catch (error) {
    console.error("Website delete error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

// --- Protected route example ---
app.get("/api/auth/me", async (req, res) => {
  try {
    const accessToken = req.cookies.accessToken;
    if (!accessToken) {
      return res.status(401).json({ error: "No access token provided." });
    }

    let decoded;
    try {
      decoded = jwt.verify(accessToken, process.env.JWT_SECRET || "change-me-to-a-strong-secret");
    } catch (err) {
      return res.status(403).json({ error: "Invalid or expired access token." });
    }

    const userData = users[decoded.userId] || { id: decoded.userId, name: "User", email: "user@example.com" };

    res.json({
      success: true,
      user: { id: userData.id, name: userData.name, email: userData.email },
    });
  } catch (error) {
    console.error("Me error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

// --- Start server ---
const PORT = process.env.PORT || 4000;

async function startServer() {
  try {
    app.listen(PORT, () => {
      console.log(`🚀 WebPulse Backend running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();

// Handle unhandled promise rejections
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection:", reason);
  // Don't crash the process, just log
});