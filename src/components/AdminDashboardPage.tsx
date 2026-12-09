import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Minus,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { CATEGORIES } from '../data/catalog.ts';
import type { CategorySlug, Product } from '../types/herbal.ts';
import { formatRupiah } from '../utils/format.ts';

interface AdminDashboardPageProps {
  products: Product[];
  onProductsUpdated: (products: Product[]) => void;
  onOpenProduct: (product: Product) => void;
  onBackHome: () => void;
  onShowToast: (msg: string) => void;
}

interface VariantDraft {
  label: string;
  price: string;
  stock: string;
}

const INITIAL_FORM = {
  name: '',
  brand: 'HerbalStore Nusantara',
  category: 'pencernaan' as CategorySlug,
  shortBenefit: '',
  description: '',
  price: '85000',
  stock: '20',
  packageSize: '60 Kapsul',
  registrationNumber: 'BPOM TR243300101',
  image: '',
  compositionText: '',
  usageInstruction: 'Dewasa: 2 kali sehari 1–2 kapsul setelah makan dengan air hangat.',
  warnings:
    'Konsultasikan dengan dokter apabila sedang hamil, menyusui, atau mengonsumsi obat resep.',
  storage: 'Simpan di tempat sejuk dan kering (di bawah 30°C), terlindung dari sinar matahari.',
  batchCode: '',
  expiryDate: 'Desember 2028',
};

