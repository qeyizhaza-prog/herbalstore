import {
  AlertTriangle,
  BarChart3,
  Lightbulb,
  Loader2,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { SalesAnalyticsReport } from '../../types/herbal.ts';
import { formatRupiah } from '../../utils/format.ts';

interface ExecutiveReportTabProps {
  realtimeSyncTick?: number;
}

export function ExecutiveReportTab({ realtimeSyncTick = 0 }: ExecutiveReportTabProps) {
  const [report, setReport] = useState<SalesAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiInsights, setAiInsights] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/reports', { credentials: 'same-origin' });
      const data = (await res.json()) as { report?: SalesAnalyticsReport };
      if (res.ok && data.report) setReport(data.report);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport();
  }, [loadReport, realtimeSyncTick]);

  const handleGenerateAiInsights = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/admin/reports/ai-insights', {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = (await res.json()) as { insights?: string; error?: string };
      if (!res.ok || !data.insights) {
        setAiError(data.error || 'Gagal menghasilkan analisis AI.');
        return;
      }
      setAiInsights(data.insights);
    } catch {
      setAiError('Tidak dapat terhubung ke server AI.');
    } finally {
      setAiLoading(false);
    }
  };

  if (loading && !report) {
    return (
      <div className="bg-white rounded-3xl border border-surface-border p-12 flex justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-herbal-600" />
      </div>
    );
  }

  if (!report) return null;

  const maxCatRevenue = Math.max(1, ...report.categoryBreakdown.map((c) => c.revenue));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-herbal-dark flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-herbal-600" />
            Laporan &amp; Analisis Transaksi Eksekutif
          </h2>
          <p className="text-xs text-slate-500">
            Ringkasan performa penjualan aktual &amp; rekomendasi optimasi marketing.
          </p>
        </div>
        <button
          type="button"
          onClick={loadReport}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Segarkan Data
        </button>
      </div>

      {/* Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-surface-border p-4">
          <p className="text-xs font-medium text-slate-500">Total Omzet Terbayar</p>
          <p className="text-xl font-bold text-herbal-700 mt-1 tabular-nums">
            {formatRupiah(report.totalRevenue)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {report.paidOrders} pesanan dibayar &bull; {report.completedOrders} selesai
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-surface-border p-4">
          <p className="text-xs font-medium text-slate-500">Potensi Omzet Tertahan</p>
          <p className="text-xl font-bold text-amber-600 mt-1 tabular-nums">
            {formatRupiah(report.potentialRevenue)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {report.pendingOrders} pesanan menunggu pembayaran
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-surface-border p-4">
          <p className="text-xs font-medium text-slate-500">Rata-rata Nilai Order (AOV)</p>
          <p className="text-xl font-bold text-slate-800 mt-1 tabular-nums">
            {formatRupiah(report.averageOrderValue)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Target gratis ongkir: Rp 150.000</p>
        </div>
        <div className="bg-white rounded-2xl border border-surface-border p-4">
          <p className="text-xs font-medium text-slate-500">Konversi Pembayaran</p>
          <p className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {report.paymentConversionRate}%
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Total {report.totalOrders} transaksi ({report.cancelledOrders} batal)
          </p>
        </div>
      </div>

      {/* Charts & Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl border border-surface-border p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-herbal-600" />
            Performa per Kategori Sistem Tubuh
          </h3>
          <div className="space-y-3">
            {report.categoryBreakdown.map((cat) => {
              const widthPct = Math.max(4, Math.round((cat.revenue / maxCatRevenue) * 100));
              return (
                <div key={cat.categoryLabel} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      {cat.categoryLabel}{' '}
                      <span className="font-normal text-slate-400">({cat.productCount} produk)</span>
                    </span>
                    <span className="font-bold text-herbal-700 tabular-nums">
                      {formatRupiah(cat.revenue)} ({cat.unitsSold} unit)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-herbal-600 transition-all"
                      style={{ width: `${cat.revenue > 0 ? widthPct : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-surface-border p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-800">Produk Terlaris &amp; Perlu Restock</h3>
          {report.topProducts.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada data penjualan produk.</p>
          ) : (
            <div className="space-y-2.5">
              {report.topProducts.map((p, idx) => (
                <div
                  key={p.productId}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 truncate">
                      {idx + 1}. {p.name}
                    </p>
                    <p className="text-slate-500">
                      Terjual {p.unitsSold} unit &bull; Sisa stok: {p.currentStock}
                    </p>
                  </div>
                  <span className="font-bold text-herbal-700 shrink-0 tabular-nums">
                    {formatRupiah(p.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {report.lowStockProducts.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs font-semibold text-amber-700 flex items-center gap-1.5 mb-2">
                <AlertTriangle className="w-3.5 h-3.5" />
                Peringatan Stok Menipis (&le; 8 unit):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {report.lowStockProducts.map((p) => (
                  <span
                    key={p.id}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-medium"
                  >
                    {p.name} (sisa {p.stock})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Marketing Optimization Suggestions */}
      <div className="bg-white rounded-3xl border border-surface-border p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-herbal-dark flex items-center gap-2">
              <Lightbulb className="w-5 h-5 text-amber-500" />
              Saran Optimasi Marketing
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rekomendasi tindakan berbasis data transaksi &amp; stok aktual HerbalStore.
            </p>
          </div>
          <button
            type="button"
            disabled={aiLoading}
            onClick={handleGenerateAiInsights}
            className="px-4 py-2 rounded-xl bg-herbal-900 hover:bg-herbal-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
          >
            {aiLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 text-emerald-300" />
            )}
            Generate Analisis AI Marketing
          </button>
        </div>

        {aiError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
            {aiError}
          </div>
        )}

        {aiInsights && (
          <div className="rounded-2xl bg-herbal-50 border border-herbal-200 p-4 space-y-2">
            <p className="text-xs font-bold text-herbal-800 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-herbal-600" />
              Analisis Strategis AI (Gemini)
            </p>
            <div className="text-xs sm:text-sm text-herbal-950 whitespace-pre-wrap leading-relaxed">
              {aiInsights}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {report.marketingRecommendations.map((rec, idx) => {
            const badgeStyle =
              rec.priority === 'Tinggi'
                ? 'bg-rose-100 text-rose-700'
                : rec.priority === 'Sedang'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-emerald-100 text-emerald-800';
            return (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200 p-4 bg-slate-50/60 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-800">{rec.title}</h4>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${badgeStyle}`}>
                    Prioritas {rec.priority}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{rec.action}</p>
                <p className="text-[11px] font-semibold text-herbal-700 pt-1">
                  Dampak: {rec.impact}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
