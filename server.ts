import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './src/services/db.ts';
import {
  broadcastRealtimeEvent,
  registerRealtimeClient,
} from './src/services/realtimeHub.ts';
import {
  clearAdminSession,
  createStaffUser,
  deleteStaffUser,
  getAuthenticatedStaff,
  hasStaffRole,
  listStaffUsers,
  loginStaff,
  updateStaffUser,
} from './src/services/adminAuthService.ts';
import {
  clearSessionCookie,
  getAuthenticatedCustomer,
  getGoogleClientId,
  getPublicSupabaseAuthConfig,
  loginCustomer,
  loginWithGoogleCredential,
  loginWithSupabaseAccessToken,
  logoutSession,
  registerCustomer,
  setSessionCookie,
} from './src/services/authService.ts';
import {
  extractRecommendedProductIds,
  generateMarketingInsights,
  isGeminiConfigured,
  sanitizePlainChatOutput,
  streamThabibResponse,
  type CartContextItem,
  type ChatHistoryTurn,
} from './src/services/thabibAiService.ts';
import {
  consumeThabibQuota,
  getThabibQuota,
  refundThabibQuota,
} from './src/services/thabibQuotaService.ts';
import type {
  CheckoutFormData,
  CreateCategoryInput,
  CreateProductInput,
  OrderRecord,
  OrderStatus,
  PaymentStatus,
  StaffRole,
} from './src/types/herbal.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Security & Content Headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json());

function normalizeOrderKey(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  return cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
}

// PII Masking Utilities for public tracking protection (Anti-IDOR)
function maskCustomerName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts
    .map((p) => {
      if (p.length <= 2) return p[0] + '*';
      return p[0] + '*'.repeat(Math.min(p.length - 2, 4)) + p[p.length - 1];
    })
    .join(' ');
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8) return '****';
  return digits.slice(0, 4) + '-****-' + digits.slice(-3);
}

function maskAddress(address: string, city: string, postalCode: string): string {
  const safeCity = city ? `, ${city}` : '';
  const safePostal = postalCode ? ` ${postalCode}` : '';
  if (address.length <= 10) return `Alamat Tujuan Terproteksi${safeCity}${safePostal}`;
  return `${address.slice(0, 10)}*** (Alamat Disamarkan untuk Privasi)${safeCity}${safePostal}`;
}

function sanitizeOrderForPublic(order: OrderRecord, isAuthorized: boolean): OrderRecord {
  if (isAuthorized) return order;
  return {
    ...order,
    customerName: maskCustomerName(order.customerName),
    phone: maskPhone(order.phone),
    address: maskAddress(order.address, order.city, order.postalCode),
  };
}

// In-memory sliding window rate limiter for order creation
const orderRateLimitMap = new Map<string, { count: number; resetTime: number }>();
function checkOrderRateLimit(ip: string): boolean {
  const now = Date.now();
  const record = orderRateLimitMap.get(ip);
  if (!record || now > record.resetTime) {
    orderRateLimitMap.set(ip, { count: 1, resetTime: now + 60000 });
    return true;
  }
  if (record.count >= 25) {
    return false;
  }
  record.count += 1;
  return true;
}

// API: Health check & Database Status
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    database: db.isConfigured ? 'supabase' : 'in-memory-fallback',
    timestamp: new Date().toISOString(),
  });
});

// API: Realtime Server-Sent Events stream for live dashboard & storefront updates
app.get('/api/events', (req, res) => {
  registerRealtimeClient(req, res);
});

// API: Get all categories
app.get('/api/categories', async (_req, res) => {
  try {
    const categories = await db.getCategories();
    res.json({ categories });
  } catch {
    res.status(500).json({ error: 'Gagal memuat kategori sistem tubuh.' });
  }
});

// API: Get all products
app.get('/api/products', async (_req, res) => {
  try {
    const products = await db.getProducts();
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: 'Gagal memuat katalog produk.' });
  }
});

