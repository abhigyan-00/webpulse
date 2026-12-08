'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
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

interface Snapshot {
  id: string;
  website_id: string;
  config_hash: string | null;
  data: string;
  fingerprint: string | null;
  scrape_job_id: string | null;
  created_at: string;
}

interface Notification {
  id: string;
  user_id: string;
  type: string;
  related_id: string | null;
  is_read: boolean;
  message: string;
  created_at: string;
}

export default function WebsiteDetailPage() {
  const { id } = useParams();
  const websiteId = typeof id === 'string' ? id : id?.[0] || '';
  const [website, setWebsite] = useState<Website | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    if (!websiteId) return;
    loadData();
  }, [websiteId]);

  async function loadData() {
    try {
      const websiteRes = await api.getWebsite(websiteId);
      setWebsite(websiteRes.website);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load website');
    }

    try {
      const snapshotsData = await api.getSnapshots(websiteId);
      setSnapshots(snapshotsData.snapshots || []);
    } catch {
      // Ignore
    }

    try {
      const notifData = await api.getNotifications();
      setNotifications(notifData.notifications || []);
    } catch {
      // Ignore
    }

    setIsLoading(false);
  }

  async function handleScrape() {
    try {
      await api.scrapeWebsite(websiteId);
      toast.success('Scrape job started!');
      loadData();
    } catch (error: any) {
      toast.error(error.message || 'Scrape failed');
    }
  }

  async function handleDelete() {
    if (!confirm('Are you sure you want to delete this website?')) return;

    try {
      await api.deleteWebsite(websiteId);
      toast.success('Website deleted');
      router.push('/dashboard');
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete website');
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <h3 className="text-xl font-medium text-gray-900">Loading...</h3>
        </div>
      </div>
    );
  }

  if (!website) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-900">Website Not Found</h2>
          <button
            onClick={() => router.push('/dashboard')}
            className="mt-4 bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="flex">
        <Sidebar />
        <main className="flex-1 p-8 lg:pl-80 bg-gray-50 min-h-screen">
          <div className="max-w-6xl mx-auto">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h1 className="text-3xl font-bold text-gray-900">{website.name}</h1>
                <p className="text-gray-600 text-sm">{website.url}</p>
              </div>
              <div className="flex gap-2">
                <Link
                  href={`/websites/${id}/edit`}
                  className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.414l8.586-8.586z" />
                  </svg>
                  Edit
                </Link>
                <button
                  onClick={handleScrape}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L-4 4m4 4v4.6m2 1.2M6.4 9l4.4 4.4" />
                  </svg>
                  Scrape Now
                </button>
                <button
                  onClick={handleDelete}
                  className="flex items-center gap-2 px-4 py-2 bg-red-100 text-red-600 rounded-lg text-sm font-medium hover:bg-red-200 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  Delete
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h3 className="text-sm font-semibold text-gray-500 uppercase mb-3">Status</h3>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-green-500"></span>
                  <span className="text-sm font-medium text-gray-900">Active</span>
                </div>
                <p className="text-xs text-gray-500 mt-2">
                  {website.last_scraped_at
                    ? `Last scraped: ${new Date(website.last_scraped_at).toLocaleDateString()}`
                    : 'Never scraped'}
                </p>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h3 className="text-sm font-semibold text-gray-500 uppercase mb-3">Snapshots</h3>
                <div className="text-2xl font-bold text-gray-900">{snapshots.length}</div>
                <p className="text-xs text-gray-500 mt-2">Total page snapshots captured</p>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h3 className="text-sm font-semibold text-gray-500 uppercase mb-3">Alerts</h3>
                <div className="text-2xl font-bold text-gray-900">
                  {notifications.filter((n) => !n.is_read).length}
                </div>
                <p className="text-xs text-gray-500 mt-2">Unread notifications</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Recent Snapshots */}
              <div className="lg:col-span-2">
                <h2 className="text-xl font-semibold text-gray-900 mb-4">Recent Snapshots</h2>
                {snapshots.length === 0 ? (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 text-center">
                    <p className="text-gray-500">No snapshots yet. Click "Scrape Now" to capture data.</p>
                  </div>
                ) : (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-200">
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Job ID</th>
                          <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Fingerprint</th>
                          <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {snapshots.slice(0, 10).map((s) => (
                          <tr key={s.id} className="hover:bg-gray-50/50 transition-colors">
                            <td className="px-6 py-3">
                              <span className="text-xs text-gray-500 truncate max-w-xs">{s.scrape_job_id || '-'}</span>
                            </td>
                            <td className="px-6 py-3">
                              <span className="text-xs text-gray-500 truncate">{s.fingerprint || '-'}</span>
                            </td>
                            <td className="px-6 py-3 text-right">
                              <span className="text-xs text-gray-500">
                                {new Date(s.created_at).toLocaleDateString()}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Recent Notifications */}
              <div className="lg:col-span-1">
                <h2 className="text-xl font-semibold text-gray-900 mb-4">Recent Activity</h2>
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
                  {notifications.slice(0, 5).length === 0 ? (
                    <p className="text-gray-500 text-sm">No notifications yet.</p>
                  ) : (
                    <div className="space-y-4">
                      {notifications.slice(0, 5).map((n) => (
                        <div key={n.id} className="flex gap-3 p-3 rounded-lg bg-gray-50/50">
                          <div className="w-8 h-8 rounded-lg flex items-center justify-center {n.type === 'scrape_completed' ? 'bg-green-100 text-green-600' : 'bg-blue-100 text-blue-600'}">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                          </div>
                          <div className="flex-1">
                            <p className="text-sm text-gray-900">{n.message}</p>
                            <p className="text-xs text-gray-500">
                              {new Date(n.created_at).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}