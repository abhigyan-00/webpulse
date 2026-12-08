// SSRF Protection Middleware
// Blocks requests to localhost, private IPs, link-local addresses,
// cloud metadata services, forbidden ports, and unsupported protocols.
// Also validates redirect destinations.

/**
 * Validate URL for SSRF safety
 * @param {string} urlString - The URL to validate
 * @returns {object} - { valid: boolean, error?: string }
 */
function validateURL(urlString) {
  try {
    const parsed = new URL(urlString);

    // Block localhost and 127.0.0.1
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return { valid: false, error: 'Localhost addresses are blocked' };
    }

    // Block private IPv4 ranges
    const ipv4Regex = /^((192\.168|10\.|172\.(16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31)\.)/;
    if (ipv4Regex.test(parsed.hostname)) {
      return { valid: false, error: 'Private IP ranges are blocked' };
    }

    // Block link-local addresses (169.254.x.x)
    if (parsed.hostname.startsWith('169.254')) {
      return { valid: false, error: 'Link-local addresses are blocked' };
    }

    // Block cloud metadata services
    if (parsed.hostname === '169.254.169.254') {
      return { valid: false, error: 'Cloud metadata service access blocked' };
    }

    // Block forbidden ports
    const forbiddenPorts = [22, 23, 25, 80, 110, 143, 443, 993, 995, 587, 3389, 8080, 8443, 9000];
    if (parsed.port && forbiddenPorts.includes(parseInt(parsed.port))) {
      return { valid: false, error: 'Forbidden ports are blocked' };
    }

    // Block unsupported protocols (only http: and https: allowed)
    const allowedProtocols = ['http:', 'https:'];
    if (!allowedProtocols.includes(parsed.protocol)) {
      return { valid: false, error: 'Only HTTP/HTTPS protocols are allowed' };
    }

    return { valid: true };
  } catch (e) {
    return { valid: false, error: 'Invalid URL format' };
  }
}

/**
 * Validate redirect destinations
 * @param {string} redirectUrl - The redirect URL to validate
 * @returns {object} - { valid: boolean, error?: string }
 */
function validateRedirectURL(redirectUrl) {
  try {
    const parsed = new URL(redirectUrl);

    // Same checks as validateURL
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return { valid: false, error: 'Localhost redirect blocked' };
    }

    const ipv4Regex = /^((192\.168|10\.|172\.(16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31)\.)/;
    if (ipv4Regex.test(parsed.hostname)) {
      return { valid: false, error: 'Private IP redirect blocked' };
    }

    if (parsed.hostname.startsWith('169.254')) {
      return { valid: false, error: 'Link-local redirect blocked' };
    }

    // Limit redirect hops
    if (parsed.href.includes('..')) {
      return { valid: false, error: 'Redirect path traversal blocked' };
    }

    return { valid: true };
  } catch (e) {
    return { valid: false, error: 'Invalid redirect URL' };
  }
}

/**
 * Express middleware: SSRF protection
 */
function ssrfMiddleware(req, res, next) {
  if (req.method === 'CONNECT') {
    return next(); // Allow CONNECT for HTTPS proxying
  }

  if (!req.url) {
    return next();
  }

  // Parse the URL from the request
  let urlString;
  try {
    // For Express, req.url is the path + query string
    // We need to reconstruct the full URL from the request
    const protocol = req.secure ? 'https' : 'http';
    const host = req.get('host') || 'localhost';
    urlString = `${protocol}://${host}${req.url}`;
  } catch (e) {
    return next(); // Continue if we can't parse
  }

  const result = validateURL(urlString);

  if (!result.valid) {
    return res.status(400).json({ error: result.error || 'SSRF blocked' });
  }

  // Check redirects - we need to validate the initial request URL
  // Note: For redirect validation, we'd need to follow redirects and check each one
  // This is a basic implementation - full redirect chain validation would require
  // a more complex middleware that follows the redirect chain

  next();
}

/**
 * Export all SSRF functions for use in routes
 */
module.exports = {
  validateURL,
  validateRedirectURL,
  ssrfMiddleware,
};
