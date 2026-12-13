"use client";

import type { Metadata } from 'next';
import './globals.css';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from '@/contexts/AuthContext';
import { useState } from 'react';

export const metadata: Metadata = {
  title: 'WebPulse',
  description: 'Website monitoring and scraping platform',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <Toaster position="top-right" />
          {/* Mobile hamburger toggle */}
          <button
            onClick={() => setSidebarOpen((prev) => !prev)}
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
          {/* Mobile overlay */}
          {sidebarOpen && !(
            <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden" onClick={() => setSidebarOpen(false)} />
          )}
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
