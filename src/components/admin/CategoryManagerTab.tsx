import { CheckCircle2, FolderPlus, Loader2, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { BodyCategory, CreateCategoryInput } from '../../types/herbal.ts';

interface CategoryManagerTabProps {
  categories: BodyCategory[];
  onCategoriesUpdated: (categories: BodyCategory[]) => void;
  onShowToast: (msg: string) => void;
}

const COLOR_THEMES: Array<{
  id: NonNullable<CreateCategoryInput['colorTheme']>;
  label: string;
  dotClass: string;
}> = [
  { id: 'emerald', label: 'Hijau Herbal', dotClass: 'bg-emerald-500' },
  { id: 'rose', label: 'Merah Mawar', dotClass: 'bg-rose-500' },
  { id: 'cyan', label: 'Biru Segar', dotClass: 'bg-cyan-500' },
  { id: 'amber', label: 'Kuning Madu', dotClass: 'bg-amber-500' },
  { id: 'indigo', label: 'Indigo Tenang', dotClass: 'bg-indigo-500' },
  { id: 'purple', label: 'Ungu Vitalitas', dotClass: 'bg-purple-500' },
  { id: 'teal', label: 'Teal Alami', dotClass: 'bg-teal-500' },
];

export function CategoryManagerTab({
  categories,
  onCategoriesUpdated,
  onShowToast,
}: CategoryManagerTabProps) {
  const [name, setName] = useState('');
  const [shortDesc, setShortDesc] = useState('');
  const [description, setDescription] = useState('');
  const [colorTheme, setColorTheme] =
    useState<NonNullable<CreateCategoryInput['colorTheme']>>('emerald');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ name, shortDesc, description, colorTheme }),
      });
      const data = (await res.json()) as {
        category?: BodyCategory;
        categories?: BodyCategory[];
        error?: string;
      };
      if (!res.ok || !data.category) {
        setError(data.error || 'Gagal menambahkan kategori sistem tubuh.');
        return;
      }
      if (data.categories) onCategoriesUpdated(data.categories);
      setName('');
      setShortDesc('');
      setDescription('');
      onShowToast(`Kategori "${data.category.name}" berhasil ditambahkan!`);
    } catch {
      setError('Tidak dapat terhubung ke server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (cat: BodyCategory) => {
    if (!window.confirm(`Hapus kategori "${cat.name}"?`)) return;
    setDeletingSlug(cat.slug);
    try {
      const res = await fetch(`/api/admin/categories/${encodeURIComponent(cat.slug)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const data = (await res.json()) as { categories?: BodyCategory[] };
      if (res.ok && data.categories) {
        onCategoriesUpdated(data.categories);
        onShowToast(`Kategori "${cat.name}" dihapus.`);
      }
    } finally {
      setDeletingSlug(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-2 bg-white rounded-3xl border border-surface-border shadow-xs p-5 sm:p-6 space-y-4 h-fit"
      >
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-herbal-50 text-herbal-700 flex items-center justify-center">
            <FolderPlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-herbal-dark">Entri Kategori Sistem Tubuh</h2>
            <p className="text-xs text-slate-500">Otomatis muncul di etalase &amp; form produk.</p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Nama Kategori *
          </label>
          <input
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Kulit & Kecantikan / Tulang & Sendi"
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Subjudul Singkat *
          </label>
          <input
            type="text"
            required
            value={shortDesc}
            onChange={(e) => setShortDesc(e.target.value)}
            placeholder="Contoh: Elastisitas Kulit & Antioksidan"
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Deskripsi Kategori
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Jelaskan manfaat umum kategori sistem tubuh ini..."
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">Warna Badge</label>
          <div className="flex flex-wrap gap-2">
            {COLOR_THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                onClick={() => setColorTheme(theme.id)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-all ${
                  colorTheme === theme.id
                    ? 'border-herbal-600 bg-herbal-50 text-herbal-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${theme.dotClass}`} />
                {theme.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-xl bg-herbal-600 hover:bg-herbal-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          Simpan Kategori Baru
        </button>
      </form>

      <div className="lg:col-span-3 bg-white rounded-3xl border border-surface-border shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-800">
            Kategori Sistem Tubuh Aktif ({categories.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-100">
          {categories.map((cat) => (
            <div key={cat.slug} className="p-4 flex items-start justify-between gap-3 hover:bg-slate-50/70">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${cat.badgeClass}`}>
                    {cat.name}
                  </span>
                  <span className="text-xs font-medium text-slate-500">{cat.shortDesc}</span>
                  <span className="text-[10px] font-mono text-slate-400">#{cat.slug}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{cat.description}</p>
              </div>
              <button
                type="button"
                disabled={deletingSlug === cat.slug || categories.length <= 1}
                onClick={() => handleDelete(cat)}
                title="Hapus kategori"
                className="p-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-40 shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
