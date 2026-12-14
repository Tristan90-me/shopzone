/* ============================================
   cart.js — localStorage cart + shared UI
============================================ */

const Cart = {
  getAll() { return JSON.parse(localStorage.getItem('cart') || '[]'); },
  save(items) { localStorage.setItem('cart', JSON.stringify(items)); Cart.updateBadge(); },

  add(product) {
    const items = Cart.getAll();
    const existing = items.find(i => i._id === product._id);
    if (existing) { existing.quantity += 1; }
    else { items.push({ ...product, quantity: 1 }); }
    Cart.save(items);
    showToast(`${product.name} added to cart`, 'success');
  },

  remove(productId) {
    Cart.save(Cart.getAll().filter(i => i._id !== productId));
  },

  updateQty(productId, qty) {
    const items = Cart.getAll();
    const item = items.find(i => i._id === productId);
    if (!item) return;
    if (qty <= 0) { Cart.remove(productId); return; }
    item.quantity = qty;
    Cart.save(items);
  },

  count() { return Cart.getAll().reduce((sum, i) => sum + i.quantity, 0); },
  subtotal() { return Cart.getAll().reduce((sum, i) => sum + i.price * i.quantity, 0); },
  clear() { localStorage.removeItem('cart'); Cart.updateBadge(); },

  updateBadge() {
    const count = Cart.count();
    document.querySelectorAll('.cart-count').forEach(b => {
      b.textContent = count;
      b.style.display = count > 0 ? 'flex' : 'none';
    });
  }
};

function showToast(message, type = 'success') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function renderNavbar(activePage = '') {
  const count = Cart.count();
  return `
  <nav class="navbar">
    <div class="container">
    <a href="/index.html" class="nav-logo">
    <img src="/images/logo.png" alt="Store Logo" class="nav-logo-img">
    </a>
      <div class="nav-search">
        <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <input type="text" placeholder="Search products..." id="navSearchInput">
        <button onclick="toggleMobileSearch()">
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </button>
      </div>
      <div class="nav-actions">
        <a href="/products.html" class="nav-link ${activePage === 'products' ? 'active' : ''}">
          <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="2" y="3" width="7" height="7"/><rect x="15" y="3" width="7" height="7"/><rect x="15" y="14" width="7" height="7"/><rect x="2" y="14" width="7" height="7"/></svg>
          <span>Products</span>
        </a>
        <a href="/cart.html" class="cart-btn">
          <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          Cart
          <span class="cart-count" style="display:${count > 0 ? 'flex' : 'none'}">${count}</span>
        </a>
      </div>
    </div>
  </nav>`;
}

function handleNavSearch() {
  const input = document.getElementById('navSearchInput');
  if (input?.value.trim()) {
    window.location.href = `/products.html?search=${encodeURIComponent(input.value.trim())}`;
  }
}
function toggleMobileSearch() {
  const searchBox = document.querySelector('.nav-search');
  const input = document.getElementById('navSearchInput');
  if (window.innerWidth > 768) return;

  const isExpanded = searchBox.classList.contains('mobile-expanded');
  if (!isExpanded) {
    searchBox.classList.add('mobile-expanded');
    input.style.display = 'block';
    input.focus();
  } else {
    handleNavSearch();
  }
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.activeElement?.id === 'navSearchInput') handleNavSearch();
});

function renderFooter() {
  return `
  <footer class="footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <div class="footer-logo">Baaba<span>Hanson</span></div>
          <p>Your go-to store for everything. Quality products, fast delivery, great prices.</p>
        </div>
        <div>
          <div class="footer-heading">Shop</div>
          <ul class="footer-links">
            <li><a href="/products.html">All Products</a></li>
            <li><a href="/cart.html">My Cart</a></li>
          </ul>
        </div>
        <div>
          <div class="footer-heading">Info</div>
          <ul class="footer-links">
            <li><a href="/help-center.html">Contact Us</a></li>
            <li><a href="#" class="Team">Created By Team InnovateX</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© ${new Date().getFullYear()} Baaba Hanson. All rights reserved.</span>
      </div>
    </div>
  </footer>`;
}

/* ── Shared storefront helpers ── */

// Make any value safe to insert into HTML (text or a quoted attribute).
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Products shown on the current page, by id, so buttons only need to carry the id.
const ProductStore = new Map();
function rememberProducts(list) {
  (list || []).forEach(p => { if (p && p._id) ProductStore.set(String(p._id), p); });
  return list;
}
function addToCartById(id) {
  const product = ProductStore.get(String(id));
  if (product) Cart.add(product);
}

// 📦 box shown when a product has no image, or its image fails to load.
const IMG_PLACEHOLDER = '<div class="product-card-img product-card-img-placeholder" aria-hidden="true">📦</div>';
function imgFallback(img) {
  img.onerror = null;
  img.insertAdjacentHTML('afterend', IMG_PLACEHOLDER);
  img.remove();
}

// Price using the store's currency settings (loaded by api.js).
function storePrice(n) {
  return formatCurrencyWith(n, (typeof _currencySettings !== 'undefined' && _currencySettings)
    || { symbol: '$', position: 'before' });
}

// The product card used on the home, products and product pages.
// options.badge: optional label shown on the image, e.g. "#1 Best Seller".
function productCardHtml(p, { badge = '' } = {}) {
  rememberProducts([p]);
  const id = escapeHtml(p._id);
  const inStock = p.stock > 0;
  const image = p.image
    ? `<img class="product-card-img" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy" onerror="imgFallback(this)">`
    : IMG_PLACEHOLDER;
  return `
    <div class="product-card" onclick="window.location='product.html?id=${id}'">
      <div class="product-card-img-wrap">
        ${image}
        ${badge ? `<div class="best-seller-rank">${escapeHtml(badge)}</div>` : ''}
        ${!inStock ? '<div class="product-card-badge out">Out of Stock</div>' : ''}
      </div>
      <div class="product-card-body">
        <div class="product-card-category">${escapeHtml(p.category)}</div>
        <div class="product-card-name">${escapeHtml(p.name)}</div>
        <div class="product-card-footer">
          <div class="product-card-price">${storePrice(p.price)}</div>
          ${inStock
            ? `<button class="product-card-add" data-id="${id}" onclick="event.stopPropagation();addToCartById(this.dataset.id)" title="Add to cart" aria-label="Add ${escapeHtml(p.name)} to cart">+</button>`
            : `<button class="product-card-add" disabled style="opacity:0.4;cursor:not-allowed" title="Out of stock" aria-label="Out of stock">+</button>`}
        </div>
      </div>
    </div>`;
}

document.addEventListener('DOMContentLoaded', () => Cart.updateBadge());