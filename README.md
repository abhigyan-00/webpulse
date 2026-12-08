# 🚀 WebPulse - Full-Stack Website Monitoring Platform

> **WebPulse** is a full-stack website monitoring and scraping platform that allows users to monitor websites, track content changes, schedule recurring scrapes, and receive real-time notifications.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-WebPulse-blue?style=for-the-badge)](https://your-frontend-url.vercel.app)
[![GitHub](https://img.shields.io/badge/GitHub-Repository-black?style=for-the-badge)](https://github.com/your-username/webpulse)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-Express-green?style=for-the-badge&logo=node.js)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/Database-SQLite-blue?style=for-the-badge&logo=sqlite)](https://www.sqlite.org/)

---

## 📋 Table of Contents

- [Overview](#overview)
- [Features](#features)
- 🛠 **Tech Stack**
- [📸 Screenshots](#screenshots)
- [🚀 Live Demo](#live-demo)
- [🛠️ Installation & Setup](#installation--setup)
- [📡 API Endpoints](#api-endpoints)
- [🔮 Future Improvements](#future-improvements)
- [📞 Contact](#contact)

---

## 🎯 Overview

WebPulse is a complete full-stack web monitoring platform built with **Next.js 16** (Frontend) and **Node.js + Express** (Backend). It allows users to:

- Register and authenticate users securely
- Add websites to monitor
- Manually trigger scrapes on any website
- View page snapshots and extracted content
- Set up recurring schedules (1h, 6h, 12h, 24h)
- Receive in-app notifications when content changes
- View dashboard with real-time statistics

## ✨ Features

### 🔐 Authentication
- User registration with email/password
- Secure login with JWT access & refresh tokens
- Password hashing with bcrypt (12 salt rounds)
- Protected routes with cookie-based authentication
- Auto-token refresh mechanism

### 🌐 Website Management
- Add, edit, and delete monitored websites
- SSRF protection (blocks localhost, private IPs, forbidden ports)
- Automatic title & canonical URL extraction on website add
- Website status tracking

### 🕷️ Web Scraping Engine
- Manual scrape trigger for any website
- Page content extraction (title, content length)
- Page snapshots with fingerprints for change detection
- Scrape job tracking with job IDs

### 📅 Scheduling System
- Recurring monitoring schedules (1h, 6h, 12h, 24h)
- Timezone support (UTC, New York, London, Tokyo, Kolkata)
- Enable/disable schedules anytime
- Next run time tracking

### 🔔 Notifications System
- Automatic notifications on scrape completion
- Content change detection alerts
- Read/unread notification status
- Mark individual or all notifications as read

### 📊 Dashboard
- Real-time statistics (Total websites, scrapes, active monitors)
- Website list with status indicators
- Quick actions for common tasks
- Responsive sidebar navigation

---

## 🛠 Tech Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | Next.js 16, React 19, Tailwind CSS |
| **Backend** | Node.js, Express.js |
| **Database** | SQLite (file-based) |
| **Authentication** | JWT (Access + Refresh Tokens), bcrypt |
| **SSRF Protection** | Custom middleware |
| **Rate Limiting** | express-rate-limit |
| **Scheduling** | node-cron |
| **HTTP Client** | Node.js fetch API |

---

## 📸 Screenshots

> 📷 Add screenshots here for each feature

| Feature | Screenshot |
|---------|------------|
| **Login Page** | ![Login](https://via.placeholder.com/600x400?text=Login+Page) |
| **Register Page** | ![Register](https://via.placeholder.com/600x400?text=Register+Page) |
| **Dashboard** | ![Dashboard](https://viaPlaceholder.com/600x400?text=Dashboard) |
| **Website List** | ![Websites](https://via.placeholder.com/600x400?text=Websites+List) |
| **Website Detail** | ![Details](https://via.placeholder.com/600x400?text=Website+Details) |
| **Scheduling** | ![Schedule](https://via.placeholder.com/600x400?text=Scheduling) |
| **Notifications** | ![Notifications](https://via.placeholder.com/600x400?text=Notifications) |

> 💡 *Add your own screenshots by replacing the placeholder URLs above with actual screenshots from your deployed application.*

---

## 🚀 Live Demo

> **Note:** This project requires both frontend and backend to be running for full functionality.

| Service | URL | Status |
|---------|-----|--------|
| **Frontend** | `https://your-frontend.vercel.app` | 🟡 Add your Vercel URL |
| **Backend API** | `https://your-backend.railway.app` | 🟡 Add your Railway URL |
| **GitHub Repo** | `https://github.com/your-username/webpulse` | ✅ Available |

> **Note:** If the live demo is not available, you can run it locally using the instructions below.

---

## 🛠️ Installation & Setup

### Prerequisites
- Node.js 18+ installed
- npm or yarn installed

### 1. Clone the Repository
```bash
git clone https://github.com/your-username/webpulse.git
cd webpulse
```

### 2. Backend Setup
```bash
cd backend
npm install
cp .env.example .env
# Edit .env with your configuration
npm start
# Server runs on http://localhost:4000
```

### 3. Frontend Setup
```bash
cd frontend
npm install
cp .env.example .env.local
# Edit .env.local with your backend URL
NEXT_PUBLIC_API_URL=http://localhost:4000
npm run dev
# Frontend runs on http://localhost:3000
```

### 4. Access the Application
- Open `http://localhost:3000` in your browser
- Register a new account
- Log in and start monitoring websites!

---

## 📡 API Endpoints

### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login user |
| POST | `/api/auth/logout` | Logout user |
| GET | `/api/auth/me` | Get current user |
| POST | `/api/auth/refresh` | Refresh access token |

### Websites
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/websites` | Get all websites |
| POST | `/api/websites` | Add new website |
| GET | `/api/websites/:id` | Get website details |
| PUT | `/api/websites/:id` | Update website |
| DELETE | `/api/websites/:id` | Delete website |

### Scraping
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/scrape/manual` | Manual scrape trigger |

### Schedules
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/schedules` | Get all schedules |
| POST | `/api/schedules` | Create new schedule |
| PUT | `/api/schedules/:id` | Update schedule |
| DELETE | `/api/schedules/:id` | Delete schedule |

### Notifications
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/notifications` | Get all notifications |
| PUT | `/api/notifications/:id/read` | Mark as read |

---

## 🔮 Future Improvements

- [ ] PostgreSQL database instead of SQLite
- [ ] Email notifications
- [ ] SMS notifications
- [ ] Content change detection with diff view
- [ ] Multiple scrape selectors (CSS selectors)
- [ ] User profile management
- [ ] Dark mode theme
- [ ] Mobile app (React Native)
- [ ] Docker containerization
- [ ] CI/CD pipeline with GitHub Actions

---

## 📞 Contact

**Your Name**  
📧 Email: your-email@example.com  
💼 LinkedIn: [linkedin.com/in/your-username](https://linkedin.com/in/your-username)  
🐙 GitHub: [github.com/your-username](https://github.com/your-username)  
🌐 Portfolio: [your-portfolio.com](https://your-portfolio.com)

---

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

## 🙏 Acknowledgments

- Next.js team for the amazing framework
- Express.js for the robust backend framework
- SQLite for lightweight database
- All open-source contributors

---

**Made with ❤️ for monitoring the web**

---

## 📝 Deployment Notes

To deploy this project:

### Frontend (Vercel - Free Forever)
1. Push code to GitHub
2. Connect GitHub to Vercel
3. Set root directory to `frontend`
4. Add env var: `NEXT_PUBLIC_API_URL=https://your-backend-url`
5. Deploy

### Backend (Railway/Render - Free Tier)
1. Push code to GitHub
2. Connect GitHub to Railway/Render
3. Set root directory to `backend`
4. Add environment variables from `.env`
5. Add PostgreSQL database (optional, for production)
6. Deploy

---

**Last Updated:** December 2026  
**Version:** 1.0.0
