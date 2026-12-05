/**
 * SmartShop - Retail Management & Inventory PWA
 * Clean, lightweight, fully offline-capable client-side architecture.
 */

// --- Global State & Persistence ---
const STORAGE_KEY = 'smartshop_db';

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Failed to parse local storage state:', err);
  }
  return {
    users: [],
    shops: {},
    activeUserId: null,
    theme: 'light',
    currency: 'UGX'
  };
}

let AppState = loadState();

function persistState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(AppState));
  } catch (err) {
    console.error('Storage quota exceeded or unavailable:', err);
  }
}

// Helper utilities
const generateId = () => Math.random().toString(36).substring(2, 9) + Date.now().toString(36).substring(4);

const escapeHtml = (str) => {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
};

const formatCurrency = (amount) => {
  const sym = AppState.currency || 'UGX';
  const val = Math.round(Number(amount) || 0).toLocaleString();
  return `${sym} ${val}`;
};

const formatTimestamp = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

// Current Session Helpers
function getCurrentUser() {
  if (!AppState.activeUserId) return null;
  return AppState.users.find(u => u.id === AppState.activeUserId) || null;
}

function getCurrentShop() {
  if (!AppState.activeUserId) return null;
  return AppState.shops[AppState.activeUserId] || null;
}

// Application Navigation & Modal State
let currentTab = ['dash', 'prod', 'sales', 'exp', 'adv', 'set'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'dash';
let authMode = 'login'; // 'login' | 'register'
let feedbackMessage = { type: '', text: '' };
let activeCart = [];
let searchQuery = '';
let activeCategoryFilter = 'all';
let currentReceiptModal = null; // Holds sale object for receipt modal
let activeRestockProductId = null;

function openReceiptById(saleId) {
  const shop = getCurrentShop();
  if (!shop) return;
  const sale = shop.sales.find(s => s.id === saleId);
  if (sale) {
    currentReceiptModal = sale;
    renderApp();
  }
}

function updateProductSearch(val) {
  searchQuery = val;
  const el = document.getElementById('inv-results');
  if (el) el.innerHTML = renderProductResultsMarkup();
}

function updatePosSearch(val) {
  searchQuery = val;
  const el = document.getElementById('pos-product-grid');
  if (el) el.innerHTML = renderPosProductGridMarkup();
}

// --- Notification Banner ---
function notify(text, type = 'success') {
  feedbackMessage = { type, text };
  renderApp();
  setTimeout(() => {
    if (feedbackMessage.text === text) {
      feedbackMessage = { type: '', text: '' };
      renderApp();
    }
  }, 4000);
}

// --- Theme Handling ---
function toggleAppTheme() {
  const nextTheme = AppState.theme === 'dark' ? 'light' : 'dark';
  AppState.theme = nextTheme;
  persistState();
  document.documentElement.setAttribute('data-theme', nextTheme);
  renderApp();
}

// --- Authentication Actions ---
function handleAuth(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const email = (form.get('email') || '').trim().toLowerCase();
  const password = form.get('password') || '';

  if (password.length < 5) {
    notify('Password should have at least 5 characters.', 'error');
    return;
  }

  if (authMode === 'register') {
    const name = (form.get('name') || '').trim();
    if (!name) {
      notify('Please provide your name.', 'error');
      return;
    }
    const exists = AppState.users.some(u => u.email === email);
    if (exists) {
      notify('An account with this email already exists.', 'error');
      return;
    }
    const newUser = { id: generateId(), name, email, passwordHash: btoa(password) };
    AppState.users.push(newUser);
    AppState.activeUserId = newUser.id;
    notify('Welcome! Let us set up your store.', 'success');
  } else {
    const user = AppState.users.find(u => u.email === email && u.passwordHash === btoa(password));
    if (!user) {
      notify('Invalid email or password.', 'error');
      return;
    }
    AppState.activeUserId = user.id;
    notify(`Welcome back, ${user.name}!`, 'success');
  }

  persistState();
  renderApp();
}

function handleLogout() {
  AppState.activeUserId = null;
  activeCart = [];
  currentTab = 'dash';
  persistState();
  renderApp();
}

// --- Shop Profile Setup & Updates ---
function handleCreateShop(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const name = (form.get('name') || '').trim();
  const type = form.get('type') || 'Retail Store';
  const currency = form.get('currency') || 'UGX';

  if (!name) {
    notify('Please enter your shop name.', 'error');
    return;
  }

  AppState.shops[AppState.activeUserId] = {
    name,
    type,
    phone: '',
    address: '',
    products: [],
    sales: [],
    expenses: []
  };
  AppState.currency = currency;

  persistState();
  notify('Shop setup successfully completed!', 'success');
  renderApp();
}

function handleUpdateShop(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const shop = getCurrentShop();
  if (!shop) return;

  shop.name = (form.get('name') || '').trim();
  shop.type = form.get('type');
  shop.phone = (form.get('phone') || '').trim();
  shop.address = (form.get('address') || '').trim();
  AppState.currency = form.get('currency') || 'UGX';

  persistState();
  notify('Store settings updated.', 'success');
  renderApp();
}

// --- Product & Inventory Management ---
function handleAddProduct(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const shop = getCurrentShop();
  if (!shop) return;

  const name = (form.get('name') || '').trim();
  const category = (form.get('category') || 'General').trim();
  const sellingPrice = Number(form.get('price')) || 0;
  const costPrice = Number(form.get('cost')) || 0;
  const stock = Number(form.get('stock')) || 0;
  const minStock = Number(form.get('minStock')) || 5;

  if (!name) {
    notify('Enter a product name.', 'error');
    return;
  }
  if (sellingPrice < 0 || costPrice < 0 || stock < 0) {
    notify('Prices and quantities cannot be negative.', 'error');
    return;
  }

  const existing = shop.products.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (existing) {
    notify(`A product named "${name}" already exists.`, 'error');
    return;
  }

  shop.products.push({
    id: generateId(),
    name,
    category,
    price: sellingPrice,
    cost: costPrice,
    stock,
    minStock,
    createdAt: Date.now()
  });

  persistState();
  notify(`Added ${name} (${stock} units in stock).`, 'success');
  renderApp();
}

function openRestockModal(productId) {
  activeRestockProductId = productId;
  renderApp();
}

function handleConfirmRestock(event) {
  event.preventDefault();
  const shop = getCurrentShop();
  if (!shop || !activeRestockProductId) return;

  const product = shop.products.find(p => p.id === activeRestockProductId);
  if (!product) return;

  const qty = Number(new FormData(event.target).get('qty')) || 0;
  if (qty <= 0) {
    notify('Please enter a valid restock quantity.', 'error');
    return;
  }

  product.stock += qty;
  activeRestockProductId = null;
  persistState();
  notify(`Restocked ${product.name}: new quantity is ${product.stock}.`, 'success');
  renderApp();
}

function handleDeleteProduct(productId) {
  const shop = getCurrentShop();
  if (!shop) return;
  const product = shop.products.find(p => p.id === productId);
  if (!product) return;

  if (confirm(`Remove "${product.name}" from your catalog?`)) {
    shop.products = shop.products.filter(p => p.id !== productId);
    activeCart = activeCart.filter(item => item.productId !== productId);
    persistState();
    notify(`Removed ${product.name}.`, 'success');
    renderApp();
  }
}

// --- Point of Sale & Checkout ---
function addToCart(productId) {
  const shop = getCurrentShop();
  if (!shop) return;
  const product = shop.products.find(p => p.id === productId);
  if (!product) return;

  const cartEntry = activeCart.find(c => c.productId === productId);
  const currentInCart = cartEntry ? cartEntry.qty : 0;

  if (currentInCart + 1 > product.stock) {
    notify(`Only ${product.stock} units of ${product.name} available.`, 'error');
    return;
  }

  if (cartEntry) {
    cartEntry.qty += 1;
  } else {
    activeCart.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      cost: product.cost,
      qty: 1
    });
  }

  renderApp();
}

