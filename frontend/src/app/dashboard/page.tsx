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
      loadWebsites();
    } catch (err) {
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
    try {
      await api.scrapeManual(websiteId);
      toast.success("Scrape job started!");
      loadWebsites();
    } catch (error: any) {
      toast.error(error.message || "Scrape failed");
    }
  }

  async function handleDelete(websiteId: string) {
    if (!confirm("Are you sure you want to delete this website?")) return;
    try {
      await api.deleteWebsite(id);
      toast.success("Website deleted");
      loadWebsites();
    } catch (error: any) {
      toast.error(error.message || "Failed to delete website");
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <h3 className="text-xl font-medium">Loading Dashboard...</h3>
          <p className="text-gray-600 text-sm py-2">Fetching your authenticated status and websites...</p>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Sidebar />
        <main className="flex-1 p-6 lg:pl-80 bg-gray-50 min-h-screen">
          <div className="max-w-2xl mx-auto text-center py-20">
            <h1 className="text-4xl font-bold text-gray-900">WebPulse Dashboard</h1>
            <p className="text-gray-600 mb-8">You're logged in. Redirecting to your dashboard...</p>
            <button
              onClick={() => router.push("/dashboard")}
              className="bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors"
            >
              Go to Dashboard
            </button>
          </div>
        </main>
      </div>
    );
  }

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
              Register
            </button>
            <button
              onClick={() => router.push("/auth/login")}
              className="w-full py-3 px-4 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
            >
              Log In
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