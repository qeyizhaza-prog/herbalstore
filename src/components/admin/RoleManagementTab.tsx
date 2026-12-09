import { Loader2, Shield, Trash2, UserCheck, UserPlus, UserX } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { StaffRole, StaffUser } from '../../types/herbal.ts';

interface RoleManagementTabProps {
  currentStaffId: string;
  onShowToast: (msg: string) => void;
}

const ROLE_OPTIONS: Array<{ value: StaffRole; label: string; desc: string }> = [
  { value: 'super_admin', label: 'Super Admin', desc: 'Full akses seluruh sistem' },
  { value: 'admin', label: 'Admin Etalase', desc: 'Kelola produk, stok & kategori' },
  { value: 'kasir', label: 'Kasir', desc: 'Hanya follow up transaksi' },
  { value: 'pimpinan', label: 'Pimpinan', desc: 'Hanya report, analisis & saran marketing' },
];

export function RoleManagementTab({ currentStaffId, onShowToast }: RoleManagementTabProps) {
  const [staffList, setStaffList] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>('kasir');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/staff', { credentials: 'same-origin' });
      const data = (await res.json()) as { staffList?: StaffUser[] };
      if (res.ok && data.staffList) setStaffList(data.staffList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = (await res.json()) as { staffList?: StaffUser[]; error?: string };
      if (!res.ok) {
        setError(data.error || 'Gagal menambah akun staff.');
        return;
      }
      if (data.staffList) setStaffList(data.staffList);
      setName('');
      setEmail('');
      setPassword('');
      onShowToast('Akun user baru berhasil ditambahkan!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (id: string, patch: { role?: StaffRole; active?: boolean }) => {
    const res = await fetch(`/api/admin/staff/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { staffList?: StaffUser[]; error?: string };
    if (res.ok && data.staffList) {
      setStaffList(data.staffList);
      onShowToast('Role / status user diperbarui.');
    } else {
      onShowToast(data.error || 'Gagal memperbarui user.');
    }
  };

  const handleDelete = async (user: StaffUser) => {
    if (!window.confirm(`Hapus akun staff "${user.name}" (${user.email})?`)) return;
    const res = await fetch(`/api/admin/staff/${encodeURIComponent(user.id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    const data = (await res.json()) as { staffList?: StaffUser[]; error?: string };
    if (res.ok && data.staffList) {
      setStaffList(data.staffList);
      onShowToast(`Akun "${user.name}" dihapus.`);
    } else {
      onShowToast(data.error || 'Gagal menghapus user.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <form
        onSubmit={handleCreate}
        className="lg:col-span-2 bg-white rounded-3xl border border-surface-border shadow-xs p-5 sm:p-6 space-y-4 h-fit"
      >
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-herbal-900 text-white flex items-center justify-center">
            <UserPlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-herbal-dark">Tambah User &amp; Role</h2>
            <p className="text-xs text-slate-500">Khusus Super Admin untuk atur hak akses tim.</p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nama Lengkap *</label>
          <input
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Rina Wijaya"
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Login *</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="rina@herbalstore.id"
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Kata Sandi *</label>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimal 6 karakter"
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Role Akses *</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as StaffRole)}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} — {opt.desc}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-xl bg-herbal-900 hover:bg-herbal-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          Buat Akun Staff
        </button>
      </form>

      <div className="lg:col-span-3 bg-white rounded-3xl border border-surface-border shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-herbal-600" />
            Daftar User &amp; Hak Akses ({staffList.length})
          </h3>
        </div>
        {loading ? (
          <div className="p-10 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-herbal-600" />
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {staffList.map((user) => {
              const isSelf = user.id === currentStaffId;
              return (
                <div
                  key={user.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-slate-800">{user.name}</p>
                      {isSelf && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-herbal-100 text-herbal-800">
                          Anda
                        </span>
                      )}
                      {!user.active && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                          Nonaktif
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{user.email}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={user.role}
                      disabled={isSelf}
                      onChange={(e) =>
                        handleUpdate(user.id, { role: e.target.value as StaffRole })
                      }
                      className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl disabled:opacity-60"
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleUpdate(user.id, { active: !user.active })}
                          title={user.active ? 'Nonaktifkan akun' : 'Aktifkan akun'}
                          className={`p-2 rounded-xl border text-xs ${
                            user.active
                              ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {user.active ? (
                            <UserX className="w-4 h-4" />
                          ) : (
                            <UserCheck className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(user)}
                          title="Hapus akun"
                          className="p-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
