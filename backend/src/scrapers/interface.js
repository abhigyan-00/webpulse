// Scraper Interface and Configuration
// Defines the standard contract for all scraper adapters

/**
 * Scraper Configuration Schema
 * Users define extraction rules using this structure
 */
const scraperConfigSchema = {
  /** CSS selector to target */
  cssSelector: { type: 'string', required: true },
  /** Field name in the result object */
  fieldName: { type: 'string', required: true },
  /** Extraction type: 'text', 'attribute', 'html' */
  extractionType: { 
    type: 'string', 
    enum: ['text', 'attribute', 'html'], 
    required: true 
  },
  /** Attribute name (if extractionType is 'attribute') */
  attributeName: { type: 'string', required: false },
  /** Whether the field is required */
  required: { type: 'boolean', default: true },
  /** Validation rule (optional) */
  validation: { type: 'string', enum: ['email', 'url', 'number', 'minLength', 'maxLength'], required: false },
};

/**
 * Scraper Adapter Interface
 * All scraper adapters must implement this contract
 */
class ScraperAdapter {
  /**
   * Fetch HTML content from a URL
   * @param {string} url - The URL to fetch
   * @param {object} options - Fetch options
   * @returns {Promise<string>} - HTML content
   * @throws {Error} - If fetch fails
   */
  async fetchHTML(url, options = {}) {
    throw new Error('Method not implemented: fetchHTML');
  }

  /**
   * Extract data from HTML using a configuration rule
   * @param {string} html - The HTML content
   * @param {object} config - Extraction configuration
   * @returns {object} - Extracted data { [fieldName]: value }
   * @throws {Error} - If extraction fails
   */
  extractData(html, config) {
    throw new Error('Method not implemented: extractData');
  }

  /**
   * Get supported extraction types
   * @returns {string[]} - List of supported extraction types
   */
  getSupportedExtractionTypes() {
    return ['text', 'attribute', 'html'];
  }
}

module.exports = ScraperAdapter;

/**
 * Cheerio-based Scraper Adapter
 * For static HTML pages
 */
class CheerioAdapter extends ScraperAdapter {
  constructor() {
    super();
    const axios = require('axios');
    const cheerio = require('cheerio');
    this.axios = axios;
    this.cheerio = cheerio;
  }

  /**
   * Fetch HTML content from a URL using axios + cheerio
   * @param {string} url - The URL to fetch
   * @param {object} options - Fetch options
   * @returns {Promise<string>} - HTML content
   * @throws {Error} - If fetch fails
   */
  async fetchHTML(url, options = {}) {
    const defaults = {
      timeout: options.timeout || 30000,
      maxBodyLength: options.maxBodyLength || 10 * 1024 * 1024, // 10MB
      validateStatus: options.validateStatus || (status => status >= 200 && status < 300),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        ...options.headers,
      },
    };

    try {
      const response = await this.axios.get(url, defaults);
      
      // Check response size
      if (response.data.length > defaults.maxBodyLength) {
        throw new Error(`Response too large: ${response.data.length} bytes`);
      }

      return response.data;
    } catch (error) {
      // Differentiate error types
      if (error.code === 'ECONNREFUSED') {
        throw new Error('Connection refused - the server might be blocking us');
      }
      if (error.code === 'ETIMEDOUT') {
        throw new Error('Request timed out');
      }
      if (error.response && error.response.status) {
        throw new Error(`HTTP ${error.response.status}: ${error.response.statusText}`);
      }
      throw new Error(error.message || 'Failed to fetch URL');
    }
  }

  /**
   * Extract data from HTML using a configuration rule
   * @param {string} html - The HTML content
   * @param {object} config - Extraction configuration { cssSelector, fieldName, extractionType, attributeName, validation }
   * @returns {object} - Extracted data { [fieldName]: value }
   * @throws {Error} - If extraction fails
   */
  extractData(html, config) {
    if (!html || html.trim().length === 0) {
      throw new Error('Empty HTML content');
    }

    const $ = this.cheerio.load(html);
    const selector = config.cssSelector;
    const attributeName = config.attributeName;
    const extractionType = config.extractionType;

    // Find elements matching the selector
    const elements = $(selector);

    if (elements.length === 0) {
      if (config.required) {
        throw new Error(`No elements found matching selector: ${selector}`);
      }
      return { [config.fieldName]: null };
    }

    let value;

    switch (extractionType) {
      case 'text':
        value = $(selector).first().text();
        break;
      case 'attribute':
        if (!attributeName) {
          throw new Error('attributeName is required for attribute extraction');
        }
        value = $(selector).first().attr(attributeName);
        break;
      case 'html':
        value = $(selector).first().html();
        break;
      default:
        throw new Error(`Unsupported extraction type: ${extractionType}`);
    }

    // Trim whitespace from text
    if (typeof value === 'string') {
      value = value.trim();
    }

    // Apply validation if specified
    if (config.validation) {
      const validatorMap = {
        email: (val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) ? val : null,
        url: (val) => /^https?:\/\/.+/.test(val) ? val : null,
        number: (val) => !isNaN(val) ? Number(val) : null,
        minLength: (val) => val && val.length >= (config.validationMin || 1) ? val : null,
        maxLength: (val) => val && val.length <= (config.validationMax || 1000) ? val : null,
      };

      const validator = validatorMap[config.validation];
      if (validator) {
        const validated = validator(value);
        if (validated === null) {
          throw new Error(`Validation failed for field: ${config.fieldName}`);
        }
        value = validated;
      }
    }

    return { [config.fieldName]: value };
  }

  /**
   * Get supported extraction types
   * @returns {string[]} - List of supported extraction types
   */
  getSupportedExtractionTypes() {
    return ['text', 'attribute', 'html'];
  }
}

