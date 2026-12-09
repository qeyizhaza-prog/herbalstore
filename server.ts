import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './src/services/db.ts';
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
import type { CheckoutFormData, OrderRecord } from './src/types/herbal.ts';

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

startServer();
