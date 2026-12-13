'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { toast } from 'react-hot-toast';
import Sidebar from '@/components/Sidebar';
import Link from 'next/link';
import { api } from '@/lib/api';

interface Website {
  id: string;
  name: string;
  url: string;
  title: string | null;
  canonical: string | null;
  userId: string;
  created_at: string;
  last_scraped_at: string | null;
}

export default function WebsitePage() {
  const { id } = useParams<{ id: string }>();
  const [website, setWebsite] = useState<Website | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (id) fetchWebsite(id);
  }, [id]);

  async function fetchWebsite(websiteId: string) {
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'}/api/websites/${websiteId}`, {
        credentials: 'include',
      });
      if (!response.ok) {
        throw new Error('Failed to load website');
      }
      const data = await response.json();
      setWebsite(data.website);
    } catch (error) {
      console.error('Error fetching website:', error);
      toast.error('Failed to load website');
    } finally {
      setIsLoading(false);
    }
  }

  const handleScrape = async () => {
    if (!id) return;
    try {
      await api.scrapeWebsite(id);
      toast.success('Scrape started!');
      fetchWebsite(id);
    } catch (error: any) {
      toast.error(error.message || 'Scrape failed');
    }
  };

  const handleDelete = async () => {
    if (!id) return;
    if (!confirm('Are you sure you want to delete this website?')) return;
    try {
      await api.deleteWebsite(id);
      toast.success('Website deleted');
      router.push('/dashboard');
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete website');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <h3 className="text-xl font-medium text-gray-900">Loading website...</h3>
        </div>
      </div>
    );
  }

  if (!website) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-900">Website not found</h2>
          <button onClick={() => router.push('/dashboard')} className="mt-4 bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700">
            Back to Dashboard
          </button>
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
          <header className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">{website.name}</h1>
              <p className="text-gray-600 text-sm">{website.url}</p>
            </div>
            <div className="flex gap-2">
              <Link href={`/websites/${website.id}/edit`} className="px-4 py-2 bg-green-50 text-green-600 text-xs rounded-lg hover:bg-green-100 transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.414l8.586-8.586z" /></svg>
                Edit
              </Link>
              <button onClick={handleScrape} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L-4 4m4 4v4.6m2 1.2M6.4 9l4.4 4.4" /></svg>
                Scrape Now
              </button>
              <button onClick={handleDelete} className="px-4 py-2 bg-red-100 text-red-600 rounded-lg text-sm font-medium hover:bg-red-200 transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3m4 4v6m4-6v6M4 7h16" /></svg>
                Delete
              </button>
            </div>
          </header>
        </div>
      </main>
    </div>
  );
}
