import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { BodyCategory, CategorySlug, Product, StaffRole, StaffUser } from '../types/herbal.ts';
import { formatRupiah } from '../utils/format.ts';
import { CategoryManagerTab } from './admin/CategoryManagerTab.tsx';
import { ExecutiveReportTab } from './admin/ExecutiveReportTab.tsx';
import { OrderFollowUpTab } from './admin/OrderFollowUpTab.tsx';
import { RoleManagementTab } from './admin/RoleManagementTab.tsx';

interface AdminDashboardPageProps {
  products: Product[];
  categories: BodyCategory[];
  realtimeConnected?: boolean;
  realtimeSyncTick?: number;
  lastSyncedAt?: string | null;
  onProductsUpdated: (products: Product[]) => void;
  onCategoriesUpdated: (categories: BodyCategory[]) => void;
  onOpenProduct: (product: Product) => void;
  onBackHome: () => void;
  onShowToast: (msg: string) => void;
}

interface VariantDraft {
  label: string;
  price: string;
  stock: string;
}

type AdminTab = 'list' | 'form' | 'categories' | 'orders' | 'roles' | 'reports';

const ROLE_LABELS: Record<StaffRole, { title: string; badgeClass: string; subtitle: string }> = {
  super_admin: {
    title: 'Super Admin (Full Akses)',
    badgeClass: 'bg-herbal-900 text-emerald-300',
    subtitle: 'Akses penuh: etalase produk, kategori, follow up transaksi, manajemen role, & report eksekutif.',
  },
  admin: {
    title: 'Admin Etalase',
    badgeClass: 'bg-emerald-700 text-white',
    subtitle: 'Kelola etalase produk, update stok & detail produk, serta entri kategori sistem tubuh.',
  },
  kasir: {
    title: 'Kasir Operasional',
    badgeClass: 'bg-sky-700 text-white',
    subtitle: 'Follow up transaksi masuk, verifikasi pembayaran, dan pembaruan status pengiriman.',
  },
  pimpinan: {
    title: 'Pimpinan',
    badgeClass: 'bg-indigo-700 text-white',
    subtitle: 'Laporan transaksi, monitoring proses pesanan realtime, analisis performa, & saran marketing.',
  },
};

const QUICK_DEMO_ROLES: Array<{
  roleLabel: string;
  email: string;
  password: string;
}> = [
  { roleLabel: 'Super Admin', email: 'superadmin@herbalstore.id', password: 'super123' },
  { roleLabel: 'Admin Etalase', email: 'admin@herbalstore.id', password: 'admin123' },
  { roleLabel: 'Kasir', email: 'kasir@herbalstore.id', password: 'kasir123' },
  { roleLabel: 'Pimpinan', email: 'pimpinan@herbalstore.id', password: 'pimpinan123' },
];

function getDefaultTabForRole(role: StaffRole): AdminTab {
  if (role === 'kasir') return 'orders';
  if (role === 'pimpinan') return 'reports';
  return 'list';
}