module.exports = CheerioAdapter;

/**
 * Playwright-based Scraper Adapter
 * For JavaScript-rendered pages (optional, heavier)
 */
class PlaywrightAdapter extends ScraperAdapter {
  constructor() {
    super();
    // Playwright is loaded lazily to avoid bundling issues
    this.page = null;
    this.browser = null;
  }

  /**
   * Initialize Playwright browser (lazy loading)
   */
  async init() {
    if (!this.browser) {
      const { chromium } = require('playwright');
      this.browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
      });
    }
    this.page = await this.browser.newPage();
    
    // Set default viewport and user agent
    await this.page.setViewportSize({ width: 1920, height: 1080 });
    await this.page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
  }

  /**
   * Fetch HTML content from a URL using Playwright
   * @param {string} url - The URL to fetch
   * @param {object} options - Fetch options
   * @returns {Promise<string>} - HTML content
   * @throws {Error} - If fetch fails
   */
  async fetchHTML(url, options = {}) {
    await this.init();
    
    const defaults = {
      timeout: options.timeout || 60000,
      waitUntil: options.waitUntil || 'networkidle',
    };

    try {
      await this.page.goto(url, defaults);
      const html = await this.page.content();
      return html;
    } catch (error) {
      if (error.message.includes('Timeout')) {
        throw new Error('Playwright request timed out - the page might be blocking automated access');
      }
      throw new Error(`Playwright error: ${error.message}`);
    }
  }

  /**
   * Extract data from HTML using a configuration rule
   * Note: Playwright already gives us rendered HTML, so we use cheerio-like extraction
   * @param {string} html - The HTML content (from Playwright)
   * @param {object} config - Extraction configuration
   * @returns {object} - Extracted data { [fieldName]: value }
   * @throws {Error} - If extraction fails
   */
  extractData(html, config) {
    // Use the same logic as CheerioAdapter since we have actual HTML
    // In a full implementation, we'd instantiate cheerio here
    // For now, return null to indicate Playwright extraction needs cheerio integration
    return { [config.fieldName]: null };
  }

  /**
   * Close the browser
   */
  async close() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
    }
  }
}

module.exports = PlaywrightAdapter;

/**
 * Scraper Engine - Main entry point
 * Coordinates between adapters, configuration, and error handling
 */
class ScraperEngine {
  constructor() {
    this.cheerioAdapter = new (require('./cheerioAdapter'))();
    this.playwrightAdapter = new (require('./playwrightAdapter'))();
    this.runningScrapes = new Set(); // Track running scrapes for idempotency
  }

  /**
   * Scrape a website with given configuration
   * @param {string} url - The website URL
   * @param {object} config - Scraper configuration
   * @param {object} options - Additional options
   * @param {number} options.timeout - Request timeout in ms
   * @param {boolean} options.usePlaywright - Whether to use Playwright adapter
   * @returns {Promise<object>} - { success, data, error, websiteUrl }
   */
  async scrape(url, config, options = {}) {
    const { timeout = 30000, usePlaywright = false } = options;

    // Generate a unique key for idempotency
    const scrapeKey = `${url}|${JSON.stringify(config)}`;

    // Check if we're already processing this scrape
    if (this.runningScrapes.has(scrapeKey)) {
      return { success: false, error: 'Scrape already in progress, please wait' };
    }

    this.runningScrapes.add(scrapeKey);

    try {
      // Validate URL (SSRF protection)
      const urlObj = new URL(url);
      if (!['http:', 'https:'].includes(urlObj.protocol)) {
        return { success: false, error: 'Only HTTP/HTTPS URLs are allowed' };
      }

      // Choose adapter
      const adapter = usePlaywright ? this.playwrightAdapter : this.cheerioAdapter;

      // Fetch HTML
      const html = await adapter.fetchHTML(url, { timeout });

      // Extract data based on configuration
      // config can be an array of rules or a single rule
      const configs = Array.isArray(config) ? config : [config];
      const results = {};

      for (const singleConfig of configs) {
        try {
          const extracted = adapter.extractData(html, singleConfig);
          Object.assign(results, extracted);
        } catch (extractError) {
          // Log extraction error but continue with other fields
          console.error(`Extraction error for ${singleConfig.fieldName}:`, extractError.message);
          results[singleConfig.fieldName] = null;
        }
      }

      return {
        success: true,
        data: results,
        error: null,
        websiteUrl: url,
      };
    } catch (error) {
      console.error(`Scrape error for ${url}:`, error.message);
      return {
        success: false,
        data: {},
        error: error.message,
        websiteUrl: url,
      };
    } finally {
      // Mark scrape as complete (remove from running set after short delay)
      setTimeout(() => {
        this.runningScrapes.delete(scrapeKey);
      }, 5000);
    }
  }

  /**
   * Batch scrape multiple URLs with same configuration
   * @param {Array} tasks - Array of { url, config, options }
   * @returns {Promise<Array>} - Array of scrape results
   */
  async batchScrape(tasks) {
    const results = [];
    for (const task of tasks) {
      const result = await this.scrape(task.url, task.config, task.options);
      results.push(result);
    }
    return results;
  }
}

module.exports = ScraperEngine;
