"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import Sidebar from "@/components/Sidebar";
import Link from "next/link";
import { api } from "@/lib/api";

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
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [scraping, setScraping] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    checkAuthAndLoad();
  }, [router]);

  async function checkAuthAndLoad() {
    try {
      const res = await api.me();
      if (!res.success) {
        toast.error("Please log in to view dashboard");
        router.push("/auth/login");
        return;
      }
      setIsAuthenticated(true);
      loadWebsites();
    } catch (err) {
      setIsAuthenticated(false);
      router.push("/auth/login");
    } finally {
      setIsLoading(false);
    }
  }

  async function loadWebsites() {
    try {
      const data = await api.getWebsites();
      setWebsites(data.websites || []);
    } catch (error: any) {
      toast.error(error.message || "Failed to load websites");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleManualScrape(websiteId: string) {
    setScraping(websiteId);
    try {
      await api.scrapeWebsite(websiteId);
      toast.success("Scrape job started!");
      loadWebsites();
    } catch (error: any) {
      toast.error(error.message || "Scrape failed");
    } finally {
      setScraping(null);
    }
  }

  async function handleDelete(websiteId: string) {
    if (!confirm("Are you sure you want to delete this website?")) return;
    try {
      await api.deleteWebsite(websiteId);
      toast.success("Website deleted");
      loadWebsites();
    } catch (error: any) {
      toast.error(error.message || "Failed to delete website");
    }
  }

  const quickActions = [
    {
      title: "Add Website",
      description: "Start monitoring a new website",
      href: "/websites/add",
      color: "bg-blue-600 hover:bg-blue-700",
      icon: "plus",
    },
    {
      title: "Notifications",
      description: "View scrape alerts and updates",
      href: "/notifications",
      color: "bg-purple-600 hover:bg-purple-700",
      icon: "bell",
    },
    {
      title: "Scheduling",
      description: "Set up automatic recurring scrapes",
      href: "/scheduling",
      color: "bg-indigo-600 hover:bg-indigo-700",
      icon: "clock",
    },
  ];

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <h3 className="text-xl font-medium text-gray-900">Loading...</h3>
          <p className="text-gray-600 text-sm py-2">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="max-w-md w-full px-4">
          <div className="bg-white rounded-2xl shadow-lg p-8">
            <h2 className="text-3xl font-bold text-center text-gray-900 mb-2">WebPulse</h2>
            <p className="text-gray-600 text-center mb-8">
              Monitor your websites and get notified of changes
            </p>
            <div className="space-y-4">
              <button
                onClick={() => router.push("/auth/register")}
                className="w-full py-3 px-4 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 transition-colors"
              >
                Create Account
              </button>
              <button
                onClick={() => router.push("/auth/login")}
                className="w-full py-3 px-4 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
              >
                Sign In
              </button>
            </div>
            <p className="text-center text-sm text-gray-500 mt-6">
              Already have an account?{" "}
              <a href="/auth/login" className="text-blue-600 hover:underline">
                Sign in here
              </a>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <button
        onClick={() => setSidebarOpen((p) => !p)}
        className="fixed left-4 top-4 z-60 md:hidden p-3 bg-white text-gray-800 rounded-lg shadow-lg border border-gray-200"
        aria-label="Toggle menu"
      >
        {sidebarOpen ? (
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        )}
      </button>
      <Sidebar open={sidebarOpen} onToggle={() => setSidebarOpen((p) => !p)} />
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <main className={`flex-1 p-6 lg:pl-80 bg-gray-50 min-h-screen ${sidebarOpen ? 'md:hidden' : ''}`}>
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
              <p className="text-gray-600">Manage your monitored websites</p>
            </div>
            <Link
              href="/websites/add"
              className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
            >
              + Add Website
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
              <p className="text-gray-500 text-sm font-medium">Total Websites</p>
              <p className="text-2xl font-bold text-gray-900">{websites.length}</p>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
              <p className="text-gray-500 text-sm font-medium">Active Monitors</p>
              <p className="text-2xl font-bold text-gray-900">{websites.length}</p>
            </div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
              <p className="text-gray-500 text-sm font-medium">Quick Actions</p>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => router.push("/websites/add")}
                  className="flex-1 px-3 py-2 bg-blue-600 text-white text-xs rounded-md hover:bg-blue-700 transition-colors"
                >
                  Add Site
                </button>
                <button
                  onClick={() => router.push("/notifications")}
                  className="flex-1 px-3 py-2 bg-purple-600 text-white text-xs rounded-md hover:bg-purple-700 transition-colors"
                >
                  Notifications
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            {quickActions.map((action) => (
              <Link
                key={action.title}
                href={action.href}
                className={`group ${action.color} text-white rounded-xl p-6 shadow-sm hover:shadow-md transition-all transform hover:-translate-y-1`}
              >
                <div className="w-10 h-10 rounded-lg bg-white/20 flex items-center justify-center mb-4 group-hover:bg-white/30 transition-colors">
                  {action.icon === "plus" && (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                  )}
                  {action.icon === "bell" && (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.343C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                  )}
                  {action.icon === "clock" && (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  )}
                </div>
                <h3 className="font-semibold text-lg mb-1">{action.title}</h3>
                <p className="text-opacity-80 text-sm">{action.description}</p>
              </Link>
            ))}
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">Your Websites</h2>
              {websites.length > 0 && (
                <Link
                  href="/websites/add"
                  className="text-xs bg-blue-50 text-blue-600 px-2 py-1 rounded hover:bg-blue-100 transition-colors"
                >
                  + Add More
                </Link>
              )}
            </div>
            {websites.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-gray-500">No websites added yet. Add your first website to start monitoring.</p>
                <Link
                  href="/websites/add"
                  className="mt-4 inline-block px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
                >
                  Add Website
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Name</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">URL</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Title</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Last Scraped</th>
                      <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {websites.map((w) => (
                      <tr key={w.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="font-medium text-gray-900">{w.name}</div>
                        </td>
                        <td className="px-6 py-4">
                          <a href={w.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 text-xs hover:underline truncate max-w-xs block">
                            {w.url}
                          </a>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-gray-600 text-xs">{w.title || "—"}</span>
                        </td>
                        <td className="px-6 py-4">
                          <span className="px-2 py-1 bg-green-100 text-green-600 rounded text-xs font-medium">Active</span>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-xs text-gray-500">
                            {w.last_scraped_at ? new Date(w.last_scraped_at).toLocaleString() : "Never"}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <Link
                            href={`/websites/${w.id}`}
                            className="px-3 py-1.5 text-xs text-blue-600 rounded-md hover:bg-blue-50 transition-colors"
                          >
                            View
                          </Link>
                          <button
                            onClick={() => handleManualScrape(w.id)}
                            disabled={scraping === w.id}
                            className={`ml-2 px-3 py-1.5 text-xs rounded-md transition-colors ${
                              scraping === w.id
                                ? "bg-gray-200 text-gray-500 cursor-not-allowed"
                                : "text-green-600 hover:bg-green-50"
                            }`}
                          >
                            {scraping === w.id ? "Scraping..." : "Scrape"}
                          </button>
                          <button
                            onClick={() => handleDelete(w.id)}
                            className="ml-2 px-3 py-1.5 text-xs text-red-600 rounded-md hover:bg-red-50 transition-colors"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