function updateCartQuantity(productId, delta) {
  const shop = getCurrentShop();
  if (!shop) return;
  const product = shop.products.find(p => p.id === productId);
  const cartEntry = activeCart.find(c => c.productId === productId);
  if (!cartEntry) return;

  const newQty = cartEntry.qty + delta;
  if (newQty <= 0) {
    activeCart = activeCart.filter(c => c.productId !== productId);
  } else if (newQty > (product ? product.stock : 0)) {
    notify(`Cannot exceed available inventory (${product.stock}).`, 'error');
  } else {
    cartEntry.qty = newQty;
  }

  renderApp();
}

function handleCompleteSale(event) {
  event.preventDefault();
  const shop = getCurrentShop();
  if (!shop || activeCart.length === 0) return;

  // Validate stock availability
  for (const item of activeCart) {
    const product = shop.products.find(p => p.id === item.productId);
    if (!product || item.qty > product.stock) {
      notify(`Inventory changed for ${item.name}. Please review cart.`, 'error');
      return;
    }
  }

  const form = new FormData(event.target);
  const paymentMethod = form.get('paymentMethod') || 'Cash';
  const customerName = (form.get('customerName') || '').trim();
  const amountTendered = Number(form.get('amountTendered')) || 0;

  // Calculate totals
  const totalAmount = activeCart.reduce((sum, item) => sum + item.qty * item.price, 0);
  const totalCost = activeCart.reduce((sum, item) => sum + item.qty * item.cost, 0);

  // Deduct stock
  activeCart.forEach(item => {
    const p = shop.products.find(prod => prod.id === item.productId);
    if (p) p.stock -= item.qty;
  });

  const saleRecord = {
    id: 'RCP-' + Math.floor(100000 + Math.random() * 900000),
    timestamp: Date.now(),
    items: [...activeCart],
    total: totalAmount,
    totalCost,
    grossProfit: totalAmount - totalCost,
    paymentMethod,
    customerName,
    amountTendered: amountTendered > 0 ? amountTendered : totalAmount,
    change: amountTendered > totalAmount ? amountTendered - totalAmount : 0
  };

  shop.sales.unshift(saleRecord);
  activeCart = [];
  currentReceiptModal = saleRecord;

  persistState();
  notify(`Sale completed: ${formatCurrency(totalAmount)}`, 'success');
  renderApp();
}

// --- Expenses ---
function handleAddExpense(event) {
  event.preventDefault();
  const shop = getCurrentShop();
  if (!shop) return;
  const form = new FormData(event.target);

  const description = (form.get('description') || '').trim();
  const amount = Number(form.get('amount')) || 0;
  const category = form.get('category') || 'General';

  if (!description) {
    notify('Please describe what the expense was for.', 'error');
    return;
  }
  if (amount <= 0) {
    notify('Expense amount must be greater than zero.', 'error');
    return;
  }

  shop.expenses.unshift({
    id: generateId(),
    timestamp: Date.now(),
    description,
    category,
    amount
  });

  persistState();
  notify('Expense recorded successfully.', 'success');
  renderApp();
}

function handleDeleteExpense(expenseId) {
  const shop = getCurrentShop();
  if (!shop) return;
  if (confirm('Delete this expense entry?')) {
    shop.expenses = shop.expenses.filter(x => x.id !== expenseId);
    persistState();
    notify('Expense deleted.', 'success');
    renderApp();
  }
}

// --- Business Analytics & Advisor ---
function calculateMetrics() {
  const shop = getCurrentShop();
  if (!shop) return { revenue: 0, cogs: 0, grossProfit: 0, expenses: 0, netProfit: 0, stockValue: 0, lowStockItems: [] };

  const revenue = shop.sales.reduce((sum, s) => sum + s.total, 0);
  const cogs = shop.sales.reduce((sum, s) => sum + (s.totalCost || 0), 0);
  const grossProfit = revenue - cogs;
  const expenses = shop.expenses.reduce((sum, x) => sum + x.amount, 0);
  const netProfit = grossProfit - expenses;
  const stockValue = shop.products.reduce((sum, p) => sum + p.stock * p.cost, 0);
  const lowStockItems = shop.products.filter(p => p.stock <= (p.minStock || 5));

  return { revenue, cogs, grossProfit, expenses, netProfit, stockValue, lowStockItems };
}

function generateAdvisorInsights() {
  const shop = getCurrentShop();
  if (!shop) return [];
  const metrics = calculateMetrics();
  const insights = [];

  if (shop.sales.length < 2) {
    return [{
      title: 'Begin Recording Sales',
      type: 'neutral',
      desc: 'Once you log at least 2 or 3 sales, the advisor will calculate trends, margins, and stock replenishment recommendations.'
    }];
  }

  // 1. Best Seller Analysis
  const salesByProduct = {};
  shop.sales.forEach(s => {
    s.items.forEach(i => {
      salesByProduct[i.name] = (salesByProduct[i.name] || 0) + i.qty;
    });
  });
  const sortedSellers = Object.entries(salesByProduct).sort((a, b) => b[1] - a[1]);
  if (sortedSellers.length > 0) {
    const top = sortedSellers[0];
    insights.push({
      title: `Top Performer: ${top[0]}`,
      type: 'success',
      desc: `You have sold ${top[1]} units. Ensure this item is never out of stock to preserve daily revenue.`
    });
  }

  // 2. Urgent Restock Alert
  if (metrics.lowStockItems.length > 0) {
    const names = metrics.lowStockItems.map(p => `${p.name} (${p.stock} left)`).join(', ');
    insights.push({
      title: 'Inventory Restock Alert',
      type: 'warning',
      desc: `The following products are running low: ${names}. Consider reordering soon.`
    });
  }

  // 3. Profit Margin Health
  const thinMarginProducts = shop.products.filter(p => p.price > 0 && ((p.price - p.cost) / p.price) < 0.15);
  if (thinMarginProducts.length > 0) {
    insights.push({
      title: 'Low Margin Caution',
      type: 'warning',
      desc: `${thinMarginProducts[0].name} has a margin under 15%. After factoring overhead expenses, you may break even or incur losses on it.`
    });
  }

  // 4. Over-Expense Warning
  if (metrics.expenses > metrics.grossProfit) {
    insights.push({
      title: 'Operating Expenses Exceed Gross Profit',
      type: 'danger',
      desc: `Your store expenses (${formatCurrency(metrics.expenses)}) are higher than gross profits (${formatCurrency(metrics.grossProfit)}). Review non-essential spending.`
    });
  }

  return insights;
}

