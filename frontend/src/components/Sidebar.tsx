'use client';

import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';

interface SidebarProps {
  userName?: string;
  open?: boolean;
  onToggle?: () => void;
}

export default function Sidebar({ userName, open = true, onToggle }: SidebarProps = {}) {
  const { user, logout } = useAuth();

  const displayName = userName || user?.name || 'User';

  return (
    <aside
      className={`fixed left-0 top-0 h-full w-64 bg-gray-800 text-white transform transition-transform duration-300 z-50 border-r border-gray-700 ${open ? 'translate-x-0' : '-translate-x-full sm:translate-x-0'}`}
    >
      <div className="flex items-center justify-between py-6 px-4">
        <button
          onClick={onToggle}
          className="md:hidden p-2 text-gray-300 hover:text-white"
          aria-label="Close menu"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <span className="text-xl font-bold tracking-tight">WebPulse</span>
        </div>
      </div>

      <nav className="px-4 py-6">
        {user ? (
          <>
            <Link
              href="/dashboard"
              className="flex items-center gap-3 px-4 py-3 rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
              <span className="font-medium">Dashboard</span>
            </Link>

            <Link
              href="/notifications"
              className="flex items-center gap-3 px-4 py-3 rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.343C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              <span className="font-medium">Notifications</span>
            </Link>

            <Link
              href="/scheduling"
              className="flex items-center gap-3 px-4 py-3 rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m4 18V4m4 18V4M4 8h16m-4 4v12a1 1 0 01-1 1H5a1 1 0 01-1-1V8z" />
              </svg>
              <span className="font-medium">Scheduling</span>
            </Link>
          </>
        ) : (
          <>
            <Link
              href="/auth/register"
              className="flex items-center gap-3 px-4 py-3 rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <span className="font-medium">Register</span>
            </Link>

            <Link
              href="/auth/login"
              className="flex items-center gap-3 px-4 py-3 rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 3H1v4h10V3zM11 17H1v4h10v-4zM11 7H1v4h10V7zM11 12H1v4h10v-4z" />
              </svg>
              <span className="font-medium">Login</span>
            </Link>
          </>
        )}

        {user && (
          <div className="mt-8 pt-6 border-t border-gray-700 px-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-sm font-medium">
                {user.name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div>
                <p className="text-sm font-medium text-white">{user.name}</p>
                <p className="text-xs text-gray-400">{user.email}</p>
              </div>
            </div>
            <button
              onClick={logout}
              className="w-full py-3 px-4 rounded-lg text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors font-medium text-sm"
            >
              Logout
            </button>
          </div>
        )}
      </nav>
    </aside>
  );
}