function getAllowedTabsForRole(role: StaffRole): AdminTab[] {
  if (role === 'super_admin') return ['list', 'form', 'categories', 'orders', 'roles', 'reports'];
  if (role === 'admin') return ['list', 'form', 'categories'];
  if (role === 'kasir') return ['orders'];
  return ['reports', 'orders'];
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
  categories,
  realtimeConnected = false,
  realtimeSyncTick = 0,
  lastSyncedAt = null,
  onProductsUpdated,
  onCategoriesUpdated,
  onOpenProduct,
  onBackHome,
  onShowToast,
}: AdminDashboardPageProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [staff, setStaff] = useState<StaffUser | null>(null);

  const [loginEmail, setLoginEmail] = useState('superadmin@herbalstore.id');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('list');
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const [listFilter, setListFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [busyProductId, setBusyProductId] = useState<number | null>(null);
  const [stockDrafts, setStockDrafts] = useState<Record<number, string>>({});

  useEffect(() => {
    fetch('/api/admin/me', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { staff?: StaffUser | null } | null) => {
        if (data?.staff) {
          setStaff(data.staff);
          setActiveTab(getDefaultTabForRole(data.staff.role));
        } else {
          setStaff(null);
        }
      })
      .catch(() => setStaff(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleStaffLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = (await res.json()) as { staff?: StaffUser; error?: string };
      if (!res.ok || !data.staff) {
        setAuthError(data.error || 'Email atau kata sandi salah.');
        return;
      }
      setStaff(data.staff);
      setActiveTab(getDefaultTabForRole(data.staff.role));
      setLoginPassword('');
      onShowToast(`Masuk sebagai ${data.staff.name} (${ROLE_LABELS[data.staff.role].title}).`);
    } catch {
      setAuthError('Gagal terhubung ke server.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleStaffLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Ignore network errors
    }
    setStaff(null);
    setEditingProductId(null);
    onShowToast('Keluar dari Mode Staff / Admin.');
  };

  const startCreateProduct = () => {
    setEditingProductId(null);
    setForm({
      ...INITIAL_FORM,
      category: categories[0]?.slug || 'pencernaan',
    });
    setVariants([]);
    setFormError(null);
    setFormNotice(null);
    setActiveTab('form');
  };

  const startEditProduct = (prod: Product) => {
    setEditingProductId(prod.id);
    setForm({
      name: prod.name,
      brand: prod.brand,
      category: prod.category,
      shortBenefit: prod.shortBenefit,
      description: prod.description,
      price: String(prod.price),
      stock: String(prod.stock),
      packageSize: prod.packageSize,
      registrationNumber: prod.registrationNumber,
      image: prod.image,
      compositionText: prod.composition.join('\n'),
      usageInstruction: prod.usageInstruction,
      warnings: prod.warnings,
      storage: prod.storage,
      batchCode: prod.batchCode,
      expiryDate: prod.expiryDate,
    });
    setVariants(
      prod.variants
        ? prod.variants.map((v) => ({
            label: v.label,
            price: String(v.price),
            stock: String(v.stock),
          }))
        : []
    );
    setFormError(null);
    setFormNotice(null);
    setActiveTab('form');
  };

  const handleAddVariant = () => {
    setVariants((prev) => [...prev, { label: '', price: form.price || '85000', stock: '10' }]);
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

      const isEdit = editingProductId !== null;
      const endpoint = isEdit ? `/api/admin/products/${editingProductId}` : '/api/admin/products';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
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

      if (res.status === 401 || res.status === 403) {
        setFormError(data.error || 'Akses ditolak.');
        return;
      }

      if (!res.ok || !data.product) {
        setFormError(data.error || 'Gagal menyimpan data produk.');
        return;
      }

      // Merge ONLY the created/updated product so other products' stock is never touched or reset
      if (isEdit) {
        onProductsUpdated(
          products.map((p) => (p.id === data.product!.id ? data.product! : p))
        );
      } else {
        const exists = products.some((p) => p.id === data.product!.id);
        onProductsUpdated(
          exists
            ? products.map((p) => (p.id === data.product!.id ? data.product! : p))
            : [...products, data.product]
        );
      }
      setEditingProductId(null);
      setForm(INITIAL_FORM);
      setVariants([]);
      if (data.warning) {
        setFormNotice(data.warning);
      }
      onShowToast(
        isEdit
          ? `Produk "${data.product.name}" berhasil diperbarui!`
          : `Produk "${data.product.name}" berhasil ditambahkan ke etalase!`
      );
      setActiveTab('list');
    } catch {
      setFormError('Tidak dapat terhubung ke server. Coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetStock = async (product: Product, targetStock: number) => {
    const nextStock = Math.max(0, Math.floor(Number(targetStock) || 0));
    if (nextStock === product.stock) {
      setStockDrafts((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      return;
    }

    const previousProducts = products;
    // Optimistic realtime update so KPI & row stock reflect immediately
    onProductsUpdated(
      products.map((p) => (p.id === product.id ? { ...p, stock: nextStock } : p))
    );
    setStockDrafts((prev) => {
      const next = { ...prev };
      delete next[product.id];
      return next;
    });
    setBusyProductId(product.id);
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ stock: nextStock }),
      });
      const data = (await res.json()) as {
        product?: Product;
        products?: Product[];
        error?: string;
      };
      if (res.ok && data.product) {
        // Merge ONLY this single product so other products' stock is never altered
        onProductsUpdated(
          products.map((p) => (p.id === data.product!.id ? data.product! : p))
        );
        onShowToast(`Stok "${product.name}" diperbarui menjadi ${data.product.stock}.`);
      } else {
        onProductsUpdated(previousProducts);
        onShowToast(data.error || 'Gagal mengubah stok.');
      }
    } catch {
      onProductsUpdated(previousProducts);
      onShowToast('Gagal terhubung ke server.');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleAdjustStock = async (product: Product, delta: number) => {
    await handleSetStock(product, Math.max(0, product.stock + delta));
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
      if (res.ok) {
        onProductsUpdated(products.filter((p) => p.id !== product.id));
        onShowToast(`"${product.name}" dihapus dari etalase.`);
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

  // Multi-Role Staff Login Screen
  if (!staff) {
    return (
      <main className="flex-1 py-10 sm:py-16 px-4 bg-gradient-to-b from-slate-100/70 via-surface-base to-surface-base">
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
              <h1 className="text-xl font-bold text-herbal-dark">Portal Manajemen HerbalStore</h1>
              <p className="text-sm text-slate-500 mt-1">
                Masuk sesuai role Anda (Super Admin, Admin Etalase, Kasir, atau Pimpinan).
              </p>
            </div>

            <form onSubmit={handleStaffLogin} className="p-6 space-y-4">
              {authError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs sm:text-sm text-rose-700 font-medium"
                >
                  {authError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Staff
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="superadmin@herbalstore.id"
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 px-4 rounded-xl bg-herbal-900 hover:bg-herbal-800 disabled:opacity-60 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2"
              >
                {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                Masuk ke Panel
              </button>

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Pilih Cepat Akun Role (Demo):
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {QUICK_DEMO_ROLES.map((item) => (
                    <button
                      key={item.email}
                      type="button"
                      onClick={() => {
                        setLoginEmail(item.email);
                        setLoginPassword(item.password);
                        setAuthError(null);
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-50 hover:bg-herbal-50 border border-slate-200 hover:border-herbal-300 text-left transition-colors"
                    >
                      <p className="text-xs font-bold text-slate-800">{item.roleLabel}</p>
                      <p className="text-[10px] text-slate-500 truncate">{item.email}</p>
                    </button>
                  ))}
                </div>
              </div>
            </form>
          </div>
        </div>
      </main>
    );
  }

  const allowedTabs = getAllowedTabsForRole(staff.role);
  const roleMeta = ROLE_LABELS[staff.role];
  const totalStock = products.reduce((sum, p) => sum + p.stock, 0);
  const lowStockCount = products.filter((p) => p.stock <= 5).length;
  const outOfStockCount = products.filter((p) => p.stock === 0).length;

  const hasActiveListFilter =
    Boolean(listFilter.trim()) || categoryFilter !== 'all' || stockFilter !== 'all';

  const filteredProducts = products.filter((p) => {
    const q = listFilter.trim().toLowerCase();
    const matchText =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.categoryLabel.toLowerCase().includes(q) ||
      p.registrationNumber.toLowerCase().includes(q);
    const matchCategory = categoryFilter === 'all' || p.category === categoryFilter;
    const matchStock =
      stockFilter === 'all'
        ? true
        : stockFilter === 'low'
        ? p.stock <= 5
        : p.stock === 0;
    return matchText && matchCategory && matchStock;
  });

  return (
    <main className="flex-1 py-8 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
      {/* Top Staff Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${roleMeta.badgeClass}`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {roleMeta.title}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                realtimeConnected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-slate-500 border-slate-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  realtimeConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              {realtimeConnected
                ? lastSyncedAt
                  ? `Live Realtime • ${lastSyncedAt}`
                  : 'Live Realtime'
                : 'Menghubungkan...'}
            </span>
            <span className="text-xs text-slate-500 font-medium">{staff.email}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-herbal-dark tracking-tight">
            Dashboard {staff.name}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">{roleMeta.subtitle}</p>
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
            onClick={handleStaffLogout}
            className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </div>

      {/* Storefront KPIs for Admin & Super Admin */}
      {(staff.role === 'super_admin' || staff.role === 'admin') && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
          <div className="bg-white rounded-2xl border border-surface-border p-4">
            <p className="text-xs font-medium text-slate-500">Total Produk Etalase</p>
            <p className="text-2xl font-bold text-herbal-dark mt-1 tabular-nums">{products.length}</p>
          </div>
          <div className="bg-white rounded-2xl border border-surface-border p-4">
            <p className="text-xs font-medium text-slate-500">Total Unit Stok</p>
            <p className="text-2xl font-bold text-herbal-700 mt-1 tabular-nums">{totalStock}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveTab('list');
              setStockFilter((prev) => (prev === 'low' ? 'all' : 'low'));
            }}
            className={`text-left bg-white rounded-2xl border p-4 transition-all hover:border-amber-300 ${
              stockFilter === 'low' && activeTab === 'list'
                ? 'border-amber-400 ring-2 ring-amber-200'
                : 'border-surface-border'
            }`}
          >
            <p className="text-xs font-medium text-slate-500">Stok Menipis (&le; 5)</p>
            <p className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">{lowStockCount}</p>
            <p className="text-[10px] text-amber-700/80 mt-0.5 font-medium">Klik untuk filter</p>
          </button>
          <div className="bg-white rounded-2xl border border-surface-border p-4">
            <p className="text-xs font-medium text-slate-500">Kategori Sistem Tubuh</p>
            <p className="text-2xl font-bold text-slate-800 mt-1 tabular-nums">
              {categories.length}
            </p>
          </div>
        </div>
      )}

      {/* Role-Filtered Navigation Tabs */}
      {allowedTabs.length > 1 && (
        <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-slate-100 mb-6 w-fit">
          {allowedTabs.includes('list') && (
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
                activeTab === 'list'
                  ? 'bg-white text-herbal-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <Package className="w-4 h-4" />
              Etalase ({products.length})
            </button>
          )}
          {allowedTabs.includes('form') && (
            <button
              type="button"
              onClick={startCreateProduct}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
                activeTab === 'form'
                  ? 'bg-white text-herbal-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              {editingProductId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {editingProductId ? 'Edit Produk' : 'Tambah Produk'}
            </button>
          )}
          {allowedTabs.includes('categories') && (
            <button
              type="button"
              onClick={() => setActiveTab('categories')}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
                activeTab === 'categories'
                  ? 'bg-white text-herbal-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <FolderPlus className="w-4 h-4" />
              Kategori ({categories.length})
            </button>
          )}
          {allowedTabs.includes('orders') && (
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
                activeTab === 'orders'
                  ? 'bg-white text-herbal-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              {staff.role === 'pimpinan' ? 'Monitoring Transaksi' : 'Follow Up Transaksi'}
            </button>
          )}
          {allowedTabs.includes('roles') && (
            <button
              type="button"
              onClick={() => setActiveTab('roles')}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
                activeTab === 'roles'
                  ? 'bg-white text-herbal-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <Users className="w-4 h-4" />
              Manajemen Role
            </button>
          )}
          {allowedTabs.includes('reports') && (
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-all ${
                activeTab === 'reports'
                  ? 'bg-white text-herbal-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              Report &amp; Marketing
            </button>
          )}
        </div>
      )}

      {/* TAB 1: Product List with Live +/- Stock, Direct Input & Edit */}
      {activeTab === 'list' && allowedTabs.includes('list') && (
        <div className="bg-white rounded-3xl border border-surface-border shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={listFilter}
                  onChange={(e) => setListFilter(e.target.value)}
                  placeholder="Cari nama produk, brand, BPOM, atau kategori..."
                  className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter berdasarkan kategori sistem tubuh"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-3 py-2 text-xs sm:text-sm font-medium bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                >
                  <option value="all">Semua Kategori ({products.length})</option>
                  {categories.map((cat) => {
                    const count = products.filter((p) => p.category === cat.slug).length;
                    return (
                      <option key={cat.slug} value={cat.slug}>
                        {cat.name} ({count})
                      </option>
                    );
                  })}
                </select>

                <button
                  type="button"
                  onClick={startCreateProduct}
                  className="px-4 py-2 rounded-xl bg-herbal-600 hover:bg-herbal-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Produk
                </button>
              </div>
            </div>

            {/* Stock Quick Filter Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStockFilter('all')}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                    stockFilter === 'all'
                      ? 'bg-herbal-600 text-white border-herbal-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Semua Stok ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('low')}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all inline-flex items-center gap-1.5 ${
                    stockFilter === 'low'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-amber-50/70 text-amber-800 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Stok Menipis &le; 5 ({lowStockCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('out')}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                    stockFilter === 'out'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50/70 text-rose-700 border-rose-200 hover:bg-rose-100'
                  }`}
                >
                  Stok Habis ({outOfStockCount})
                </button>
              </div>

              {hasActiveListFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setListFilter('');
                    setCategoryFilter('all');
                    setStockFilter('all');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-herbal-700 flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  Reset Filter ({filteredProducts.length} hasil)
                </button>
              )}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-700">
                Tidak ada produk yang cocok dengan filter saat ini.
              </p>
              <p className="text-xs text-slate-500">
                Coba ubah kata kunci pencarian, kategori, atau filter stok.
              </p>
            </div>
          ) : (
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

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1">
                      <button
                        type="button"
                        disabled={isBusy || prod.stock <= 0}
                        onClick={() => handleAdjustStock(prod, -1)}
                        aria-label="Kurangi stok"
                        className="p-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 shadow-2xs"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        aria-label={`Stok ${prod.name}`}
                        disabled={isBusy}
                        value={
                          stockDrafts[prod.id] !== undefined
                            ? stockDrafts[prod.id]
                            : String(prod.stock)
                        }
                        onChange={(e) =>
                          setStockDrafts((prev) => ({
                            ...prev,
                            [prod.id]: e.target.value,
                          }))
                        }
                        onBlur={() => {
                          const raw = stockDrafts[prod.id];
                          if (raw !== undefined && raw.trim() !== '') {
                            handleSetStock(prod, Number(raw));
                          } else {
                            setStockDrafts((prev) => {
                              const next = { ...prev };
                              delete next[prod.id];
                              return next;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const raw = stockDrafts[prod.id];
                            if (raw !== undefined && raw.trim() !== '') {
                              handleSetStock(prod, Number(raw));
                            }
                            (e.target as HTMLInputElement).blur();
                          }
                        }}
                        className="w-16 text-center text-xs font-bold text-slate-800 bg-white border border-slate-200 rounded-lg py-1 px-1.5 tabular-nums focus:outline-none focus:ring-2 focus:ring-herbal-600"
                      />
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
                      onClick={() => startEditProduct(prod)}
                      title="Edit produk"
                      className="p-2 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-700 hover:bg-amber-100"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>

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
          )}
        </div>
      )}

      {/* TAB 2: Add / Edit Product Form */}
      {activeTab === 'form' && allowedTabs.includes('form') && (
        <form
          onSubmit={handleSubmitProduct}
          className="bg-white rounded-3xl border border-surface-border shadow-xs p-5 sm:p-7 space-y-6"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-herbal-dark">
                {editingProductId ? 'Edit Produk Etalase' : 'Tambah Produk Baru ke Etalase'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {editingProductId
                  ? 'Perbarui detail, harga, stok, atau komposisi produk yang sudah ada.'
                  : 'Lengkapi informasi produk herbal untuk langsung ditampilkan di katalog.'}
              </p>
            </div>
            {editingProductId && (
              <button
                type="button"
                onClick={() => {
                  setEditingProductId(null);
                  setActiveTab('list');
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                Batal Edit
              </button>
            )}
          </div>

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
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  >
                    {categories.map((cat) => (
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
                    Stok *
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

            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  URL Foto Produk
                </label>
                <input
                  type="url"
                  value={form.image}
                  onChange={(e) => setForm({ ...form, image: e.target.value })}
                  placeholder="https://... (kosongkan untuk default)"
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
                    Jika kosong, produk menggunakan harga &amp; stok utama.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {variants.map((v, idx) => (
                      <div
                        key={idx}
                        className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-2"
                      >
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
                setEditingProductId(null);
                setActiveTab('list');
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold"
            >
              Batal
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
              {editingProductId ? 'Simpan Perubahan Produk' : 'Simpan & Tampilkan di Etalase'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: Body System Categories */}
      {activeTab === 'categories' && allowedTabs.includes('categories') && (
        <CategoryManagerTab
          categories={categories}
          onCategoriesUpdated={onCategoriesUpdated}
          onShowToast={onShowToast}
        />
      )}

      {/* TAB 4: Order Follow Up (Super Admin & Kasir) / Monitoring (Pimpinan) */}
      {activeTab === 'orders' && allowedTabs.includes('orders') && (
        <OrderFollowUpTab
          realtimeSyncTick={realtimeSyncTick}
          readOnly={staff.role === 'pimpinan'}
          onShowToast={onShowToast}
        />
      )}

      {/* TAB 5: Staff Role Management (Super Admin only) */}
      {activeTab === 'roles' && allowedTabs.includes('roles') && (
        <RoleManagementTab currentStaffId={staff.id} onShowToast={onShowToast} />
      )}

      {/* TAB 6: Executive Sales Report & Marketing Advisor (Pimpinan & Super Admin) */}
      {activeTab === 'reports' && allowedTabs.includes('reports') && (
        <ExecutiveReportTab realtimeSyncTick={realtimeSyncTick} />
      )}
    </main>
  );
}
