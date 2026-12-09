import {
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Eye,
  Loader2,
  PackageCheck,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { OrderRecord, OrderStatus, PaymentStatus } from '../../types/herbal.ts';
import { formatRupiah } from '../../utils/format.ts';

interface OrderFollowUpTabProps {
  realtimeSyncTick?: number;
  readOnly?: boolean;
  onShowToast: (msg: string) => void;
}

const STATUS_FILTERS: Array<OrderStatus | 'Semua'> = [
  'Semua',
  'Menunggu Pembayaran',
  'Diproses',
  'Dalam Pengiriman Ekspedisi',
  'Selesai',
  'Dibatalkan',
];

export function OrderFollowUpTab({
  realtimeSyncTick = 0,
  readOnly = false,
  onShowToast,
}: OrderFollowUpTabProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<OrderStatus | 'Semua'>('Semua');
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/orders', { credentials: 'same-origin' });
      const data = (await res.json()) as { orders?: OrderRecord[] };
      if (res.ok && data.orders) {
        setOrders(data.orders);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders, realtimeSyncTick]);

  const handleFollowUp = async (
    orderNumber: string,
    patch: { status?: OrderStatus; paymentStatus?: PaymentStatus; note?: string }
  ) => {
    setBusyOrder(orderNumber);
    try {
      const cleaned = encodeURIComponent(orderNumber.replace(/^#/, ''));
      const res = await fetch(`/api/admin/orders/${cleaned}/followup`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          ...patch,
          note: patch.note || noteMap[orderNumber] || undefined,
        }),
      });
      const data = (await res.json()) as { orders?: OrderRecord[]; error?: string };
      if (!res.ok) {
        onShowToast(data.error || 'Gagal memperbarui status pesanan.');
        return;
      }
      if (data.orders) setOrders(data.orders);
      setNoteMap((prev) => ({ ...prev, [orderNumber]: '' }));
      onShowToast(`Transaksi ${orderNumber} berhasil di-follow up!`);
    } finally {
      setBusyOrder(null);
    }
  };

  const handleCopyWaFollowUp = (order: OrderRecord) => {
    const msg = `Halo Kak ${order.customerName}, kami dari HerbalStore ingin mengonfirmasi pesanan ${
      order.orderNumber
    } senilai ${formatRupiah(order.total)} (Status: ${order.status}, Pembayaran: ${
      order.paymentStatus
    }). Jika ada yang bisa kami bantu, silakan balas pesan ini ya Kak. Terima kasih!`;
    navigator.clipboard?.writeText(msg);
    onShowToast(`Template follow-up WhatsApp ${order.orderNumber} disalin!`);
  };

  const visibleOrders = orders.filter((o) => filter === 'Semua' || o.status === filter);

  return (
    <div className="space-y-4">
      {readOnly && (
        <div className="rounded-2xl bg-indigo-50 border border-indigo-200 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-indigo-900">
          <Eye className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>
            <strong className="font-semibold">Mode Monitoring Pimpinan (Read-Only):</strong> Pantau
            progres pembayaran, pengemasan, dan riwayat follow-up Kasir secara realtime.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((st) => {
            const count =
              st === 'Semua' ? orders.length : orders.filter((o) => o.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                  filter === st
                    ? 'bg-herbal-600 text-white border-herbal-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>{st}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full tabular-nums ${
                    filter === st ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={fetchOrders}
          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {loading && orders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-surface-border p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-herbal-600" />
        </div>
      ) : visibleOrders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-surface-border p-10 text-center text-sm text-slate-500">
          Tidak ada transaksi pada status "{filter}".
        </div>
      ) : (
        <div className="space-y-4">
          {visibleOrders.map((order) => {
            const isBusy = busyOrder === order.orderNumber;
            const statusColor =
              order.status === 'Selesai'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : order.status === 'Dibatalkan'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : order.status === 'Menunggu Pembayaran'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-sky-50 text-sky-700 border-sky-200';

            return (
              <div
                key={order.orderNumber}
                className="bg-white rounded-3xl border border-surface-border shadow-xs p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-bold text-herbal-dark">
                        {order.orderNumber}
                      </span>
                      <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${statusColor}`}>
                        {order.status}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                          order.paymentStatus === 'Dibayar'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {order.paymentStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {order.customerName} &bull; {order.phone} &bull; {order.city} ({order.createdAtLabel})
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-slate-500">Total Transaksi</p>
                    <p className="text-lg font-bold text-herbal-700 tabular-nums">
                      {formatRupiah(order.total)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-50 rounded-2xl p-3 space-y-1">
                    <p className="font-semibold text-slate-700">Item Pesanan:</p>
                    {order.items.map((it, idx) => (
                      <p key={idx} className="text-slate-600">
                        - {it.productName} ({it.variantLabel}) x{it.quantity} ={' '}
                        <span className="font-semibold">{formatRupiah(it.lineTotal)}</span>
                      </p>
                    ))}
                  </div>
                  <div className="bg-slate-50 rounded-2xl p-3 space-y-1">
                    <p className="font-semibold text-slate-700">Pengiriman &amp; Alamat:</p>
                    <p className="text-slate-600">
                      {order.address}, {order.city} {order.postalCode}
                    </p>
                    <p className="text-slate-500">
                      Kurir: {order.courierName} &bull; Resi: <span className="font-mono">{order.awbNumber}</span>
                    </p>
                  </div>
                </div>

                {/* Milestone Progress Timeline (visible for monitoring & audit) */}
                {order.milestones && order.milestones.length > 0 && (
                  <div className="rounded-2xl bg-slate-50/80 border border-slate-100 p-3.5 space-y-2">
                    <p className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-herbal-600" />
                      Riwayat Proses Transaksi
                    </p>
                    <div className="space-y-1.5">
                      {order.milestones.slice(0, 3).map((m) => (
                        <div key={m.id} className="flex items-start gap-2 text-xs">
                          <span
                            className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                              m.active ? 'bg-herbal-600 ring-2 ring-herbal-200' : 'bg-slate-300'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-700">
                              {m.title}{' '}
                              <span className="font-normal text-slate-400">&bull; {m.timestamp}</span>
                            </p>
                            <p className="text-[11px] text-slate-500">{m.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {!readOnly && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    value={noteMap[order.orderNumber] || ''}
                    onChange={(e) =>
                      setNoteMap((prev) => ({ ...prev, [order.orderNumber]: e.target.value }))
                    }
                    placeholder="Catatan follow up kasir (opsional, mis. sudah dikonfirmasi via WA)..."
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {order.paymentStatus !== 'Dibayar' && order.status !== 'Dibatalkan' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleFollowUp(order.orderNumber, {
                            paymentStatus: 'Dibayar',
                            status: 'Diproses',
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verifikasi Bayar
                      </button>
                    )}
                    {order.status === 'Diproses' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleFollowUp(order.orderNumber, {
                            paymentStatus: 'Dibayar',
                            status: 'Dalam Pengiriman Ekspedisi',
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        Kirim Ekspedisi
                      </button>
                    )}
                    {order.status === 'Dalam Pengiriman Ekspedisi' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleFollowUp(order.orderNumber, {
                            status: 'Selesai',
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-herbal-700 hover:bg-herbal-800 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        Selesai
                      </button>
                    )}
                    {order.status !== 'Selesai' && order.status !== 'Dibatalkan' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleFollowUp(order.orderNumber, { status: 'Dibatalkan' })
                        }
                        className="px-3 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Batalkan
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopyWaFollowUp(order)}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1"
                    >
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      Salin WA
                    </button>
                  </div>
                </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