// API: Get order by orderNumber with PII protection
app.get('/api/orders/:orderNumber', async (req, res) => {
  const key = normalizeOrderKey(req.params.orderNumber);
  try {
    const order = await db.getOrder(key);
    if (!order) {
      res.status(404).json({
        error: `Pesanan ${key} tidak ditemukan. Periksa kembali nomor pesanan Anda.`,
      });
      return;
    }

    const queryPhone = String(
      req.query.phone || req.headers['x-customer-phone'] || ''
    ).replace(/\D/g, '');
    const orderPhoneDigits = order.phone.replace(/\D/g, '');
    const isAuthorized = Boolean(
      queryPhone &&
        (orderPhoneDigits === queryPhone ||
          (queryPhone.length >= 4 && orderPhoneDigits.endsWith(queryPhone)))
    );

    res.json({
      order: sanitizeOrderForPublic(order, isAuthorized),
      isMasked: !isAuthorized,
    });
  } catch (err) {
    res.status(500).json({ error: 'Gagal memuat data pesanan.' });
  }
});

// API: Create order with server-side validation, stock check, & persistence
interface CreateOrderBody {
  idempotencyKey?: string;
  items: Array<{ productId: number; variantId?: string; quantity: number }>;
  form: CheckoutFormData;
}

app.post('/api/orders', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkOrderRateLimit(clientIp)) {
    res.status(429).json({
      error: 'Terlalu banyak permintaan pemesanan. Mohon tunggu beberapa saat sebelum mencoba lagi.',
    });
    return;
  }

  const body = req.body as CreateOrderBody;

  if (!body || !Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: 'Keranjang belanja tidak boleh kosong.' });
    return;
  }

  const form = body.form;
  if (!form || !form.customerName?.trim() || form.customerName.trim().length < 2) {
    res.status(400).json({ error: 'Nama penerima harus diisi lengkap.', field: 'customerName' });
    return;
  }
  const phoneDigits = (form.phone || '').replace(/\D/g, '');
  if (phoneDigits.length < 9 || phoneDigits.length > 15) {
    res.status(400).json({
      error: 'Nomor WhatsApp belum lengkap. Periksa kembali, ya.',
      field: 'phone',
    });
    return;
  }
  if (!form.address?.trim() || form.address.trim().length < 8) {
    res.status(400).json({
      error: 'Alamat lengkap pengiriman minimal 8 karakter.',
      field: 'address',
    });
    return;
  }
  if (!form.city?.trim()) {
    res.status(400).json({ error: 'Kota / Kabupaten wajib diisi.', field: 'city' });
    return;
  }
  if (!/^\d{5}$/.test((form.postalCode || '').trim())) {
    res.status(400).json({
      error: 'Kode pos harus terdiri dari 5 digit angka.',
      field: 'postalCode',
    });
    return;
  }

  try {
    const result = await db.createOrder(body.items, form, body.idempotencyKey);
    broadcastRealtimeEvent('products_updated', { reason: 'order_created' });
    broadcastRealtimeEvent('orders_updated', { orderNumber: result.order.orderNumber });
    res.status(201).json(result);
  } catch (err: any) {
    const message = err?.message || 'Gagal membuat pesanan.';
    const isConflict = message.includes('stok') || message.includes('habis');
    res.status(isConflict ? 409 : 400).json({ error: message });
  }
});

// API: Update delivery instruction
app.patch('/api/orders/:orderNumber/instruction', async (req, res) => {
  const key = normalizeOrderKey(req.params.orderNumber);
  const instruction = String((req.body as { instruction?: string })?.instruction || '').trim();
  if (!instruction) {
    res.status(400).json({ error: 'Instruksi pengiriman tidak boleh kosong.' });
    return;
  }

  const order = await db.updateInstruction(key, instruction);
  if (!order) {
    res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    return;
  }
  res.json({ order });
});

// API: Confirm order received (only allowed when in transit)
app.patch('/api/orders/:orderNumber/confirm-delivery', async (req, res) => {
  const key = normalizeOrderKey(req.params.orderNumber);
  const order = await db.getOrder(key);
  if (!order) {
    res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    return;
  }
  if (order.status !== 'Dalam Pengiriman Ekspedisi') {
    res.status(400).json({
      error: 'Konfirmasi penerimaan hanya tersedia saat paket berstatus dalam pengiriman ekspedisi.',
    });
    return;
  }

  const updated = await db.confirmDelivery(key);
  broadcastRealtimeEvent('orders_updated', { orderNumber: key });
  res.json({ order: updated });
});

