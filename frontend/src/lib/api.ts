const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'https://webpulse-d3uc.onrender.com';

async function apiRequest(path: string, options: RequestInit = {}) {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      credentials: 'include',
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }

    return data;
  } catch (error: any) {
    if (error.name === 'TypeError' && error.message.includes('fetch')) {
      throw new Error('Backend server is not running. Please start the backend server on port 4000.');
    }
    throw error;
  }
}

export const api = {
  // Auth
  me: () => apiRequest('/api/auth/me'),
  login: (email: string, password: string) =>
    apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (name: string, email: string, password: string) =>
    apiRequest('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),

  // Websites
  getWebsites: () => apiRequest('/api/websites'),
  getWebsite: (id: string) => apiRequest(`/api/websites/${id}`),
  addWebsite: (name: string, url: string) =>
    apiRequest('/api/websites', {
      method: 'POST',
      body: JSON.stringify({ name, url }),
    }),
  updateWebsite: (id: string, name?: string, url?: string) =>
    apiRequest(`/api/websites/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name, url }),
    }),
  deleteWebsite: (id: string) =>
    apiRequest(`/api/websites/${id}`, { method: 'DELETE' }),

  // Scrape
  scrapeWebsite: (websiteId: string) =>
    apiRequest('/api/scrape/manual', {
      method: 'POST',
      body: JSON.stringify({ websiteId }),
    }),

  // Page Snapshots
  getSnapshots: (websiteId: string) =>
    apiRequest(`/api/page-snapshots?websiteId=${websiteId}`),

  // Notifications
  getNotifications: () => apiRequest('/api/notifications'),
  markNotificationRead: (id: string) =>
    apiRequest(`/api/notifications/${id}/read`, { method: 'PUT' }),
};