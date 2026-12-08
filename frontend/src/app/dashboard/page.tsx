'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { Sidebar } from '@/components/Sidebar';
import Link from 'next/link';
import { api } from '@/lib/api';

interface Website {
  id: string;
  name: string;
  url: string;
  title: string | null;
  canonical: string | null;
  user_id: string;
  created_at: string;
  scrape_started_at: string | null;
  last_scraped_at: string | null;
}

export default function DashboardPage() {
  const [websites, setWebsites] = useState<Website[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const router = useRouter();

  useEffect(() => {
    checkAuthAndLoad();
  }, []);

  async function checkAuthAndLoad() {
    try {
      const res = await api.me();
      if (!res.success) {
        toast.error('Please log in to view dashboard');
        router.push('/auth/login');
        return;
      }
      loadWebsites();
    } catch (error: any) {
      toast.error(error.message || 'Failed to connect to server');
      router.push('/auth/login');
    } finally {
      setIsLoading(false);
    }
  }

  async function loadWebsites() {
    try {
      const data = await api.getWebsites();
      setWebsites(data.websites || []);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load websites');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }

  async function handleScrape(websiteId: string) {
    try {
      await api.scrapeWebsite(websiteId);
      toast.success('Scrape job started!');
      loadWebsites();
    } catch (error: any) {
      toast.error(error.message || 'Scrape failed');
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Are you sure you want to delete this website?')) return;

    try {
      await api.deleteWebsite(id);
      toast.success('Website deleted successfully');
      loadWebsites();
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete website');
    }
  }

  const totalWebsites = websites.length;
  const totalScrapes = websites.reduce((sum, w) => sum + (w.last_scraped_at ? 1 : 0), 0);
  const activeWebsites = websites.filter(w => w.scrape_started_at).length;

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <h3 className="text-xl font-medium text-gray-900">Loading Dashboard...</h3>
          <p className="text-gray-500 text-sm mt-2">Fetching your monitored websites</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="flex">
        <Sidebar />
        <main className="flex-1 p-8 lg:pl-80 bg-gray-50 min-h-screen">
          {/* Header */}
          <header className="flex items-center justify-between mb-8">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <div className="w-3 h-3 rounded-full bg-green-500"></div>
                <span className="text-xs font-medium text-green-600">All Systems Operational</span>
              </div>
              <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
              <p className="text-gray-600 text-sm">Monitor and manage your websites</p>
            </div>
            <button
              onClick={() => {
                setIsRefreshing(true);
                loadWebsites();
              }}
              disabled={isRefreshing}
              className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="flex items-center gap-2">
                {isRefreshing ? (
                  <>
                    <svg className="w-4 h-4 animate-spin text-blue-600" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l-1.61-1.61a8.025 8.025 0 011.61-7.937z" />
                    </svg>
                    <span className="text-xs font-medium text-gray-600 animate-pulse">Refreshing...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    <span className="text-xs font-medium text-gray-600">Refresh</span>
                  </>
                )}
              </div>
            </button>
          </header>

          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase">Total Websites</p>
                  <p className="text-2xl font-bold text-gray-900 mt-1">{totalWebsites}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center text-blue-600">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 011-1v-4a1 1 0 011-1h2a1 1 0 011-1v-4a1 1 0 011-1v-4a1 1 0 011-1v-4a1 1 0 011-1" />
                  </svg>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase">Total Scrapes</p>
                  <p className="text-2xl font-bold text-gray-900 mt-1">{totalScrapes}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center text-green-600">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l3-3-3-3z" />
                  </svg>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-gray-500 uppercase">Active Monitors</p>
                  <p className="text-2xl font-bold text-gray-900 mt-1">{activeWebsites}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center text-green-600">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v1m-3 6h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* Websites Section */}
          <div className="space-y-6">
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold text-gray-900">Monitored Websites</h2>
                <button
                  onClick={() => router.push('/websites/add')}
                  className="flex items-center gap-2 px-3 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  Add Website
                </button>
              </div>

              {websites.length === 0 ? (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 text-center">
                  <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-4">
                    <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 011-1v-4a1 1 0 011-1h2a1 1 0 011-1v-4a1 1 0 011-1v-4a1 1 0 011-1" />
                    </svg>
                  </div>
                  <h3 className="text-lg font-medium text-gray-900 mb-2">No websites added yet</h3>
                  <p className="text-gray-500 text-sm mb-4">Start monitoring by adding your first website</p>
                  <button
                    onClick={() => router.push('/websites/add')}
                    className="bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors"
                  >
                    Add Your First Website
                  </button>
                </div>
              ) : (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200">
                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Website</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">URL</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Last Scraped</th>
                        <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {websites.map((site) => (
                        <tr key={site.id} className="hover:bg-gray-50/50 transition-colors">
                          <td className="px-6 py-4">
                            <div className="font-medium text-gray-900">{site.name}</div>
                            <div className="text-xs text-gray-500">{site.title || 'No title available'}</div>
                          </td>
                          <td className="px-6 py-4">
                            <a
                              href={site.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-600 hover:underline break-all"
                            >
                              {site.url}
                            </a>
                          </td>
                          <td className="px-6 py-4">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-green-500"></span>
                              <span className="text-xs text-green-600 font-medium">
                                {site.last_scraped_at ? new Date(site.last_scraped_at).toLocaleDateString() : 'Never'}
                              </span>
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center gap-2 justify-end">
                              <Link
                                href={`/websites/${site.id}`}
                                className="px-3 py-2 bg-green-50 text-green-600 text-xs rounded-lg hover:bg-green-100 transition-colors"
                              >
                                View
                              </Link>
                              <Link
                                href={`/websites/${site.id}/edit`}
                                className="px-3 py-2 bg-blue-50 text-blue-600 text-xs rounded-lg hover:bg-blue-100 transition-colors"
                              >
                                Edit
                              </Link>
                              <button
                                onClick={() => handleScrape(site.id)}
                                className="px-3 py-2 bg-blue-100 text-blue-600 text-xs rounded-lg hover:bg-blue-200 transition-colors"
                              >
                                Scrape
                              </button>
                              <button
                                onClick={() => handleDelete(site.id)}
                                className="px-3 py-2 text-gray-600 text-xs rounded-lg hover:bg-gray-100 hover:text-red-600 transition-colors"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h3 className="text-sm font-semibold text-gray-500 uppercase mb-4">Summary</h3>
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-600">Total Websites</span>
                    <span className="text-sm font-semibold text-gray-900">{totalWebsites}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-600">Total Scrapes</span>
                    <span className="text-sm font-semibold text-gray-900">{totalScrapes}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-600">Active Monitors</span>
                    <span className="text-sm font-semibold text-gray-900">{activeWebsites}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-600">Pending</span>
                    <span className="text-sm font-semibold text-gray-900">
                      {websites.filter(w => !w.last_scraped_at).length}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h3 className="text-sm font-semibold text-gray-500 uppercase mb-4">Quick Actions</h3>
                <div className="space-y-3">
                  <button
                    onClick={() => router.push('/websites/add')}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg text-left text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    <span className="font-medium">Add New Website</span>
                    <span className="text-xs text-gray-500 block">Enter URL to start monitoring</span>
                  </button>
                  <button
                    onClick={() => loadWebsites()}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg text-left text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    <span className="font-medium">Refresh All Data</span>
                    <span className="text-xs text-gray-500 block">Refresh website status</span>
                  </button>
                  <button
                    onClick={() => router.push('/scheduling')}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg text-left text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    <span className="font-medium">Setup Scheduling</span>
                    <span className="text-xs text-gray-500 block">Set automatic scraping intervals</span>
                  </button>
                </div>
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}