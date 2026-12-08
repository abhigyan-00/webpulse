뿯붿import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { PrismaClient } from "./generated/prisma/client.js";
import { ssrfMiddleware, validateURL } from "./src/middleware/ssrf.js";

const app = express();
const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || "change-me-to-a-strong-secret";
const JWT_EXPIRES_IN = "15m";
const REFRESH_TOKEN_EXPIRES_IN = "7d";

// --- Middleware ---
app.use(helmet());
app.use(cors({ origin: "*", credentials: true }));
app.use(express.json({ limit: "10kb" }));
    app.use(ssrfMiddleware)

// Rate limiter
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 100, // limit each IP to 100 requests per window
  message: { error: "Too many requests from this IP, please try again later." },
});
app.use(globalLimiter);

// Auth rate limiter (stricter)
const authLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 min
  max: 10, // limit each IP to 10 auth attempts per minute
  message: { error: "Too many authentication attempts, please try again later." },
});

// --- Auth Controllers ---

// Register a new user
app.post("/api/auth/register", authLimiter, async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Validate inputs
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return res.status(409).json({ error: "Email already registered." });
    }

    // Hash password
    const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS) || 12;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // Create user
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
      },
    });

    // Create refresh token
    const refreshToken = jwt.sign(
      { userId: user.id },
      JWT_SECRET,
      { expiresIn: REFRESH_TOKEN_EXPIRES_IN }
    );

    // Store hash of refresh token for revocation
    const refreshTokenHash = jwt.sign(
      { userId: user.id, token: refreshToken },
      JWT_SECRET
    );

    // Actually, let's store the hash properly - we'll use a simpler approach:
    // Store the refresh token hash in the DB using the RefreshToken model
    await prisma.refreshToken.create({
      data: {
        hash: refreshTokenHash, // Store the JWT itself as the hash for simplicity
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      },
    });

    // Generate access token
    const accessToken = jwt.sign({ userId: user.id }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN,
    });

    // Set cookies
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
      user: { id: user.id, name: user.name, email: user.email },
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

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(401).json({ error: "Invalid credentials." });
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      return res.status(401).json({ error: "Invalid credentials." });
    }

    // Revoke previous refresh tokens (security best practice)
    await prisma.refreshToken.updateMany({
      where: { userId: user.id, revoked: false },
      data: { revoked: true },
    });

    // Create new refresh token
    const refreshToken = jwt.sign(
      { userId: user.id },
      JWT_SECRET,
      { expiresIn: REFRESH_TOKEN_EXPIRES_IN }
    );

    const refreshTokenHash = jwt.sign(
      { userId: user.id, token: refreshToken },
      JWT_SECRET
    );

    await prisma.refreshToken.create({
      data: {
        hash: refreshTokenHash,
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const accessToken = jwt.sign({ userId: user.id }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN,
    });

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
      user: { id: user.id, name: user.name, email: user.email },
      message: "Logged in successfully.",
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

// Logout - revoke refresh token
app.post("/api/auth/logout", async (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    if (refreshToken) {
      await prisma.refreshToken.updateMany({
        where: { hash: refreshToken, revoked: false },
        data: { revoked: true },
      });
    }

    // Clear cookies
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

    // Verify refresh token
    let decoded;
    try {
      decoded = jwt.verify(refreshToken, JWT_SECRET);
    } catch (err) {
      return res.status(403).json({ error: "Invalid or expired refresh token." });
    }

    // Check if token is revoked in DB
    const storedToken = await prisma.refreshToken.findFirst({
      where: { hash: refreshToken, revoked: false },
    });

    if (!storedToken) {
      return res.status(403).json({ error: "Refresh token revoked or not found." });
    }

    // Generate new access token
    const newAccessToken = jwt.sign({ userId: decoded.userId }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN,
    });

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

// SSRF URL validation

// Rate limiter per domain
const domainRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Too many requests from this domain, please try again later.' },
});

// Website routes
app.post("/api/websites", authLimiter, async (req, res) => {
  try {
    const { name, url } = req.body;

    // Validate inputs
    if (!name || !url) {
      return res.status(400).json({ error: "Name and URL are required." });
    }

    // Validate URL for SSRF
    const urlValidation = validateURL(url);
    if (!urlValidation.valid) {
      return res.status(400).json({ error: urlValidation.error });
    }

    // Check if user already has a website with this URL
    const existingWebsite = await prisma.website.findFirst({
      where: { url, userId: req.user.id },
    });

    if (existingWebsite) {
      return res.status(409).json({ error: "Website already added." });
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
    
    // Extract basic info using Cheerio
    const $ = cheerio.load(html);
    const title = $("title").first().text() || name;
    const canonical = $("link[rel='canonical']").first().attr("href") || url;

    const website = await prisma.website.create({
      data: {
        name,
        url,
        title,
        canonical,
        userId: req.user.id,
      },
    });

    res.status(201).json({
      success: true,
      website,
      message: "Website added successfully.",
    });
  } catch (error) {
    console.error("Website add error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

app.get("/api/websites", authLimiter, async (req, res) => {
  try {
    const page = parseInt(req.query.page ) || 1;
    const limit = parseInt(req.query.limit ) || 10;
    const skip = (page - 1) * limit;

    const websites = await prisma.website.findMany({
      where: { userId: req.user.id },
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
    });

    const total = await prisma.website.count({
      where: { userId: req.user.id },
    });

    res.json({
      success: true,
      websites,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total,
    });
  } catch (error) {
    console.error("Websites fetch error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

app.get("/api/websites/:id", authLimiter, async (req, res) => {
  try {
    const website = await prisma.website.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });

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
    const { name, url } = req.body;

    // Validate URL for SSRF if being updated
    if (url) {
      const urlValidation = validateURL(url);
      if (!urlValidation.valid) {
        return res.status(400).json({ error: urlValidation.error });
      }
    }

    const website = await prisma.website.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });

    if (!website) {
      return res.status(404).json({ error: "Website not found or access denied." });
    }

    // If URL is changing, validate the new URL
    if (url && url !== website.url) {
      const existingWebsite = await prisma.website.findFirst({
        where: { url, userId: req.user.id },
      });

      if (existingWebsite) {
        return res.status(409).json({ error: "This URL is already added." });
      }
    }

    const updatedWebsite = await prisma.website.update({
      where: { id: req.params.id },
      data: {
        name: name || website.name,
        url: url || website.url,
      },
    });

    res.json({
      success: true,
      website: updatedWebsite,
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

    // Validate input
    if (!websiteId) {
      return res.status(400).json({ error: "Website ID is required." });
    }

    // Check ownership
    const website = await prisma.website.findFirst({
      where: { id: websiteId, userId: req.user.id },
    });

    if (!website) {
      return res.status(404).json({ error: "Website not found or access denied." });
    }

    // Check if there's already a running scrape for this website
    const existingJob = await scrapingQueue.getJob(`website_${websiteId}`);
    if (existingJob) {
      return res.status(409).json({ error: "A scrape job is already running for this website. Please wait or retry later." });
    }

    // Create scrape job
    const job = await scrapingQueue.add('scrape_job', {
      websiteId,
      config: website.configuration || {},
      usePlaywright: website.mode === 'javascript',
    }, {
      jobId: `website_${websiteId}`,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 5000,
      },
      removeOnComplete: true,
      removeOnFail: false,
    });

    // Record start time for duration calculation
    await prisma.$executeRaw`
      UPDATE websites SET scrape_started_at = NOW() WHERE id = ${websiteId}
    `;

    res.json({
      success: true,
      jobId: job.id,
      websiteId,
      status: 'queued',
      message: 'Scrape job queued successfully',
    });
  } catch (error) {
    console.error("Manual scrape error:", error);
    res.status(500).json({ error: "Internal server error." });
  }
});

app.delete("/api/websites/:id", authLimiter, async (req, res) => {
    const website = await prisma.website.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });

    if (!website) {
      return res.status(404).json({ error: "Website not found or access denied." });
    }

    await prisma.website.delete({
      where: { id: req.params.id },
    });

    res.json({
      success: true,
      message: "Website deleted successfully.",
    });
  }
);

// --- Protected route example ---
app.get("/api/auth/me", async (req, res) => {
  try {
    const accessToken = req.cookies.accessToken;
    if (!accessToken) {
      return res.status(401).json({ error: "No access token provided." });
    }

    let decoded;
    try {
      decoded = jwt.verify(accessToken, JWT_SECRET);
    } catch (err) {
      return res.status(403).json({ error: "Invalid or expired access token." });
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, name: true, email: true, createdAt: true },
    });

    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    res.json({
      success: true,
      user,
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
    // Don't connect to DB here - Prisma manages its own connection
    // Just listen on the port
    app.listen(PORT, () => {
      console.log(`≡뿯ƽ뿯½뿯½ WebPulse Backend running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();

// Handle unhandled promise rejections
process.on("unhandledRejection", (reason) => {
