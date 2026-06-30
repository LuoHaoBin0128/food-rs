# AI Food Concierge · AI 美食管家

<p align="center">
  <img src="https://img.shields.io/badge/status-live-success?style=for-the-badge" alt="Status" />
  <img src="https://img.shields.io/badge/express-4.x-blue?style=for-the-badge&logo=express" alt="Express" />
  <img src="https://img.shields.io/badge/AI_powered-DeepSeek-4B6BFB?style=for-the-badge" alt="AI" />
  <img src="https://img.shields.io/badge/node-18+-green?style=for-the-badge&logo=node.js" alt="Node.js" />
  <img src="https://img.shields.io/badge/license-MIT-brightgreen?style=for-the-badge" alt="License" />
</p>

<p align="center">
  <b>智能美食推荐 · 多平台比价 · AI 口味分析 · 美食社区</b>
</p>

<p align="center">
  <a href="https://foodrs.top"><b>Live Demo</b></a> ·
  <a href="#-features">Features</a> ·
  <a href="#-tech-stack">Tech Stack</a> ·
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-architecture">Architecture</a>
</p>

---

## What is this?

A high-intelligence personalized food recommendation engine powered by AI. It aggregates food data from multiple platforms (Douyin, Meituan, Dianping), uses DeepSeek AI for taste analysis and conversational recommendations, and provides a complete social experience around food discovery.

**Running 24/7 on an 896MB Alibaba Cloud ECS in Singapore**, serving thousands of monthly active users.

## Features

### AI Food Chat
- **Natural language food discovery** — chat with AI to find your perfect meal
- **Multi-round dialogue** with contextual awareness
- **Personalized recommendations** based on taste profile and dietary preferences
- **Powered by DeepSeek API** for nuanced Chinese-language food understanding

### Multi-Platform Search
- **Aggregates food data** from Douyin, Meituan, Dianping, and more
- **Price comparison** across platforms — find the best deal
- **Real-time shop data** with ratings, reviews, and distance
- **Douyin shop integration** — discover trending food from short videos

### Location-Aware
- **GPS-based nearby restaurant discovery**
- **Smart distance calculation** with walking/driving time estimates
- **City-level food rankings** — best dishes in your area
- **Map integration** for visual browsing

### Smart Recommendation Engine
- **Personalized taste profiling** — learns from your likes, views, and orders
- **Behavior analysis** — 6-dimension user preference modeling
- **Achievement system** — gamified food exploration
- **Spice tag system** — spice levels, dietary tags, flavor profiles

### Food Community
- **User profiles** with taste badges and achievements
- **Social features** — share, like, comment on food discoveries
- **Verified foodie system**
- **Personalized homepage** with food history and favorites

### Analytics Dashboard
- **Real-time visitor tracking** with device/browser/city data
- **User behavior analytics** — popular dishes, peak hours, conversion rates
- **Business intelligence** for restaurant partners

## Tech Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| **Backend** | Express.js 4.x | Lightweight, production-proven |
| **AI Engine** | DeepSeek V3 | Best Chinese-language food understanding |
| **Process Manager** | PM2 | Zero-downtime, auto-restart |
| **Frontend** | Vanilla JS + CSS | 60MB memory, no build step |
| **Data Sources** | Douyin, Meituan, Dianping | Multi-platform food aggregation |
| **Location** | Browser Geolocation API + IP lookup | Fast nearby discovery |
| **Deployment** | Alibaba Cloud ECS | Singapore, 896MB RAM, 3 services co-hosted |

## Project Structure

```
food-rs/
├── server.js              # Express backend (port 3000)
├── backend/
│   ├── routes/
│   │   ├── api.js         # Food search & recommendation API
│   │   ├── chat.js        # AI conversational interface
│   │   ├── profile.js     # User profile management
│   │   ├── social.js      # Community & social features
│   │   └── analytics.js   # Visitor & behavior tracking
│   ├── services/
│   │   ├── ai.js          # DeepSeek AI integration
│   │   ├── recommender.js # Recommendation engine
│   │   ├── behaviorAnalyzer.js  # User preference modeling
│   │   ├── platforms.js   # Multi-platform data aggregation
│   │   ├── shopEnhancer.js # Shop data enrichment
│   │   ├── achievement.js # Gamification system
│   │   └── spiceTagStore.js # Flavor & dietary tagging
│   └── data/
│       └── foodDB.js      # Food database (1000+ items)
├── frontend/
│   ├── index.html         # SPA shell
│   ├── app.js             # Main frontend logic
│   ├── i18n.js            # Internationalization (zh/en)
│   └── css/style.css      # Complete UI theme
├── package.json
└── render.yaml            # Render.com deployment config
```

## Quick Start

```bash
git clone https://github.com/LuoHaoBin0128/food-rs.git
cd food-rs
npm install
cp .env.example .env  # Add your API keys
node server.js
# Server runs on http://localhost:3000
```

### Environment Variables

Create a `.env` file with:

```env
PORT=3000
DEEPSEEK_API_KEY=your_deepseek_api_key
SESSION_SECRET=your_session_secret
```

### Production Deployment

```bash
npm install -g pm2
pm2 start server.js --name food-rs
pm2 save
pm2 startup
```

## Architecture

```
                    Internet
                        │
            :80 (HTTP)  │  :443 (HTTPS)
                        │
        ┌───────────────┴───────────────┐
        │          server.js            │
        │    (Host-based routing)       │
        └──┬────────────────┬──────────┘
           │                │
    foodrs.top         ai.foodrs.top
           │                │
           ▼                ▼
     ┌──────────┐    ┌──────────────┐
     │  :3000   │    │    :3456     │
     │ Food RS  │    │ AI Learning  │
     │ (this)   │    │  Assistant   │
     └──────────┘    └──────────────┘
```

> **Efficiency**: This project and [AI Learning Assistant](https://github.com/LuoHaoBin0128/ai-learning-agent) run on the **same 896MB server**, sharing a Node.js reverse proxy for host-based routing.

## Star History

<a href="https://star-history.com/#LuoHaoBin0128/food-rs&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=LuoHaoBin0128/food-rs&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=LuoHaoBin0128/food-rs&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=LuoHaoBin0128/food-rs&type=Date" />
  </picture>
</a>

## License

MIT © [LuoHaoBin0128](https://github.com/LuoHaoBin0128)

---

<p align="center">
  <sub>Built with love for food lovers · 味来时光 · AI 智能美食管家</sub>
</p>