// --- Demo Dataset Generator ---
function loadDemoDataset() {
  const shop = getCurrentShop();
  if (!shop) return;

  shop.products = [
    { id: generateId(), name: 'Refined Cooking Oil (1L)', category: 'Groceries', price: 12000, cost: 9500, stock: 18, minStock: 5 },
    { id: generateId(), name: 'Basmati Rice (1kg)', category: 'Groceries', price: 7000, cost: 5200, stock: 24, minStock: 6 },
    { id: generateId(), name: 'Laundry Bar Soap', category: 'Household', price: 4500, cost: 3400, stock: 4, minStock: 5 },
    { id: generateId(), name: 'Granulated Sugar (1kg)', category: 'Groceries', price: 5500, cost: 4400, stock: 15, minStock: 5 },
    { id: generateId(), name: 'Fresh Milk (500ml)', category: 'Dairy', price: 2500, cost: 1900, stock: 3, minStock: 5 }
  ];

  const now = Date.now();
  shop.sales = [
    {
      id: 'RCP-582109',
      timestamp: now - 3600000 * 3,
      items: [
        { productId: shop.products[0].id, name: shop.products[0].name, price: 12000, cost: 9500, qty: 2 },
        { productId: shop.products[3].id, name: shop.products[3].name, price: 5500, cost: 4400, qty: 1 }
      ],
      total: 29500,
      totalCost: 23400,
      grossProfit: 6100,
      paymentMethod: 'Cash',
      amountTendered: 30000,
      change: 500
    },
    {
      id: 'RCP-582110',
      timestamp: now - 3600000 * 20,
      items: [
        { productId: shop.products[1].id, name: shop.products[1].name, price: 7000, cost: 5200, qty: 3 }
      ],
      total: 21000,
      totalCost: 15600,
      grossProfit: 5400,
      paymentMethod: 'Mobile Money',
      amountTendered: 21000,
      change: 0
    }
  ];

  shop.expenses = [
    { id: generateId(), timestamp: now - 3600000 * 24, description: 'Store Electricity Token', category: 'Utilities', amount: 15000 },
    { id: generateId(), timestamp: now - 3600000 * 48, description: 'Boda Delivery & Transport', category: 'Logistics', amount: 8000 }
  ];

  persistState();
  notify('Sample store catalog & transactions loaded.', 'success');
  renderApp();
}