// API: Verify payment & dispatch order (guarded demo trigger)
app.patch('/api/orders/:orderNumber/verify-payment', async (req, res) => {
  if (req.headers['x-demo-action'] !== 'simulated-payment') {
    res.status(403).json({
      error: 'Akses ditolak: Verifikasi pembayaran manual memerlukan otorisasi demo resmi.',
    });
    return;
  }
  if (process.env.NODE_ENV === 'production' && !process.env.ALLOW_DEMO_PAYMENT) {
    res.status(403).json({
      error: 'Akses ditolak: Verifikasi pembayaran simulasi dimatikan pada mode produksi.',
    });
    return;
  }

  const key = normalizeOrderKey(req.params.orderNumber);
  const updated = await db.verifyPayment(key);
  if (!updated) {
    res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    return;
  }
  broadcastRealtimeEvent('orders_updated', { orderNumber: key });
  res.json({ order: updated });
});

// ============================================================================
// API: Customer Authentication (HttpOnly Session Cookie)
// ============================================================================
app.get('/api/auth/me', async (req, res) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    res.json({ customer });
  } catch {
    res.json({ customer: null });
  }
});

app.get('/api/auth/config', (_req, res) => {
  const { supabaseUrl, supabaseAnonKey } = getPublicSupabaseAuthConfig();
  res.json({
    googleClientId: getGoogleClientId(),
    supabaseUrl,
    supabaseAnonKey,
  });
});

app.post('/api/auth/google', async (req, res) => {
  try {
    const { credential } = (req.body || {}) as { credential?: string };
    const { customer, sessionToken } = await loginWithGoogleCredential(String(credential || ''));
    setSessionCookie(res, sessionToken);
    res.json({ customer });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Gagal masuk dengan akun Google.' });
  }
});

