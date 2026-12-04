# SmartShop — Retail & Inventory PWA

SmartShop is a modern, mobile-first Progressive Web App (PWA) designed for retail shop owners, kiosks, mini-marts, pharmacies, and small businesses. It runs 100% offline, tracks inventory and sales, prints thermal receipts, and provides AI business advice based on your store's actual performance.

---

## 🚀 Key Features

- **📱 Progressive Web App (Installable)**:
  - Installable directly on **Android**, **iOS**, and **PC/Mac** without needing app store downloads.
  - Complete offline support via `sw.js` Service Worker and `localStorage` database.
  
- **🛒 Point of Sale (POS) & Fast Checkout**:
  - Tap-to-add items to cart with visual stock indicators (green = healthy, amber = low stock).
  - Multi-item checkout with cash, mobile money (MTN / Airtel / M-Pesa), and credit options.
  - Change calculator and instant stock deduction.

- **🧾 Thermal Receipt & WhatsApp Sharing**:
  - Realistic 80mm/58mm thermal receipt format.
  - Native **"Print Receipt"** (`window.print()`) styled specifically for thermal and standard printers.
  - **"Share via WhatsApp"** button that generates a formatted itemized receipt to send directly to customers.

- **📊 Financial Analytics & 7-Day Chart**:
  - Visual daily revenue bar chart for the last 7 days.
  - Real Net Profit calculation: `Sales Revenue − COGS (Cost of Goods) − Operating Expenses`.
  - Stock valuation at cost price.

- **💡 AI Business Advisor**:
  - Identifies your top-performing products to avoid running out of stock.
  - Urgent restock warnings for items below threshold.
  - Low-margin warnings (flags items earning <15% gross margin).
  - Expense-to-gross-profit health check (burn rate warning).

- **📦 Inventory & Expense Management**:
  - Fast catalog management with categories, costs, and selling prices.
  - Quick "+Restock" modal for easy replenishment.
  - Categorized store expense tracker (rent, utility tokens, wages, logistics).

- **💾 Data Backup & Restore**:
  - 1-click JSON database export and import to safeguard shop records.
  - "Load Sample Store" button to instantly test with realistic retail data.

---

## 🏃 Running the App

### Option 1: Instant Local Server (Recommended for PWA)
Run any standard local HTTP server in this directory:

```bash
# Using Python
python3 -m http.server 3000

# OR using Node.js
npx serve .
```
Then open `http://localhost:3000` in your browser.

### Option 2: Direct Browser Opening
You can also directly double-click `index.html` to open it in Chrome, Edge, Safari, or Firefox.

---

## 📲 How to Install as an App

### On Android (Chrome)
1. Open the app URL in Chrome.
2. Tap the banner or the three dots `⋮` at the top right.
3. Select **"Install app"** or **"Add to Home screen"**.
4. The SmartShop icon will appear in your app drawer and home screen.

### On iPhone / iPad (Safari)
1. Open the app URL in Safari.
2. Tap the **Share** button (box with an arrow pointing up).
3. Scroll down and tap **"Add to Home Screen"**.

### On Desktop (Chrome / Edge)
1. Open the app in Chrome or Edge.
2. Click the **Install** icon on the right side of the URL address bar.
3. It launches in a dedicated native window like a desktop app.

---

## 📁 File Structure

- `index.html` — App entry point with PWA meta tags and font configurations.
- `app.css` — Modern design system with responsive layouts, dark/light theme, and thermal print styles.
- `app.js` — Client-side reactive application state, POS engine, and analytics.
- `sw.js` — Service worker for offline caching and performance.
- `manifest.webmanifest` — PWA configuration for installation.
- `icons/` — App icons (`icon.svg`, `icon-192.png`, `icon-512.png`).
- `legacy/` — Preserved backup of your original source files.