// --- Data Backup & Restore ---
function exportShopData() {
  const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(AppState, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute('href', dataStr);
  downloadAnchor.setAttribute('download', `smartshop-backup-${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

function handleImportShopData(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (parsed && typeof parsed === 'object') {
        AppState = parsed;
        persistState();
        notify('Store database restored successfully!', 'success');
        renderApp();
      }
    } catch (err) {
      notify('Invalid backup JSON file.', 'error');
    }
  };
  reader.readAsText(file);
}

// --- WhatsApp Receipt Generator ---
function shareReceiptToWhatsApp(sale) {
  const shop = getCurrentShop();
  if (!sale || !shop) return;

  let text = `*${shop.name}*\n`;
  if (shop.phone) text += `Phone: ${shop.phone}\n`;
  text += `Receipt: #${sale.id}\n`;
  text += `Date: ${formatTimestamp(sale.timestamp)}\n`;
  text += `--------------------------\n`;
  sale.items.forEach(i => {
    text += `${i.name}\n${i.qty} x ${formatCurrency(i.price)} = ${formatCurrency(i.qty * i.price)}\n`;
  });
  text += `--------------------------\n`;
  text += `*TOTAL: ${formatCurrency(sale.total)}*\n`;
  text += `Payment: ${sale.paymentMethod}\n`;
  text += `\nThank you for shopping with us!`;

  const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
}

// --- UI Rendering Engine ---

function renderAuthView() {
  const isReg = authMode === 'register';
  return `
    <div class="auth-wrapper">
      <div class="auth-card">
        <div style="text-align: center; margin-bottom: 24px;">
          <div class="sidebar-logo" style="margin: 0 auto 12px; width: 48px; height: 48px; font-size: 24px;">S</div>
          <h1 style="font-size: 22px; font-weight: 800; margin: 0 0 6px;">SmartShop</h1>
          <p style="font-size: 13.5px; color: var(--text-muted); margin: 0;">Retail Sales, Stock & Profit Manager</p>
        </div>

        <form onsubmit="handleAuth(event)">
          ${isReg ? `
            <div class="form-group">
              <label class="form-label">Full Name</label>
              <input name="name" class="form-input" placeholder="e.g. Jerome Mukasa" required autocomplete="name">
            </div>
          ` : ''}

          <div class="form-group">
            <label class="form-label">Email Address</label>
            <input name="email" type="email" class="form-input" placeholder="shopkeeper@example.com" required autocomplete="email">
          </div>

          <div class="form-group">
            <label class="form-label">Password</label>
            <input name="password" type="password" class="form-input" placeholder="••••••••" required minlength="5">
          </div>

          <button type="submit" class="btn btn-primary btn-block" style="margin-top: 14px;">
            ${isReg ? 'Create Account' : 'Sign In'}
          </button>
        </form>

        <div style="margin-top: 20px; text-align: center; font-size: 13.5px; color: var(--text-muted);">
          ${isReg ? 'Already registered?' : 'New store owner?'}
          <button type="button" class="btn" style="background:none; border:none; color: var(--pri-600); font-weight: 700; padding: 0 4px;" onclick="authMode = '${isReg ? 'login' : 'register'}'; renderApp();">
            ${isReg ? 'Sign In' : 'Register Here'}
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderSetupView() {
  return `
    <div class="auth-wrapper">
      <div class="auth-card">
        <div style="margin-bottom: 20px;">
          <h2 style="font-size: 22px; font-weight: 800; margin: 0 0 6px;">Set Up Your Store</h2>
          <p style="font-size: 13.5px; color: var(--text-muted); margin: 0;">Enter your business profile details to begin.</p>
        </div>

        <form onsubmit="handleCreateShop(event)">
          <div class="form-group">
            <label class="form-label">Shop Name</label>
            <input name="name" class="form-input" placeholder="e.g. Kampala Central Provisions" required>
          </div>

          <div class="form-group">
            <label class="form-label">Business Category</label>
            <select name="type" class="form-select">
              <option>Retail Store / Mini Mart</option>
              <option>Wholesale</option>
              <option>Kiosk / Tuck Shop</option>
              <option>Pharmacy / Drug Shop</option>
              <option>Hardware & Building</option>
              <option>Electronics & Phones</option>
              <option>Other Business</option>
            </select>
          </div>

          <div class="form-group">
            <label class="form-label">Currency Symbol</label>
            <select name="currency" class="form-select">
              <option value="UGX">UGX (Ugandan Shilling)</option>
              <option value="KES">KES (Kenyan Shilling)</option>
              <option value="TZS">TZS (Tanzanian Shilling)</option>
              <option value="USD">USD ($)</option>
              <option value="NGN">NGN (₦)</option>
              <option value="GHS">GHS (GH₵)</option>
              <option value="ZAR">ZAR (R)</option>
            </select>
          </div>

          <button type="submit" class="btn btn-primary btn-block" style="margin-top: 14px;">
            Save & Open Store
          </button>
        </form>
      </div>
    </div>
  `;
}

// View: Dashboard
function renderDashboard() {
  const shop = getCurrentShop();
  const m = calculateMetrics();

  // Last 7 days sales calculation
  const dayBars = [...Array(7)].map((_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - 6 + i);
    return {
      dayLabel: d.toLocaleDateString(undefined, { weekday: 'short' }),
      timestamp: d.getTime(),
      total: 0
    };
  });

  shop.sales.forEach(s => {
    const bucket = dayBars.find(b => s.timestamp >= b.timestamp && s.timestamp < b.timestamp + 86400000);
    if (bucket) bucket.total += s.total;
  });

  const maxDaily = Math.max(...dayBars.map(b => b.total), 1);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">${escapeHtml(shop.name)}</h1>
        <p class="page-subtitle">${escapeHtml(shop.type)} &bull; ${m.lowStockItems.length > 0 ? `<span style="color:var(--danger-text); font-weight:700;">${m.lowStockItems.length} items low in stock</span>` : 'Stock healthy'}</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-primary" onclick="currentTab='sales'; renderApp();">
          + Record Sale
        </button>
        <button class="btn btn-secondary" onclick="loadDemoDataset();">
          Load Sample Store
        </button>
      </div>
    </div>

    <!-- KPI Summary Grid -->
    <div class="grid-cols-4" style="margin-bottom: 20px;">
      <div class="stat-card">
        <span class="stat-label">Sales Revenue</span>
        <span class="stat-value num">${formatCurrency(m.revenue)}</span>
        <span class="stat-sub">${shop.sales.length} transactions recorded</span>
      </div>

      <div class="stat-card">
        <span class="stat-label">Gross Profit</span>
        <span class="stat-value num" style="color:var(--success-text);">${formatCurrency(m.grossProfit)}</span>
        <span class="stat-sub">After product buying costs</span>
      </div>

      <div class="stat-card">
        <span class="stat-label">Store Expenses</span>
        <span class="stat-value num" style="color:var(--danger-text);">${formatCurrency(m.expenses)}</span>
        <span class="stat-sub">${shop.expenses.length} expense entries</span>
      </div>

      <div class="stat-card">
        <span class="stat-label">Net Profit</span>
        <span class="stat-value num" style="color:${m.netProfit >= 0 ? 'var(--pri-600)' : 'var(--danger-text)'};">
          ${formatCurrency(m.netProfit)}
        </span>
        <span class="stat-sub">Take-home earnings</span>
      </div>
    </div>

    <!-- 7-Day Chart & Financial Statement -->
    <div class="grid-cols-2">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Weekly Revenue Trends</h3>
          <span class="badge badge-neutral">Last 7 Days</span>
        </div>
        <div class="chart-container">
          ${dayBars.map(b => {
            const pct = Math.round((b.total / maxDaily) * 100);
            const isBest = b.total > 0 && b.total === maxDaily;
            return `
              <div class="chart-bar-group">
                <span class="chart-val num">${b.total > 0 ? Math.round(b.total / 1000) + 'k' : ''}</span>
                <div class="chart-bar-outer">
                  <div class="chart-bar-inner ${isBest ? 'best' : ''}" style="height: ${Math.max(pct, 4)}%;"></div>
                </div>
                <span class="chart-label">${b.dayLabel}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="card receipt-card">
        <div class="card-header">
          <h3 class="card-title">Income Statement</h3>
          <span class="badge badge-success">Live Balance</span>
        </div>
        <div class="receipt-row">
          <span>Sales Revenue</span>
          <span class="num font-bold">${formatCurrency(m.revenue)}</span>
        </div>
        <div class="receipt-row" style="color: var(--text-muted);">
          <span>Cost of Goods Sold (COGS)</span>
          <span class="num">- ${formatCurrency(m.cogs)}</span>
        </div>
        <div class="receipt-row subtotal">
          <span>Gross Profit</span>
          <span class="num">${formatCurrency(m.grossProfit)}</span>
        </div>
        <div class="receipt-row" style="color: var(--danger-text);">
          <span>Store Expenses</span>
          <span class="num">- ${formatCurrency(m.expenses)}</span>
        </div>
        <div class="receipt-row total">
          <span>Net Store Profit</span>
          <span class="num" style="color:${m.netProfit >= 0 ? 'var(--success-text)' : 'var(--danger-text)'};">
            ${formatCurrency(m.netProfit)}
          </span>
        </div>
        <p style="font-size: 12px; color: var(--text-subtle); margin: 10px 0 0;">
          Revenue is not profit. Net profit reflects your real earnings after inventory costs and expenses.
        </p>
      </div>
    </div>
  `;
}

function renderProductResultsMarkup() {
  const shop = getCurrentShop();
  if (!shop) return '';
  const filtered = shop.products.filter(p => {
    const matchesCat = activeCategoryFilter === 'all' || p.category === activeCategoryFilter;
    const matchesQuery = !searchQuery || p.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesQuery;
  });

  if (filtered.length === 0) {
    return `
      <div class="card" style="text-align:center; padding:32px; color:var(--text-muted);">
        No products found. Add your first product above.
      </div>
    `;
  }

  return `
    <!-- Desktop Table -->
    <div class="card table-responsive desktop-table-wrap" style="padding:0;">
      <table class="table">
        <thead>
          <tr>
            <th>Product</th>
            <th>Category</th>
            <th>Cost Price</th>
            <th>Selling Price</th>
            <th>Margin</th>
            <th>Stock Status</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map(p => {
            const margin = p.price > 0 ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
            const isLow = p.stock <= (p.minStock || 5);
            return `
              <tr>
                <td style="font-weight:600;">${escapeHtml(p.name)}</td>
                <td><span class="badge badge-neutral">${escapeHtml(p.category)}</span></td>
                <td class="num">${formatCurrency(p.cost)}</td>
                <td class="num font-bold">${formatCurrency(p.price)}</td>
                <td><span class="badge ${margin >= 20 ? 'badge-success' : 'badge-warning'}">${margin}%</span></td>
                <td>
                  <span class="badge ${p.stock === 0 ? 'badge-danger' : isLow ? 'badge-warning' : 'badge-success'}">
                    ${p.stock === 0 ? 'Out of stock' : `${p.stock} units`}
                  </span>
                </td>
                <td style="text-align:right; white-space:nowrap;">
                  <button class="btn btn-sm btn-secondary" onclick="openRestockModal('${p.id}')">
                    + Restock
                  </button>
                  <button class="btn btn-sm btn-danger" onclick="handleDeleteProduct('${p.id}')">
                    Delete
                  </button>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>

    <!-- Mobile Card List -->
    <div class="mobile-card-list">
      ${filtered.map(p => {
        const margin = p.price > 0 ? Math.round(((p.price - p.cost) / p.price) * 100) : 0;
        const isLow = p.stock <= (p.minStock || 5);
        return `
          <div class="mobile-item-card">
            <div class="mobile-item-top">
              <div>
                <div style="font-weight:700; font-size:15px;">${escapeHtml(p.name)}</div>
                <span class="badge badge-neutral" style="margin-top:4px;">${escapeHtml(p.category)}</span>
              </div>
              <span class="badge ${p.stock === 0 ? 'badge-danger' : isLow ? 'badge-warning' : 'badge-success'}">
                ${p.stock === 0 ? 'Out of stock' : `${p.stock} units`}
              </span>
            </div>
            <div class="mobile-item-meta">
              <span>Sell: <strong class="num" style="color:var(--text-main);">${formatCurrency(p.price)}</strong></span>
              <span>Cost: <span class="num">${formatCurrency(p.cost)}</span></span>
              <span>Margin: <strong>${margin}%</strong></span>
            </div>
            <div class="mobile-item-actions">
              <button class="btn btn-sm btn-secondary" onclick="openRestockModal('${p.id}')">+ Restock</button>
              <button class="btn btn-sm btn-danger" onclick="handleDeleteProduct('${p.id}')">Delete</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// View: Products & Inventory
function renderProducts() {
  const shop = getCurrentShop();
  const categories = ['all', ...new Set(shop.products.map(p => p.category))];

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Products & Inventory</h1>
        <p class="page-subtitle">${shop.products.length} products listed in catalog</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-secondary" onclick="exportShopData()">
          Export Inventory
        </button>
      </div>
    </div>

    <!-- Add Product Form Card -->
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Add New Inventory Item</h3>
      </div>
      <form onsubmit="handleAddProduct(event)">
        <div class="form-row">
          <div class="form-group" style="flex:2;">
            <label class="form-label">Product Name</label>
            <input name="name" class="form-input" placeholder="e.g. Sunlight Soap 500g" required>
          </div>
          <div class="form-group" style="flex:1;">
            <label class="form-label">Category</label>
            <input name="category" class="form-input" placeholder="Groceries" list="cat-suggestions">
            <datalist id="cat-suggestions">
              ${categories.filter(c => c !== 'all').map(c => `<option value="${escapeHtml(c)}">`).join('')}
            </datalist>
          </div>
          <div class="form-group">
            <label class="form-label">Cost Price (${AppState.currency})</label>
            <input name="cost" type="number" min="0" step="any" class="form-input" placeholder="0" required>
          </div>
          <div class="form-group">
            <label class="form-label">Selling Price (${AppState.currency})</label>
            <input name="price" type="number" min="0" step="any" class="form-input" placeholder="0" required>
          </div>
          <div class="form-group">
            <label class="form-label">Opening Units</label>
            <input name="stock" type="number" min="0" class="form-input" placeholder="10" required>
          </div>
          <div class="form-group">
            <button type="submit" class="btn btn-primary btn-block">
              Add Product
            </button>
          </div>
        </div>
      </form>
    </div>

    <!-- Search & Filter Controls -->
    <div style="display:flex; gap:10px; margin-bottom:14px; flex-wrap:wrap; align-items:center;">
      <input type="search" class="form-input" style="flex:1 1 220px;" placeholder="Search products..." 
        value="${escapeHtml(searchQuery)}" oninput="updateProductSearch(this.value)">
      
      <div style="display:flex; gap:6px; overflow-x:auto; max-width:100%; padding-bottom:2px;">
        ${categories.map(cat => `
          <button class="btn btn-sm ${activeCategoryFilter === cat ? 'btn-primary' : 'btn-secondary'}"
            onclick="activeCategoryFilter = '${escapeHtml(cat)}'; renderApp();">
            ${cat === 'all' ? 'All Items' : escapeHtml(cat)}
          </button>
        `).join('')}
      </div>
    </div>

    <div id="inv-results">${renderProductResultsMarkup()}</div>
  `;
}

function renderPosProductGridMarkup() {
  const shop = getCurrentShop();
  if (!shop) return '';
  const items = shop.products.filter(p => !searchQuery || p.name.toLowerCase().includes(searchQuery.toLowerCase()));
  if (items.length === 0) {
    return `<div class="card" style="grid-column:1/-1; text-align:center; color:var(--text-muted);">No matching products found.</div>`;
  }
  return items.map(p => `
    <div class="product-item-card ${p.stock <= 0 ? 'out-of-stock' : ''}" onclick="addToCart('${p.id}')">
      <div>
        <div style="font-weight:700; font-size:13.5px; margin-bottom:3px; word-break:break-word;">${escapeHtml(p.name)}</div>
        <div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(p.category)}</div>
      </div>
      <div style="margin-top:10px; display:flex; justify-content:space-between; align-items:center; gap:4px; flex-wrap:wrap;">
        <span class="num" style="font-weight:800; font-size:13.5px; color:var(--pri-600);">${formatCurrency(p.price)}</span>
        <span class="badge ${p.stock <= 5 ? 'badge-warning' : 'badge-neutral'}">${p.stock} left</span>
      </div>
    </div>
  `).join('');
}

// View: Point of Sale (POS)
function renderSalesPOS() {
  const shop = getCurrentShop();
  const cartTotal = activeCart.reduce((sum, item) => sum + item.qty * item.price, 0);
  const cartQty = activeCart.reduce((sum, item) => sum + item.qty, 0);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Point of Sale (POS)</h1>
        <p class="page-subtitle">Tap items to add to sale checkout</p>
      </div>
    </div>

    ${activeCart.length > 0 ? `
      <button type="button" class="pos-cart-jump" onclick="document.getElementById('pos-cart-box')?.scrollIntoView({behavior:'smooth'});">
        <span>🛒 ${cartQty} item${cartQty === 1 ? '' : 's'} in cart</span>
        <span class="num">${formatCurrency(cartTotal)} &bull; Checkout ↓</span>
      </button>
    ` : ''}

    <div class="pos-layout">
      <!-- Product Selection Grid -->
      <div>
        <div style="margin-bottom:12px;">
          <input type="search" class="form-input" placeholder="Search product to sell..." 
            value="${escapeHtml(searchQuery)}" oninput="updatePosSearch(this.value)">
        </div>

        <div id="pos-product-grid" class="product-grid">
          ${renderPosProductGridMarkup()}
        </div>
      </div>

      <!-- Live Cart & Checkout Box -->
      <div>
        <div id="pos-cart-box" class="cart-box">
          <div class="card-header" style="margin-bottom:12px;">
            <h3 class="card-title">Current Customer Sale</h3>
            <span class="badge badge-success">${activeCart.length} items</span>
          </div>

          <div style="min-height: 120px; max-height: 320px; overflow-y: auto; margin-bottom: 14px;">
            ${activeCart.length === 0 ? `
              <div style="text-align:center; padding:28px 10px; color:var(--text-muted); font-size:13.5px;">
                Cart is empty. Tap any product to add items.
              </div>
            ` : activeCart.map(item => `
              <div class="cart-item-row">
                <div style="flex:1; min-width:0;">
                  <div style="font-weight:600; font-size:13.5px; word-break:break-word;">${escapeHtml(item.name)}</div>
                  <div class="num" style="font-size:12px; color:var(--text-muted);">${formatCurrency(item.price)} each</div>
                </div>
                <div class="cart-stepper">
                  <button type="button" class="cart-step-btn" onclick="updateCartQuantity('${item.productId}', -1)">−</button>
                  <span class="num font-bold" style="font-size:13px; min-width:18px; text-align:center;">${item.qty}</span>
                  <button type="button" class="cart-step-btn" onclick="updateCartQuantity('${item.productId}', 1)">+</button>
                </div>
                <div class="num font-bold" style="min-width:66px; text-align:right; font-size:13px;">
                  ${formatCurrency(item.qty * item.price)}
                </div>
              </div>
            `).join('')}
          </div>

          <!-- Checkout Form -->
          ${activeCart.length > 0 ? `
            <form onsubmit="handleCompleteSale(event)">
              <div style="background:var(--surface-subtle); padding:12px; border-radius:var(--radius-md); margin-bottom:14px;">
                <div style="display:flex; justify-content:space-between; font-size:14px; margin-bottom:6px;">
                  <span>Subtotal</span>
                  <span class="num font-bold">${formatCurrency(cartTotal)}</span>
                </div>
                <div style="display:flex; justify-content:space-between; font-size:18px; font-weight:800; color:var(--pri-600);">
                  <span>Total Due</span>
                  <span class="num">${formatCurrency(cartTotal)}</span>
                </div>
              </div>

              <div class="form-group">
                <label class="form-label">Payment Mode</label>
                <select name="paymentMethod" class="form-select">
                  <option>Cash</option>
                  <option>Mobile Money (MTN / Airtel / M-Pesa)</option>
                  <option>Card / Bank</option>
                  <option>Credit / Debt Account</option>
                </select>
              </div>

              <div class="form-group">
                <label class="form-label">Amount Tendered (Optional)</label>
                <input name="amountTendered" type="number" step="any" class="form-input" placeholder="${cartTotal}">
              </div>

              <button type="submit" class="btn btn-primary btn-block" style="padding:12px; font-size:15.5px;">
                Complete & Print Receipt
              </button>
            </form>
          ` : ''}
        </div>
      </div>
    </div>

    <!-- Sales History -->
    <div style="margin-top:20px;">
      <div class="card-header" style="margin-bottom:12px;">
        <h3 class="card-title">Past Sales History</h3>
      </div>

      <!-- Desktop Sales Table -->
      <div class="card table-responsive desktop-table-wrap" style="padding:0;">
        <table class="table">
          <thead>
            <tr>
              <th>Receipt</th>
              <th>When</th>
              <th>Items Sold</th>
              <th>Payment</th>
              <th>Total Amount</th>
              <th style="text-align:right;">Receipt</th>
            </tr>
          </thead>
          <tbody>
            ${shop.sales.length === 0 ? `
              <tr><td colspan="6" style="text-align:center; padding:24px; color:var(--text-muted);">No sales recorded yet.</td></tr>
            ` : shop.sales.map(s => `
              <tr>
                <td style="font-family:var(--font-mono); font-weight:700;">${s.id}</td>
                <td>${formatTimestamp(s.timestamp)}</td>
                <td>${s.items.map(i => `${escapeHtml(i.name)} &times; ${i.qty}`).join(', ')}</td>
                <td><span class="badge badge-neutral">${escapeHtml(s.paymentMethod)}</span></td>
                <td class="num font-bold">${formatCurrency(s.total)}</td>
                <td style="text-align:right;">
                  <button class="btn btn-sm btn-secondary" onclick="openReceiptById('${s.id}')">
                    View
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <!-- Mobile Sales Cards -->
      <div class="mobile-card-list">
        ${shop.sales.length === 0 ? `
          <div class="card" style="text-align:center; padding:24px; color:var(--text-muted);">No sales recorded yet.</div>
        ` : shop.sales.map(s => `
          <div class="mobile-item-card">
            <div class="mobile-item-top">
              <div>
                <div style="font-family:var(--font-mono); font-weight:700; font-size:13.5px;">${s.id}</div>
                <div style="font-size:12px; color:var(--text-muted);">${formatTimestamp(s.timestamp)}</div>
              </div>
              <div class="num" style="font-weight:800; font-size:15px; color:var(--pri-600);">${formatCurrency(s.total)}</div>
            </div>
            <div style="font-size:13px; color:var(--text-main);">
              ${s.items.map(i => `${escapeHtml(i.name)} &times; ${i.qty}`).join(', ')}
            </div>
            <div class="mobile-item-actions" style="align-items:center;">
              <span class="badge badge-neutral">${escapeHtml(s.paymentMethod)}</span>
              <button class="btn btn-sm btn-secondary" style="margin-left:auto; flex:0 0 auto;" onclick="openReceiptById('${s.id}')">View Receipt</button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// View: Expenses
function renderExpenses() {
  const shop = getCurrentShop();
  const totalExp = shop.expenses.reduce((sum, x) => sum + x.amount, 0);

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Store Expenses</h1>
        <p class="page-subtitle">Track rent, utility tokens, salaries, and operating overhead</p>
      </div>
      <div class="stat-card" style="padding:10px 18px;">
        <span class="stat-label">Total Spent</span>
        <span class="stat-value num" style="font-size:20px; color:var(--danger-text);">${formatCurrency(totalExp)}</span>
      </div>
    </div>

    <!-- Add Expense Card -->
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Record New Expense</h3>
      </div>
      <form onsubmit="handleAddExpense(event)">
        <div class="form-row">
          <div class="form-group" style="flex:2;">
            <label class="form-label">Expense Description</label>
            <input name="description" class="form-input" placeholder="e.g. Shop monthly rent or electricity tokens" required>
          </div>
          <div class="form-group" style="flex:1;">
            <label class="form-label">Category</label>
            <select name="category" class="form-select">
              <option>Rent</option>
              <option>Utilities & Tokens</option>
              <option>Transport & Logistics</option>
              <option>Wages / Helper</option>
              <option>Licensing & Taxes</option>
              <option>General</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Amount (${AppState.currency})</label>
            <input name="amount" type="number" min="1" step="any" class="form-input" placeholder="0" required>
          </div>
          <div class="form-group">
            <button type="submit" class="btn btn-primary btn-block">
              Save Expense
            </button>
          </div>
        </div>
      </form>
    </div>

    <!-- Expenses Table (Desktop) -->
    <div class="card table-responsive desktop-table-wrap" style="padding:0;">
      <table class="table">
        <thead>
          <tr>
            <th>Date & Time</th>
            <th>Description</th>
            <th>Category</th>
            <th>Amount</th>
            <th style="text-align:right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${shop.expenses.length === 0 ? `
            <tr><td colspan="5" style="text-align:center; padding:32px; color:var(--text-muted);">No expenses logged yet.</td></tr>
          ` : shop.expenses.map(x => `
            <tr>
              <td>${formatTimestamp(x.timestamp)}</td>
              <td style="font-weight:600;">${escapeHtml(x.description)}</td>
              <td><span class="badge badge-neutral">${escapeHtml(x.category)}</span></td>
              <td class="num font-bold" style="color:var(--danger-text);">${formatCurrency(x.amount)}</td>
              <td style="text-align:right;">
                <button class="btn btn-sm btn-danger" onclick="handleDeleteExpense('${x.id}')">
                  Delete
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>

    <!-- Expenses Mobile Cards -->
    <div class="mobile-card-list">
      ${shop.expenses.length === 0 ? `
        <div class="card" style="text-align:center; padding:24px; color:var(--text-muted);">No expenses logged yet.</div>
      ` : shop.expenses.map(x => `
        <div class="mobile-item-card">
          <div class="mobile-item-top">
            <div>
              <div style="font-weight:700; font-size:14.5px;">${escapeHtml(x.description)}</div>
              <div style="font-size:12px; color:var(--text-muted);">${formatTimestamp(x.timestamp)}</div>
            </div>
            <div class="num font-bold" style="color:var(--danger-text); font-size:15px;">- ${formatCurrency(x.amount)}</div>
          </div>
          <div class="mobile-item-actions" style="align-items:center;">
            <span class="badge badge-neutral">${escapeHtml(x.category)}</span>
            <button class="btn btn-sm btn-danger" style="margin-left:auto; flex:0 0 auto;" onclick="handleDeleteExpense('${x.id}')">Delete</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

// View: AI Business Advisor
function renderAdvisor() {
  const insights = generateAdvisorInsights();
  const shop = getCurrentShop();

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">AI Business Advisor</h1>
        <p class="page-subtitle">Actionable guidance derived strictly from your sales, stock, and expenses</p>
      </div>
    </div>

    <div style="display:grid; gap:16px;">
      ${insights.map(item => `
        <div class="card" style="border-left: 5px solid ${item.type === 'danger' ? 'var(--danger-text)' : item.type === 'warning' ? 'var(--acc-500)' : 'var(--pri-600)'};">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
            <h3 style="font-size:17px; font-weight:700; margin:0;">${escapeHtml(item.title)}</h3>
            <span class="badge ${item.type === 'danger' ? 'badge-danger' : item.type === 'warning' ? 'badge-warning' : 'badge-success'}">
              ${item.type.toUpperCase()}
            </span>
          </div>
          <p style="margin:0; font-size:14.5px; color:var(--text-muted); line-height:1.5;">${escapeHtml(item.desc)}</p>
        </div>
      `).join('')}
    </div>
  `;
}

// View: Settings
function renderSettings() {
  const user = getCurrentUser();
  const shop = getCurrentShop();

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Settings & Profile</h1>
        <p class="page-subtitle">Manage store parameters, currency, theme, and data backups</p>
      </div>
    </div>

    <div class="grid-cols-2">
      <!-- Store Information -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Store Profile</h3>
        </div>
        <form onsubmit="handleUpdateShop(event)">
          <div class="form-group">
            <label class="form-label">Shop Name</label>
            <input name="name" class="form-input" value="${escapeHtml(shop.name)}" required>
          </div>
          <div class="form-group">
            <label class="form-label">Business Category</label>
            <select name="type" class="form-select">
              <option ${shop.type === 'Retail Store / Mini Mart' ? 'selected' : ''}>Retail Store / Mini Mart</option>
              <option ${shop.type === 'Wholesale' ? 'selected' : ''}>Wholesale</option>
              <option ${shop.type === 'Kiosk / Tuck Shop' ? 'selected' : ''}>Kiosk / Tuck Shop</option>
              <option ${shop.type === 'Pharmacy / Drug Shop' ? 'selected' : ''}>Pharmacy / Drug Shop</option>
              <option ${shop.type === 'Hardware & Building' ? 'selected' : ''}>Hardware & Building</option>
              <option ${shop.type === 'Other Business' ? 'selected' : ''}>Other Business</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Shop Phone Number</label>
            <input name="phone" type="tel" class="form-input" value="${escapeHtml(shop.phone)}" placeholder="0700 000 000">
          </div>
          <div class="form-group">
            <label class="form-label">Physical Address / City</label>
            <input name="address" class="form-input" value="${escapeHtml(shop.address)}" placeholder="e.g. Arua / Kampala, Uganda">
          </div>
          <div class="form-group">
            <label class="form-label">Currency Symbol</label>
            <select name="currency" class="form-select">
              <option value="UGX" ${AppState.currency === 'UGX' ? 'selected' : ''}>UGX (Ugandan Shilling)</option>
              <option value="KES" ${AppState.currency === 'KES' ? 'selected' : ''}>KES (Kenyan Shilling)</option>
              <option value="TZS" ${AppState.currency === 'TZS' ? 'selected' : ''}>TZS (Tanzanian Shilling)</option>
              <option value="USD" ${AppState.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
              <option value="NGN" ${AppState.currency === 'NGN' ? 'selected' : ''}>NGN (₦)</option>
              <option value="GHS" ${AppState.currency === 'GHS' ? 'selected' : ''}>GHS (GH₵)</option>
              <option value="ZAR" ${AppState.currency === 'ZAR' ? 'selected' : ''}>ZAR (R)</option>
            </select>
          </div>
          <button type="submit" class="btn btn-primary">
            Save Shop Settings
          </button>
        </form>
      </div>

      <!-- Data Backup & Controls -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Data Backup & PWA Storage</h3>
        </div>
        <p style="font-size:13.5px; color:var(--text-muted); margin-bottom:16px;">
          Your sales and stock records are securely stored directly on this device for full offline reliability.
        </p>

        <div style="display:flex; flex-direction:column; gap:12px;">
          <button class="btn btn-secondary" onclick="exportShopData()">
            Export Full Store Backup (.JSON)
          </button>

          <label class="btn btn-secondary" style="cursor:pointer; text-align:center;">
            Import & Restore Backup
            <input type="file" accept=".json" style="display:none;" onchange="handleImportShopData(event)">
          </label>

          <button class="btn btn-secondary" onclick="toggleAppTheme()">
            Switch Theme (Currently: ${AppState.theme})
          </button>

          <button class="btn btn-danger" onclick="if(confirm('Log out from this store session?')) handleLogout();">
            Log Out (${escapeHtml(user ? user.name : '')})
          </button>
        </div>
      </div>
    </div>
  `;
}

// Thermal Receipt Modal Renderer
function renderReceiptModal() {
  if (!currentReceiptModal) return '';
  const sale = currentReceiptModal;
  const shop = getCurrentShop();

  return `
    <div class="modal-overlay" onclick="if(event.target === this) { currentReceiptModal = null; renderApp(); }">
      <div class="modal-content">
        <div class="modal-header no-print">
          <h3 class="modal-title">Customer Sale Receipt</h3>
          <button class="close-btn" onclick="currentReceiptModal = null; renderApp();">&times;</button>
        </div>

        <!-- Receipt Print Box -->
        <div class="receipt-print-area">
          <div class="thermal-receipt">
            <div class="receipt-header">
              <div class="receipt-shop-title">${escapeHtml(shop.name)}</div>
              ${shop.address ? `<div>${escapeHtml(shop.address)}</div>` : ''}
              ${shop.phone ? `<div>Tel: ${escapeHtml(shop.phone)}</div>` : ''}
              <div style="margin-top:6px; font-size:11px;">Receipt #${sale.id}</div>
              <div style="font-size:11px;">${formatTimestamp(sale.timestamp)}</div>
            </div>

            <div style="margin:8px 0;">
              ${sale.items.map(item => `
                <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                  <span>${escapeHtml(item.name)} &times; ${item.qty}</span>
                  <span class="num">${formatCurrency(item.qty * item.price)}</span>
                </div>
              `).join('')}
            </div>

            <div class="receipt-divider"></div>

            <div style="display:flex; justify-content:space-between; font-weight:bold; font-size:15px; margin:6px 0;">
              <span>TOTAL</span>
              <span class="num">${formatCurrency(sale.total)}</span>
            </div>

            <div style="display:flex; justify-content:space-between; font-size:12px;">
              <span>Paid via ${sale.paymentMethod}</span>
              <span class="num">${formatCurrency(sale.amountTendered || sale.total)}</span>
            </div>

            ${sale.change > 0 ? `
              <div style="display:flex; justify-content:space-between; font-size:12px;">
                <span>Change Returned</span>
                <span class="num">${formatCurrency(sale.change)}</span>
              </div>
            ` : ''}

            <div class="receipt-divider"></div>
            <div class="receipt-barcode">||| | |||| | ||| || |||</div>
            <div style="text-align:center; font-size:11px; margin-top:4px;">Thank you for your business!</div>
          </div>
        </div>

        <!-- Receipt Actions -->
        <div class="receipt-actions no-print">
          <button class="btn btn-primary" onclick="window.print()">
            Print Thermal Receipt
          </button>
          <button class="btn btn-secondary" onclick="shareReceiptToWhatsApp(currentReceiptModal)">
            Share via WhatsApp
          </button>
        </div>
      </div>
    </div>
  `;
}

// Restock Modal Renderer
function renderRestockModal() {
  if (!activeRestockProductId) return '';
  const shop = getCurrentShop();
  const product = shop ? shop.products.find(p => p.id === activeRestockProductId) : null;
  if (!product) return '';

  return `
    <div class="modal-overlay" onclick="if(event.target === this) { activeRestockProductId = null; renderApp(); }">
      <div class="modal-content" style="max-width:380px;">
        <div class="modal-header">
          <h3 class="modal-title">Restock Inventory</h3>
          <button class="close-btn" onclick="activeRestockProductId = null; renderApp();">&times;</button>
        </div>
        <p style="font-size:14px; color:var(--text-muted); margin:0 0 16px;">
          Adding units to <strong>${escapeHtml(product.name)}</strong> (currently ${product.stock} in stock).
        </p>

        <form onsubmit="handleConfirmRestock(event)">
          <div class="form-group">
            <label class="form-label">Units Purchased / Added</label>
            <input name="qty" type="number" min="1" class="form-input" placeholder="e.g. 10" required autofocus>
          </div>
          <button type="submit" class="btn btn-primary btn-block" style="margin-top:14px;">
            Update Stock Count
          </button>
        </form>
      </div>
    </div>
  `;
}

// Main App Shell Renderer
function renderApp() {
  const root = document.getElementById('app');
  const modalRoot = document.getElementById('modal-root');
  if (!root) return;

  // Set theme attribute
  document.documentElement.setAttribute('data-theme', AppState.theme || 'light');

  // Check login state
  const user = getCurrentUser();
  if (!user) {
    root.innerHTML = renderAuthView();
    if (modalRoot) modalRoot.innerHTML = '';
    return;
  }

  // Check shop setup
  const shop = getCurrentShop();
  if (!shop) {
    root.innerHTML = renderSetupView();
    if (modalRoot) modalRoot.innerHTML = '';
    return;
  }

  const tabs = [
    { id: 'dash', label: 'Dashboard', short: 'Home', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>' },
    { id: 'prod', label: 'Inventory', short: 'Stock', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>' },
    { id: 'sales', label: 'POS / Sell', short: 'Sell', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>' },
    { id: 'exp', label: 'Expenses', short: 'Expenses', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>' },
    { id: 'adv', label: 'AI Advisor', short: 'Advisor', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>' },
    { id: 'set', label: 'Settings', short: 'Settings', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>' }
  ];
  const cartCount = activeCart.reduce((sum, item) => sum + item.qty, 0);

  root.innerHTML = `
    <div class="app-layout">
      <!-- Desktop Sidebar -->
      <aside class="sidebar">
        <div class="sidebar-brand">
          <div class="sidebar-logo">S</div>
          <div>
            <h2 class="sidebar-title">SmartShop</h2>
            <div class="sidebar-shop-name">${escapeHtml(shop.name)}</div>
          </div>
        </div>

        <nav class="sidebar-nav">
          ${tabs.map(t => `
            <button class="nav-link ${currentTab === t.id ? 'active' : ''}" onclick="currentTab='${t.id}'; renderApp();">
              <span>${t.label}</span>
            </button>
          `).join('')}
        </nav>

        <div class="sidebar-footer">
          <button class="nav-link" onclick="toggleAppTheme()">
            <span>${AppState.theme === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode'}</span>
          </button>
          <button class="nav-link" onclick="handleLogout()">
            <span>Log Out</span>
          </button>
        </div>
      </aside>

      <!-- Main App Content -->
      <div class="main-content">
        <!-- Top App Bar -->
        <header class="top-bar">
          <div class="top-bar-left">
            <div class="mobile-brand">
              <div class="sidebar-logo" style="width:30px; height:30px; font-size:16px;">S</div>
              <strong style="font-size:16px;">${escapeHtml(shop.name)}</strong>
            </div>
          </div>
          <div class="top-bar-right">
            ${navigator.onLine ? '' : `<span class="badge badge-warning">Offline Mode</span>`}
            <button class="btn btn-icon" onclick="toggleAppTheme()" title="Toggle Theme">
              ${AppState.theme === 'dark' ? '☀️' : '🌙'}
            </button>
          </div>
        </header>

        ${!navigator.onLine ? `
          <div class="offline-banner">
            Working Offline. Sales & inventory changes are saved locally on this device.
          </div>
        ` : ''}

        ${feedbackMessage.text ? `
          <div class="container" style="padding-bottom:0;">
            <div class="badge ${feedbackMessage.type === 'error' ? 'badge-danger' : 'badge-success'}" style="padding:10px 14px; width:100%; font-size:13.5px; border-radius:var(--radius-md);">
              ${escapeHtml(feedbackMessage.text)}
            </div>
          </div>
        ` : ''}

        <!-- Active View -->
        <main class="container">
          ${currentTab === 'dash' ? renderDashboard() :
            currentTab === 'prod' ? renderProducts() :
            currentTab === 'sales' ? renderSalesPOS() :
            currentTab === 'exp' ? renderExpenses() :
            currentTab === 'adv' ? renderAdvisor() :
            currentTab === 'set' ? renderSettings() : ''}
        </main>
      </div>

      <!-- Mobile Bottom Navigation Bar -->
      <nav class="mobile-nav">
        ${tabs.map(t => `
          <button class="mobile-nav-btn ${currentTab === t.id ? 'active' : ''}" onclick="currentTab='${t.id}'; renderApp();">
            ${t.icon}
            <span>${t.short}</span>
            ${t.id === 'sales' && cartCount > 0 ? `<span class="mobile-nav-badge">${cartCount}</span>` : ''}
          </button>
        `).join('')}
      </nav>
    </div>
  `;

  // Render active modals
  if (modalRoot) {
    modalRoot.innerHTML = renderReceiptModal() + renderRestockModal();
  }
}

// Initial Listeners & App Mount
window.addEventListener('online', renderApp);
window.addEventListener('offline', renderApp);
window.addEventListener('DOMContentLoaded', renderApp);

renderApp();