app.post('/api/auth/supabase-session', async (req, res) => {
  try {
    const { accessToken } = (req.body || {}) as { accessToken?: string };
    const { customer, sessionToken } = await loginWithSupabaseAccessToken(
      String(accessToken || '')
    );
    setSessionCookie(res, sessionToken);
    res.json({ customer });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Gagal memverifikasi akun Google Anda.' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, phone } = (req.body || {}) as {
      name?: string;
      email?: string;
      password?: string;
      phone?: string;
    };
    const { customer, sessionToken } = await registerCustomer({
      name: String(name || ''),
      email: String(email || ''),
      password: String(password || ''),
      phone: phone ? String(phone) : undefined,
    });
    setSessionCookie(res, sessionToken);
    res.status(201).json({ customer });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal mendaftarkan akun.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = (req.body || {}) as {
      email?: string;
      password?: string;
    };
    const { customer, sessionToken } = await loginCustomer({
      email: String(email || ''),
      password: String(password || ''),
    });
    setSessionCookie(res, sessionToken);
    res.json({ customer });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Email atau kata sandi salah.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  await logoutSession(req);
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ============================================================================
// API: Multi-Role Staff Panel (Super Admin, Admin, Kasir, Pimpinan)
// ============================================================================
const VALID_STAFF_ROLES: StaffRole[] = ['super_admin', 'admin', 'kasir', 'pimpinan'];

app.get('/api/admin/me', (req, res) => {
  const staff = getAuthenticatedStaff(req);
  res.json({
    staff,
    isAdmin: Boolean(staff),
  });
});

app.post('/api/admin/login', (req, res) => {
  const body = (req.body || {}) as { email?: string; password?: string; passcode?: string };
  try {
    const staff = loginStaff(
      String(body.email || ''),
      String(body.password || body.passcode || ''),
      res
    );
    res.json({ staff, isAdmin: true });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Email atau kata sandi salah.' });
  }
});

app.post('/api/admin/logout', (req, res) => {
  clearAdminSession(req, res);
  res.json({ ok: true });
});

// --- Kategori Sistem Tubuh (super_admin, admin) ---
app.post('/api/admin/categories', async (req, res) => {
  if (!hasStaffRole(req, ['super_admin', 'admin'])) {
    res.status(403).json({ error: 'Akses ditolak. Hanya Super Admin atau Admin yang dapat menambah kategori.' });
    return;
  }

  const body = (req.body || {}) as Partial<CreateCategoryInput>;
  try {
    const result = await db.createCategory({
      name: String(body.name || ''),
      slug: body.slug ? String(body.slug) : undefined,
      shortDesc: String(body.shortDesc || ''),
      description: String(body.description || ''),
      colorTheme: body.colorTheme || 'emerald',
    });
    broadcastRealtimeEvent('categories_updated');
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menambah kategori.' });
  }
});

app.delete('/api/admin/categories/:slug', async (req, res) => {
  if (!hasStaffRole(req, ['super_admin', 'admin'])) {
    res.status(403).json({ error: 'Akses ditolak.' });
    return;
  }
  const result = await db.deleteCategory(req.params.slug);
  broadcastRealtimeEvent('categories_updated');
  res.json(result);
});

// --- Produk Etalase (super_admin, admin) ---
function validateProductBody(body: Partial<CreateProductInput>) {
  const name = String(body.name || '').trim();
  const shortBenefit = String(body.shortBenefit || '').trim();
  const description = String(body.description || '').trim();
  const category = String(body.category || '').trim();
  const price = Number(body.price);
  const stock = Number(body.stock);

  if (name.length < 3) throw new Error('Nama produk minimal 3 karakter.');
  if (!category) throw new Error('Kategori sistem tubuh wajib dipilih.');
  if (!shortBenefit) throw new Error('Manfaat singkat produk wajib diisi.');
  if (!description) throw new Error('Deskripsi produk wajib diisi.');
  if (!Number.isFinite(price) || price < 1000) {
    throw new Error('Harga produk harus minimal Rp 1.000.');
  }
  if (!Number.isFinite(stock) || stock < 0) {
    throw new Error('Stok produk tidak boleh negatif.');
  }

  const composition = Array.isArray(body.composition)
    ? body.composition.map((c) => String(c).trim()).filter(Boolean)
    : [];

  const variants = Array.isArray(body.variants)
    ? body.variants
        .filter((v) => v && String(v.label || '').trim().length > 0)
        .map((v) => ({
          label: String(v.label).trim(),
          price: Math.max(1000, Math.round(Number(v.price) || price)),
          stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
        }))
    : undefined;

  return {
    name,
    brand: String(body.brand || '').trim(),
    category,
    shortBenefit,
    description,
    price,
    stock,
    packageSize: String(body.packageSize || '').trim(),
    registrationNumber: String(body.registrationNumber || '').trim(),
    image: String(body.image || '').trim(),
    composition,
    usageInstruction: String(body.usageInstruction || '').trim(),
    warnings: String(body.warnings || '').trim(),
    storage: String(body.storage || '').trim(),
    batchCode: String(body.batchCode || '').trim(),
    expiryDate: String(body.expiryDate || '').trim(),
    variants: variants && variants.length > 0 ? variants : undefined,
  } satisfies CreateProductInput;
}

app.post('/api/admin/products', async (req, res) => {
  if (!hasStaffRole(req, ['super_admin', 'admin'])) {
    res.status(403).json({ error: 'Akses ditolak. Hanya Super Admin atau Admin yang dapat menambah produk.' });
    return;
  }

  try {
    const payload = validateProductBody((req.body || {}) as Partial<CreateProductInput>);
    const result = await db.createProduct(payload);
    broadcastRealtimeEvent('products_updated', { action: 'create', productId: result.product.id });
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menambahkan produk ke etalase.' });
  }
});

app.put('/api/admin/products/:id', async (req, res) => {
  if (!hasStaffRole(req, ['super_admin', 'admin'])) {
    res.status(403).json({ error: 'Akses ditolak. Hanya Super Admin atau Admin yang dapat mengubah produk.' });
    return;
  }

  const productId = Number(req.params.id);
  if (!Number.isFinite(productId)) {
    res.status(400).json({ error: 'ID produk tidak valid.' });
    return;
  }

  try {
    const payload = validateProductBody((req.body || {}) as Partial<CreateProductInput>);
    const result = await db.updateProduct(productId, payload);
    if (!result) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }
    broadcastRealtimeEvent('products_updated', {
      action: 'update',
      productId,
      product: result.product,
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal memperbarui produk.' });
  }
});

app.patch('/api/admin/products/:id', async (req, res) => {
  if (!hasStaffRole(req, ['super_admin', 'admin'])) {
    res.status(403).json({ error: 'Akses ditolak.' });
    return;
  }

  const productId = Number(req.params.id);
  const { stock, price } = (req.body || {}) as { stock?: number; price?: number };
  if (!Number.isFinite(productId)) {
    res.status(400).json({ error: 'ID produk tidak valid.' });
    return;
  }

  const updated = await db.updateProductStock(
    productId,
    Number(stock ?? 0),
    price !== undefined ? Number(price) : undefined
  );
  if (!updated) {
    res.status(404).json({ error: 'Produk tidak ditemukan.' });
    return;
  }
  broadcastRealtimeEvent('products_updated', {
    action: 'stock',
    productId,
    product: updated.product,
  });
  res.json(updated);
});

app.delete('/api/admin/products/:id', async (req, res) => {
  if (!hasStaffRole(req, ['super_admin', 'admin'])) {
    res.status(403).json({ error: 'Akses ditolak.' });
    return;
  }

  const productId = Number(req.params.id);
  if (!Number.isFinite(productId)) {
    res.status(400).json({ error: 'ID produk tidak valid.' });
    return;
  }

  const result = await db.deleteProduct(productId);
  broadcastRealtimeEvent('products_updated', { action: 'delete', productId });
  res.json(result);
});

// --- Follow Up & Monitoring Transaksi (GET: super_admin, kasir, pimpinan | PATCH: super_admin, kasir) ---
app.get('/api/admin/orders', async (req, res) => {
  if (!hasStaffRole(req, ['super_admin', 'kasir', 'pimpinan'])) {
    res.status(403).json({
      error: 'Akses ditolak. Hanya Super Admin, Kasir, atau Pimpinan yang dapat melihat transaksi.',
    });
    return;
  }
  try {
    const orders = await db.listOrders();
    res.json({ orders });
  } catch {
    res.status(500).json({ error: 'Gagal memuat daftar transaksi.' });
  }
});

app.patch('/api/admin/orders/:orderNumber/followup', async (req, res) => {
  const actor = hasStaffRole(req, ['super_admin', 'kasir']);
  if (!actor) {
    res.status(403).json({ error: 'Akses ditolak. Hanya Super Admin atau Kasir yang dapat follow up transaksi.' });
    return;
  }

  const body = (req.body || {}) as {
    status?: OrderStatus;
    paymentStatus?: PaymentStatus;
    courierName?: string;
    awbNumber?: string;
    note?: string;
  };

  const updated = await db.followUpOrder(req.params.orderNumber, {
    ...body,
    actorName: `${actor.name} (${actor.role === 'super_admin' ? 'Super Admin' : 'Kasir'})`,
  });
  if (!updated) {
    res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    return;
  }
  const orders = await db.listOrders();
  broadcastRealtimeEvent('orders_updated', { orderNumber: updated.orderNumber });
  res.json({ order: updated, orders });
});

// --- Manajemen Role User (super_admin ONLY) ---
app.get('/api/admin/staff', (req, res) => {
  if (!hasStaffRole(req, ['super_admin'])) {
    res.status(403).json({ error: 'Akses ditolak. Fitur manajemen role khusus Super Admin.' });
    return;
  }
  res.json({ staffList: listStaffUsers() });
});

app.post('/api/admin/staff', (req, res) => {
  if (!hasStaffRole(req, ['super_admin'])) {
    res.status(403).json({ error: 'Akses ditolak. Fitur manajemen role khusus Super Admin.' });
    return;
  }
  const body = (req.body || {}) as {
    name?: string;
    email?: string;
    role?: StaffRole;
    password?: string;
  };
  if (!body.role || !VALID_STAFF_ROLES.includes(body.role)) {
    res.status(400).json({ error: 'Role staff tidak valid.' });
    return;
  }
  try {
    const created = createStaffUser({
      name: String(body.name || ''),
      email: String(body.email || ''),
      role: body.role,
      password: String(body.password || ''),
    });
    res.status(201).json({ staff: created, staffList: listStaffUsers() });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menambah user staff.' });
  }
});

app.patch('/api/admin/staff/:id', (req, res) => {
  if (!hasStaffRole(req, ['super_admin'])) {
    res.status(403).json({ error: 'Akses ditolak. Fitur manajemen role khusus Super Admin.' });
    return;
  }
  const body = (req.body || {}) as {
    name?: string;
    role?: StaffRole;
    active?: boolean;
    password?: string;
  };
  if (body.role && !VALID_STAFF_ROLES.includes(body.role)) {
    res.status(400).json({ error: 'Role staff tidak valid.' });
    return;
  }
  const updated = updateStaffUser(req.params.id, body);
  if (!updated) {
    res.status(404).json({ error: 'User staff tidak ditemukan.' });
    return;
  }
  res.json({ staff: updated, staffList: listStaffUsers() });
});

app.delete('/api/admin/staff/:id', (req, res) => {
  const actor = hasStaffRole(req, ['super_admin']);
  if (!actor) {
    res.status(403).json({ error: 'Akses ditolak. Fitur manajemen role khusus Super Admin.' });
    return;
  }
  try {
    deleteStaffUser(req.params.id, actor.id);
    res.json({ ok: true, staffList: listStaffUsers() });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Gagal menghapus user staff.' });
  }
});

// --- Report, Analisis Transaksi & Saran Marketing (super_admin, pimpinan) ---
app.get('/api/admin/reports', async (req, res) => {
  if (!hasStaffRole(req, ['super_admin', 'pimpinan'])) {
    res.status(403).json({ error: 'Akses ditolak. Laporan khusus Pimpinan & Super Admin.' });
    return;
  }
  try {
    const report = await db.getSalesAnalytics();
    res.json({ report });
  } catch {
    res.status(500).json({ error: 'Gagal memuat laporan & analisis transaksi.' });
  }
});

app.post('/api/admin/reports/ai-insights', async (req, res) => {
  if (!hasStaffRole(req, ['super_admin', 'pimpinan'])) {
    res.status(403).json({ error: 'Akses ditolak. Analisis AI khusus Pimpinan & Super Admin.' });
    return;
  }
  try {
    const report = await db.getSalesAnalytics();
    const insights = await generateMarketingInsights(report);
    res.json({ insights });
  } catch (err: any) {
    console.error('[Admin AI Insights] Error:', err);
    res.status(500).json({
      error: 'Gagal menghasilkan analisis AI marketing saat ini. Silakan coba lagi.',
    });
  }
});

// ============================================================================
// API: AI Thabib Assistant (Auth-protected, 5 msg / 12h Quota, SSE Streaming)
// ============================================================================
app.get('/api/thabib/quota', async (req, res) => {
  const customer = await getAuthenticatedCustomer(req);
  if (!customer) {
    res.status(401).json({
      error: 'Silakan masuk ke akun Anda terlebih dahulu untuk menggunakan AI Thabib Assistant.',
      requiresAuth: true,
    });
    return;
  }

  try {
    const quota = await getThabibQuota(customer.id);
    res.json({ quota, aiConfigured: isGeminiConfigured() });
  } catch {
    res.status(500).json({ error: 'Gagal memuat informasi kuota chat.' });
  }
});

app.post('/api/thabib/chat', async (req, res) => {
  const customer = await getAuthenticatedCustomer(req);
  if (!customer) {
    res.status(401).json({
      error: 'Silakan masuk ke akun Anda terlebih dahulu untuk menggunakan AI Thabib Assistant.',
      requiresAuth: true,
    });
    return;
  }

  const body = (req.body || {}) as {
    message?: string;
    history?: ChatHistoryTurn[];
    cartItems?: CartContextItem[];
  };

  const message = String(body.message || '').trim();
  if (!message) {
    res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
    return;
  }
  if (message.length > 1000) {
    res.status(400).json({ error: 'Pesan terlalu panjang. Maksimal 1.000 karakter.' });
    return;
  }

  // Enforce backend-only 5 messages / 12 hours quota
  const quotaCheck = await consumeThabibQuota(customer.id);
  if (!quotaCheck.allowed) {
    res.status(429).json({
      error:
        'Batas konsultasi Anda telah tercapai (5/5 pesan dalam 12 jam). Kuota akan otomatis direset setelah periode 12 jam berakhir.',
      quota: quotaCheck.quota,
    });
    return;
  }

  const safeHistory: ChatHistoryTurn[] = Array.isArray(body.history)
    ? body.history
        .filter(
          (h) =>
            h &&
            (h.role === 'user' || h.role === 'assistant') &&
            typeof h.content === 'string' &&
            h.content.trim().length > 0
        )
        .slice(-10)
        .map((h) => ({
          role: h.role,
          content: h.content.slice(0, 1200),
        }))
    : [];

  const safeCartItems: CartContextItem[] = Array.isArray(body.cartItems)
    ? body.cartItems
        .filter((it) => it && typeof it.name === 'string' && Number(it.qty) > 0)
        .slice(0, 20)
        .map((it) => ({
          productId: Number(it.productId) || 0,
          name: String(it.name).slice(0, 120),
          variantLabel: it.variantLabel ? String(it.variantLabel).slice(0, 80) : undefined,
          qty: Math.max(1, Math.floor(Number(it.qty))),
        }))
    : [];

  // Switch to Server-Sent Events for real-time streaming response
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  sendEvent({ type: 'meta', quota: quotaCheck.quota });

  let rawReply = '';
  try {
    const products = await db.getProducts();
    const stream = streamThabibResponse({
      customerName: customer.name,
      message,
      history: safeHistory,
      products,
      cartItems: safeCartItems,
    });

    for await (const chunk of stream) {
      rawReply += chunk;
      const cleanSoFar = sanitizePlainChatOutput(rawReply);
      sendEvent({ type: 'update', content: cleanSoFar });
    }

    const finalClean = sanitizePlainChatOutput(rawReply).trim();
    if (!finalClean) {
      throw new Error('Asisten tidak menghasilkan jawaban. Silakan coba lagi.');
    }

    const recommendedProductIds = extractRecommendedProductIds(finalClean, products);
    sendEvent({
      type: 'done',
      content: finalClean,
      recommendedProductIds,
      quota: quotaCheck.quota,
    });
    res.end();
  } catch (err: any) {
    console.error('[AI Thabib] Streaming error:', err);
    let latestQuota = quotaCheck.quota;
    // Refund quota if AI failed before producing any usable text
    if (!rawReply.trim()) {
      latestQuota = await refundThabibQuota(customer.id);
    }
    const rawMsg = typeof err?.message === 'string' ? err.message : '';
    const isConfigErr = rawMsg.includes('GEMINI_API_KEY') || rawMsg.includes('belum dikonfigurasi');
    const isQuotaOrRate =
      rawMsg.includes('429') || rawMsg.toLowerCase().includes('resource_exhausted');
    const errMsg = isConfigErr
      ? rawMsg
      : isQuotaOrRate
      ? 'Layanan AI sedang sibuk. Mohon tunggu beberapa detik lalu tekan Coba Lagi.'
      : 'Maaf, terjadi gangguan saat menghubungi AI Thabib Assistant. Kuota pesan Anda tidak terpotong, silakan tekan Coba Lagi.';
    sendEvent({
      type: 'error',
      error: errMsg,
      quota: latestQuota,
    });
    res.end();
  }
});

async function startServer() {
  const isDbReady = db.isConfigured;
  console.log(`[Database] Mode: ${isDbReady ? 'Supabase Persistent PostgreSQL' : 'In-Memory Fallback'}`);
  if (!isDbReady) {
    console.log('[Database] Untuk menghubungkan ke Supabase, masukkan SUPABASE_URL & SUPABASE_ANON_KEY di file .env');
  }
  console.log(
    `[AI Thabib] Gemini API: ${isGeminiConfigured() ? 'Terhubung (GEMINI_API_KEY aktif)' : 'Belum dikonfigurasi (isi GEMINI_API_KEY di .env)'}`
  );

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(process.env.DISABLE_HMR === 'true'
          ? { hmr: false }
          : { ws: { server: httpServer } }),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HerbalStore server siap digunakan di http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
