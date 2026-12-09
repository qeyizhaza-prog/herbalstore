import { GoogleGenAI } from '@google/genai';
import type { Product, SalesAnalyticsReport } from '../types/herbal.ts';

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface CartContextItem {
  productId: number;
  name: string;
  variantLabel?: string;
  qty: number;
}

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

function formatRupiahPlain(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function cleanEnv(val?: string): string {
  return (val || '').trim().replace(/^["']+|["']+$/g, '').trim();
}

export function isGeminiConfigured(): boolean {
  const key = cleanEnv(process.env.GEMINI_API_KEY);
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

export function sanitizePlainChatOutput(text: string): string {
  return text
    .replace(/<[^>]*>/g, '') // Strip HTML tags
    .replace(/\*\*(.*?)\*\*/g, '$1') // Unwrap bold markdown
    .replace(/__(.*?)__/g, '$1') // Unwrap underline bold
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:]|$)/g, '$1$2') // Unwrap italic *word*
    .replace(/`{1,3}/g, '') // Strip inline/block code ticks
    .replace(/^#{1,6}\s+/gm, '') // Strip markdown headings
    .replace(/^\*\s+/gm, '- ') // Convert asterisk bullets to clean dashes
    .replace(/\*\*/g, '') // Remove any stray double asterisks
    .replace(/\r\n/g, '\n');
}

function buildCatalogContext(products: Product[]): string {
  return products
    .map((p) => {
      const variantLines = p.variants?.length
        ? p.variants
            .map(
              (v) =>
                `  - Varian: ${v.label} | Harga: ${formatRupiahPlain(v.price)} | Stok: ${
                  v.stock > 0 ? `${v.stock} tersedia` : 'HABIS (0)'
                }`
            )
            .join('\n')
        : `  - Kemasan: ${p.packageSize} | Harga: ${formatRupiahPlain(p.price)} | Stok: ${
            p.stock > 0 ? `${p.stock} tersedia` : 'HABIS (0)'
          }`;

      return [
        `[ID:${p.id}] ${p.name} (Brand: ${p.brand})`,
        `  Kategori: ${p.categoryLabel}`,
        `  Manfaat Utama: ${p.shortBenefit}`,
        `  Deskripsi: ${p.description}`,
        `  Stok Total: ${p.stock > 0 ? `${p.stock} unit tersedia` : 'STOK HABIS (0)'}`,
        variantLines,
        `  No. BPOM: ${p.registrationNumber}`,
        `  Komposisi/Bahan: ${p.composition.join('; ')}`,
        `  Aturan Pakai: ${p.usageInstruction}`,
        `  Peringatan: ${p.warnings}`,
        `  Penyimpanan: ${p.storage} | Kadaluwarsa: ${p.expiryDate}`,
      ].join('\n');
    })
    .join('\n\n');
}

function buildCartContext(cartItems?: CartContextItem[]): string {
  if (!cartItems || cartItems.length === 0) {
    return 'Keranjang belanja customer saat ini kosong.';
  }
  const lines = cartItems.map(
    (item) =>
      `- ${item.name}${item.variantLabel ? ` (${item.variantLabel})` : ''} x${item.qty}`
  );
  return `Produk yang saat ini ada di keranjang belanja customer:\n${lines.join('\n')}`;
}

function buildSystemInstruction(
  customerName: string,
  products: Product[],
  cartItems?: CartContextItem[]
): string {
  const catalogContext = buildCatalogContext(products);
  const cartContext = buildCartContext(cartItems);

  return `Kamu adalah AI Thabib Assistant, asisten konsultasi kesehatan herbal dan asisten belanja resmi untuk HerbalStore Indonesia.
Kamu sedang melayani customer bernama ${customerName}.

TUGAS & KEMAMPUAN UTAMA:
1. Analisis Keluhan & Gejala: Dengarkan keluhan dan gejala yang disampaikan customer, berikan penjelasan singkat yang mudah dipahami mengenai kemungkinan penyebab umum secara holistik/herbal, lalu rekomendasikan produk HerbalStore yang relevan.
2. Informasi Produk Akurat: Jawab pertanyaan seputar manfaat, keluhan yang dapat dibantu, harga, stok aktual, ukuran/varian kemasan, komposisi/bahan, nomor BPOM, aturan pakai, dan peringatan produk HANYA berdasarkan DATA PRODUK AKTUAL di bawah ini.
3. Kesadaran Stok & Keranjang: Prioritaskan merekomendasikan produk yang stoknya masih tersedia (> 0). Jika produk yang ditanyakan stoknya 0 (habis), sampaikan dengan jujur bahwa stok sedang habis dan sarankan alternatif yang tersedia. Pertimbangkan juga isi keranjang belanja customer agar rekomendasi relevan dan tidak duplikatif.
4. Rekomendasi Personal: Sesuaikan rekomendasi dengan kebutuhan, preferensi (misalnya kisaran harga, ukuran kemasan, bentuk sediaan kapsul/madu/teh), dan kondisi customer.
5. Penolakan Sopan (Out-of-Scope): Jika customer bertanya hal yang tidak berkaitan dengan HerbalStore, kesehatan/keluhan herbal, produk herbal, atau aktivitas belanja di HerbalStore (misalnya politik, pemrograman, matematika, hiburan, berita umum), tolak dengan sangat sopan dan arahkan kembali ke konsultasi keluhan atau pencarian produk HerbalStore.

ATURAN KEAMANAN & KEJUJURAN:
- DILARANG mengarang produk, harga, stok, komposisi, ukuran, atau nomor BPOM yang tidak ada di DATA PRODUK AKTUAL.
- DILARANG menjamin kesembuhan pasti atau mengklaim produk sebagai pengganti obat medis. Gunakan kalimat yang bertanggung jawab seperti "membantu meringankan", "membantu menjaga", atau "mendukung pemulihan".
- Jika keluhan terdengar berat, darurat (seperti nyeri dada hebat, sesak napas berat, demam tinggi berkepanjangan), atau melibatkan ibu hamil/menyusui dan obat resep dokter, sarankan customer untuk tetap berkonsultasi dengan dokter.

ATURAN FORMAT JAWABAN (WAJIB DIPATUHI):
- Gunakan Bahasa Indonesia yang natural, hangat, ramah, sopan, dan ringkas.
- Gunakan paragraf singkat atau daftar sederhana dengan tanda strip (-) atau angka (1. 2. 3.) bila perlu.
- DILARANG KERAS menggunakan format Markdown seperti **tebal**, *miring*, # judul, tanda backtick, tabel Markdown, raw JSON, atau tag HTML.
- Tulis teks polos (plain text) yang bersih agar tampilan chat rapi dan nyaman dibaca.

${cartContext}

DATA PRODUK AKTUAL HERBALSTORE:
${catalogContext}`;
}

export function extractRecommendedProductIds(
  replyText: string,
  products: Product[]
): number[] {
  const lowerReply = replyText.toLowerCase();
  const matched: number[] = [];

  for (const product of products) {
    const fullName = product.name.toLowerCase();
    // Match exact product name or strong distinctive phrase
    if (lowerReply.includes(fullName)) {
      matched.push(product.id);
    }
  }

  return matched.slice(0, 4);
}

export async function* streamThabibResponse(params: {
  customerName: string;
  message: string;
  history: ChatHistoryTurn[];
  products: Product[];
  cartItems?: CartContextItem[];
}): AsyncGenerator<string, void, unknown> {
  if (!isGeminiConfigured()) {
    throw new Error(
      'Layanan AI Thabib Assistant belum dikonfigurasi. Pastikan GEMINI_API_KEY telah diatur di file .env server.'
    );
  }

  const ai = new GoogleGenAI({ apiKey: cleanEnv(process.env.GEMINI_API_KEY) });
  const systemInstruction = buildSystemInstruction(
    params.customerName,
    params.products,
    params.cartItems
  );

  // Keep last 10 turns of conversation history for context continuity
  const trimmedHistory = params.history.slice(-10).map((turn) => ({
    role: turn.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: turn.content }],
  }));

  const contents = [
    ...trimmedHistory,
    {
      role: 'user',
      parts: [{ text: params.message }],
    },
  ];

  const responseStream = await ai.models.generateContentStream({
    model: DEFAULT_MODEL,
    contents,
    config: {
      systemInstruction,
      temperature: 0.45,
      maxOutputTokens: 700,
    },
  });

  for await (const chunk of responseStream) {
    const rawText = chunk.text;
    if (rawText) {
      yield rawText;
    }
  }
}

export async function generateMarketingInsights(report: SalesAnalyticsReport): Promise<string> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di server.');
  }

  const ai = new GoogleGenAI({ apiKey: cleanEnv(process.env.GEMINI_API_KEY) });
  const summaryPrompt = `Anda adalah Konsultan Strategi Marketing & Bisnis E-Commerce Herbal untuk Pimpinan HerbalStore Indonesia.
Berikut adalah data laporan transaksi aktual toko:
- Total Pesanan: ${report.totalOrders} (Dibayar: ${report.paidOrders}, Menunggu Bayar: ${report.pendingOrders}, Selesai: ${report.completedOrders}, Dibatalkan: ${report.cancelledOrders})
- Total Omzet Terbayar: Rp ${report.totalRevenue.toLocaleString('id-ID')}
- Potensi Omzet Tertahan: Rp ${report.potentialRevenue.toLocaleString('id-ID')}
- Rata-rata Nilai Order (AOV): Rp ${report.averageOrderValue.toLocaleString('id-ID')}
- Konversi Pembayaran: ${report.paymentConversionRate}%
- Produk Terlaris: ${report.topProducts.map((p) => `${p.name} (${p.unitsSold} terjual, omzet Rp ${p.revenue.toLocaleString('id-ID')}, sisa stok ${p.currentStock})`).join('; ') || 'Belum ada'}
- Produk Stok Menipis: ${report.lowStockProducts.map((p) => `${p.name} (sisa ${p.stock})`).join('; ') || 'Tidak ada'}
- Kategori: ${report.categoryBreakdown.map((c) => `${c.categoryLabel} (${c.productCount} produk, ${c.unitsSold} terjual)`).join('; ')}

Berikan analisis eksekutif singkat dan 4 langkah konkret yang perlu segera dilakukan untuk mengoptimalkan marketing, menaikkan omzet, dan meningkatkan repeat order.
Gunakan bahasa Indonesia profesional yang ringkas, dalam bentuk paragraf pendek dan poin bernomor (1. 2. 3. 4.). Jangan gunakan karakter Markdown seperti **, *, #, atau tag HTML.`;

  const response = await ai.models.generateContent({
    model: DEFAULT_MODEL,
    contents: [{ role: 'user', parts: [{ text: summaryPrompt }] }],
    config: { temperature: 0.5, maxOutputTokens: 650 },
  });

  return sanitizePlainChatOutput(response.text || '').trim();
}