export function AdminDashboardPage({
  products,
  onProductsUpdated,
  onOpenProduct,
  onBackHome,
  onShowToast,
}: AdminDashboardPageProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isDefaultPasscode, setIsDefaultPasscode] = useState(false);

  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'add' | 'list'>('add');
  const [form, setForm] = useState(INITIAL_FORM);
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const [listFilter, setListFilter] = useState('');
  const [busyProductId, setBusyProductId] = useState<number | null>(null);

  useEffect(() => {
    fetch('/api/admin/me', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { isAdmin?: boolean; isDefaultPasscode?: boolean } | null) => {
        setIsAdmin(Boolean(data?.isAdmin));
        setIsDefaultPasscode(Boolean(data?.isDefaultPasscode));
      })
      .catch(() => {
        setIsAdmin(false);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json()) as { isAdmin?: boolean; error?: string };
      if (!res.ok || !data.isAdmin) {
        setAuthError(data.error || 'Kata sandi admin tidak valid.');
        return;
      }
      setIsAdmin(true);
      setPasscode('');
      onShowToast('Mode Admin aktif. Anda dapat mengelola etalase produk.');
    } catch {
      setAuthError('Gagal terhubung ke server.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Ignore network errors
    }
    setIsAdmin(false);
    onShowToast('Keluar dari Mode Admin.');
  };

  const handleAddVariant = () => {
    setVariants((prev) => [
      ...prev,
      { label: '', price: form.price || '85000', stock: '10' },
    ]);
  };

  const handleRemoveVariant = (idx: number) => {
    setVariants((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmitProduct = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormNotice(null);
    setSubmitting(true);

    try {
      const composition = form.compositionText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const cleanedVariants = variants
        .filter((v) => v.label.trim().length > 0)
        .map((v) => ({
          label: v.label.trim(),
          price: Number(v.price) || Number(form.price) || 0,
          stock: Number(v.stock) || 0,
        }));

      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          name: form.name,
          brand: form.brand,
          category: form.category,
          shortBenefit: form.shortBenefit,
          description: form.description,
          price: Number(form.price),
          stock: Number(form.stock),
          packageSize: form.packageSize,
          registrationNumber: form.registrationNumber,
          image: form.image,
          composition,
          usageInstruction: form.usageInstruction,
          warnings: form.warnings,
          storage: form.storage,
          batchCode: form.batchCode,
          expiryDate: form.expiryDate,
          variants: cleanedVariants.length > 0 ? cleanedVariants : undefined,
        }),
      });

      const data = (await res.json()) as {
        product?: Product;
        products?: Product[];
        warning?: string;
        error?: string;
      };

      if (res.status === 401) {
        setIsAdmin(false);
        setAuthError('Sesi admin berakhir. Silakan masuk kembali.');
        return;
      }

      if (!res.ok || !data.product) {
        setFormError(data.error || 'Gagal menambahkan produk ke etalase.');
        return;
      }

      if (data.products) {
        onProductsUpdated(data.products);
      }
      setForm(INITIAL_FORM);
      setVariants([]);
      if (data.warning) {
        setFormNotice(data.warning);
      }
      onShowToast(`Produk "${data.product.name}" berhasil ditambahkan ke etalase!`);
    } catch {
      setFormError('Tidak dapat terhubung ke server. Coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustStock = async (product: Product, delta: number) => {
    const nextStock = Math.max(0, product.stock + delta);
    setBusyProductId(product.id);
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ stock: nextStock }),
      });
      const data = (await res.json()) as { products?: Product[]; error?: string };
      if (res.ok && data.products) {
        onProductsUpdated(data.products);
      } else if (res.status === 401) {
        setIsAdmin(false);
      }
    } finally {
      setBusyProductId(null);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!window.confirm(`Hapus "${product.name}" dari etalase HerbalStore?`)) return;
    setBusyProductId(product.id);
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const data = (await res.json()) as { products?: Product[] };
      if (res.ok && data.products) {
        onProductsUpdated(data.products);
        onShowToast(`"${product.name}" dihapus dari etalase.`);
      } else if (res.status === 401) {
        setIsAdmin(false);
      }
    } finally {
      setBusyProductId(null);
    }
  };

  if (checkingAuth) {
    return (
      <main className="flex-1 flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-herbal-600" />
      </main>
    );
  }

  // Admin Passcode Gate
  if (!isAdmin) {
    return (
      <main className="flex-1 py-12 sm:py-16 px-4 bg-gradient-to-b from-slate-100/70 via-surface-base to-surface-base">
        <div className="max-w-md mx-auto">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-herbal-700 mb-6"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Etalase Toko
          </button>

          <div className="bg-white rounded-3xl border border-surface-border shadow-xl shadow-slate-900/5 overflow-hidden">
            <div className="px-6 pt-7 pb-5 border-b border-slate-100 text-center">
              <div className="w-12 h-12 rounded-2xl bg-herbal-900 text-white flex items-center justify-center mx-auto mb-3.5">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-bold text-herbal-dark">Mode Admin HerbalStore</h1>
              <p className="text-sm text-slate-500 mt-1">
                Masukkan kata sandi admin untuk menambah dan mengelola etalase produk.
              </p>
            </div>

            <form onSubmit={handleAdminLogin} className="p-6 space-y-4">
              {authError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs sm:text-sm text-rose-700 font-medium"
                >
                  {authError}
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-passcode"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Kata Sandi Admin
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="admin-passcode"
                    type="password"
                    required
                    autoFocus
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Masukkan kata sandi admin"
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
                {isDefaultPasscode && (
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Mode dev aktif — kata sandi default: <code className="font-mono font-semibold">admin123</code> (dapat diubah lewat <code className="font-mono">ADMIN_PASSWORD</code> di .env).
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 px-4 rounded-xl bg-herbal-900 hover:bg-herbal-800 disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2"
              >
                {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                Masuk ke Panel Admin
              </button>
            </form>
          </div>
        </div>
      </main>
    );
  }

  const totalStock = products.reduce((sum, p) => sum + p.stock, 0);
  const lowStockCount = products.filter((p) => p.stock <= 5).length;
  const filteredProducts = products.filter((p) => {
    const q = listFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.categoryLabel.toLowerCase().includes(q)
    );
  });

  return (
    <main className="flex-1 py-8 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
      {/* Top Admin Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-herbal-900 text-herbal-100 text-[11px] font-semibold mb-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Mode Admin Aktif
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-herbal-dark tracking-tight">
            Kelola Etalase Produk
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Produk yang ditambahkan langsung tampil di katalog customer dan tersinkron ke AI Thabib Assistant.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onBackHome}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            Lihat Toko
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            Keluar Admin
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-surface-border p-4">
          <p className="text-xs font-medium text-slate-500">Total Produk Etalase</p>
          <p className="text-2xl font-bold text-herbal-dark mt-1 tabular-nums">{products.length}</p>
        </div>
        <div className="bg-white rounded-2xl border border-surface-border p-4">
          <p className="text-xs font-medium text-slate-500">Total Unit Stok</p>
          <p className="text-2xl font-bold text-herbal-700 mt-1 tabular-nums">{totalStock}</p>
        </div>
        <div className="bg-white rounded-2xl border border-surface-border p-4">
          <p className="text-xs font-medium text-slate-500">Stok Menipis (&le; 5)</p>
          <p className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">{lowStockCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-surface-border p-4">
          <p className="text-xs font-medium text-slate-500">Kategori Sistem Tubuh</p>
          <p className="text-2xl font-bold text-slate-800 mt-1 tabular-nums">{CATEGORIES.length}</p>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="inline-flex p-1 rounded-xl bg-slate-100 mb-6">
        <button
          type="button"
          onClick={() => setActiveTab('add')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
            activeTab === 'add'
              ? 'bg-white text-herbal-700 shadow-xs'
              : 'text-slate-600 hover:text-slate-800'
          }`}
        >
          <Plus className="w-4 h-4" />
          Tambah Produk Baru
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
            activeTab === 'list'
              ? 'bg-white text-herbal-700 shadow-xs'
              : 'text-slate-600 hover:text-slate-800'
          }`}
        >
          <Package className="w-4 h-4" />
          Daftar Etalase ({products.length})
        </button>
      </div>

      {/* Add Product Form */}
      {activeTab === 'add' && (
        <form
          onSubmit={handleSubmitProduct}
          className="bg-white rounded-3xl border border-surface-border shadow-xs p-5 sm:p-7 space-y-6"
        >
          {formError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 font-medium">
              {formError}
            </div>
          )}

          {formNotice && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs sm:text-sm text-amber-800 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{formNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left & Middle: Main Fields */}
            <div className="lg:col-span-2 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Produk *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Contoh: Kapsul Ekstrak Kunyit Putih Organik"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Brand / Produsen
                  </label>
                  <input
                    type="text"
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    placeholder="Contoh: Sari Tani Nusantara"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kategori Sistem Tubuh *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as CategorySlug })
                    }
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat.slug} value={cat.slug}>
                        {cat.name} ({cat.shortDesc})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Harga (Rp) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1000}
                    step={500}
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Stok Awal *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ukuran Kemasan
                  </label>
                  <input
                    type="text"
                    value={form.packageSize}
                    onChange={(e) => setForm({ ...form, packageSize: e.target.value })}
                    placeholder="60 Kapsul / 250 ml"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nomor BPOM
                  </label>
                  <input
                    type="text"
                    value={form.registrationNumber}
                    onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                    placeholder="BPOM TR243300101"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kadaluwarsa
                  </label>
                  <input
                    type="text"
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    placeholder="Desember 2028"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Manfaat Singkat *
                </label>
                <input
                  type="text"
                  required
                  value={form.shortBenefit}
                  onChange={(e) => setForm({ ...form, shortBenefit: e.target.value })}
                  placeholder="Contoh: Membantu meredakan rasa tidak nyaman di lambung & kembung"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Deskripsi Lengkap *
                </label>
                <textarea
                  rows={3}
                  required
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Jelaskan keunggulan ekstrak, proses pengolahan, dan kegunaan produk..."
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Komposisi / Bahan (1 bahan per baris)
                  </label>
                  <textarea
                    rows={3}
                    value={form.compositionText}
                    onChange={(e) => setForm({ ...form, compositionText: e.target.value })}
                    placeholder={'Curcuma zedoaria Rhizoma Extract 400 mg\nKapsul nabati HPMC halal'}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Aturan Pakai
                    </label>
                    <input
                      type="text"
                      value={form.usageInstruction}
                      onChange={(e) => setForm({ ...form, usageInstruction: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Peringatan Keamanan
                    </label>
                    <input
                      type="text"
                      value={form.warnings}
                      onChange={(e) => setForm({ ...form, warnings: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Image Preview & Optional Variants */}
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  URL Foto Produk
                </label>
                <input
                  type="url"
                  value={form.image}
                  onChange={(e) => setForm({ ...form, image: e.target.value })}
                  placeholder="https://... (kosongkan untuk gambar default)"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-herbal-600"
                />
                <div className="aspect-square rounded-xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center">
                  {form.image ? (
                    <img
                      src={form.image}
                      alt="Pratinjau produk"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4 text-slate-400">
                      <ImageIcon className="w-8 h-8 mx-auto mb-1.5 opacity-60" />
                      <p className="text-xs">Pratinjau gambar produk</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Optional Variants */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-herbal-600" />
                    Varian Kemasan (Opsional)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddVariant}
                    className="text-xs font-semibold text-herbal-700 hover:text-herbal-800 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah
                  </button>
                </div>

                {variants.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    Jika kosong, produk menggunakan harga &amp; stok utama di samping.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {variants.map((v, idx) => (
                      <div key={idx} className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="Label (mis. Botol 60 Kapsul)"
                            value={v.label}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, label: e.target.value } : it
                                )
                              )
                            }
                            className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveVariant(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            placeholder="Harga"
                            value={v.price}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, price: e.target.value } : it
                                )
                              )
                            }
                            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                          />
                          <input
                            type="number"
                            placeholder="Stok"
                            value={v.stock}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, stock: e.target.value } : it
                                )
                              )
                            }
                            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setForm(INITIAL_FORM);
                setVariants([]);
                setFormError(null);
                setFormNotice(null);
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold"
            >
              Reset Form
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-xl bg-herbal-600 hover:bg-herbal-700 disabled:opacity-60 text-white text-sm font-semibold shadow-md shadow-herbal-600/20 flex items-center gap-2"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              Simpan &amp; Tampilkan di Etalase
            </button>
          </div>
        </form>
      )}

      {/* Existing Product List */}
      {activeTab === 'list' && (
        <div className="bg-white rounded-3xl border border-surface-border shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={listFilter}
                onChange={(e) => setListFilter(e.target.value)}
                placeholder="Cari produk berdasarkan nama, brand, atau kategori..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
              />
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('add')}
              className="px-4 py-2 rounded-xl bg-herbal-600 hover:bg-herbal-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Produk
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredProducts.map((prod) => {
              const isBusy = busyProductId === prod.id;
              return (
                <div
                  key={prod.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <img
                      src={prod.image}
                      alt={prod.name}
                      className="w-14 h-14 rounded-xl object-cover bg-slate-100 border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-slate-800 truncate">{prod.name}</h3>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-herbal-50 text-herbal-700 border border-herbal-200">
                          {prod.categoryLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {prod.brand} &bull; {prod.packageSize} &bull; {prod.registrationNumber}
                      </p>
                      <p className="text-xs font-bold text-herbal-700 mt-1">
                        {formatRupiah(prod.price)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="flex items-center gap-1.5 bg-slate-100 rounded-xl p-1">
                      <button
                        type="button"
                        disabled={isBusy || prod.stock <= 0}
                        onClick={() => handleAdjustStock(prod, -1)}
                        aria-label="Kurangi stok"
                        className="p-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 shadow-2xs"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="min-w-14 text-center text-xs font-bold text-slate-800 tabular-nums">
                        Stok: {prod.stock}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAdjustStock(prod, 1)}
                        aria-label="Tambah stok"
                        className="p-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 shadow-2xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenProduct(prod)}
                      title="Lihat di etalase"
                      className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-herbal-700 hover:bg-herbal-50"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeleteProduct(prod)}
                      title="Hapus produk"
                      className="p-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </main>
  );
}
