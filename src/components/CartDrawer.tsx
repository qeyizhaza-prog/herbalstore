import { ArrowRight, ShieldCheck, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CartItem } from '../types/herbal.ts';
import { formatRupiah } from '../utils/format.ts';
import {
  FREE_SHIPPING_THRESHOLD,
  PROMO_CODE,
  PROMO_MIN_SUBTOTAL,
  calculateOrderTotals,
} from '../utils/pricing.ts';
import { ResilientImage } from './ResilientImage.tsx';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  promoCode: string;
  onApplyPromoCode: (code: string) => void;
  onClose: () => void;
  onUpdateQty: (productId: number, variantId: string | undefined, delta: number) => void;
  onRemoveItem: (productId: number, variantId: string | undefined) => void;
  onProceedCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  promoCode,
  onApplyPromoCode,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onProceedCheckout,
}: CartDrawerProps) {
  const [promoInput, setPromoInput] = useState(promoCode);
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);

  useEffect(() => {
    setPromoInput(promoCode);
  }, [promoCode]);

  if (!open) return null;

  const totalQuantity = items.reduce((acc, item) => acc + item.qty, 0);
  const subtotal = items.reduce((acc, item) => acc + item.price * item.qty, 0);
  const freeShippingThreshold = FREE_SHIPPING_THRESHOLD;
  const freeShippingProgress = Math.min(100, Math.round((subtotal / freeShippingThreshold) * 100));
  const { discount, shippingCost, total, freeShippingReached, promoApplied: activePromo } =
    calculateOrderTotals(subtotal, 'regular', promoCode);

  const handleApplyPromo = () => {
    const cleaned = promoInput.trim().toUpperCase();
    if (!cleaned) {
      onApplyPromoCode('');
      setPromoFeedback(null);
      return;
    }
    if (cleaned !== PROMO_CODE) {
      setPromoFeedback(`Kode promo tidak dikenali. Gunakan kode ${PROMO_CODE}.`);
      return;
    }
    if (subtotal < PROMO_MIN_SUBTOTAL) {
      setPromoFeedback(
        `Kode ${PROMO_CODE} berlaku untuk minimal belanja ${formatRupiah(PROMO_MIN_SUBTOTAL)}.`
      );
      return;
    }
    onApplyPromoCode(PROMO_CODE);
    setPromoFeedback(`Diskon 10% (${PROMO_CODE}) berhasil diterapkan.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Keranjang Belanja"
    >
      <div
        className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-0 sm:inset-y-0 sm:left-auto sm:right-0 flex justify-end pointer-events-none">
        <div className="w-full sm:w-[430px] sm:max-w-[92vw] h-[100dvh] bg-white shadow-2xl pointer-events-auto flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3.5 sm:px-6 sm:py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-herbal-100 text-herbal-700 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <h2 className="text-sm sm:text-base font-bold text-slate-800 truncate">
                Keranjang Belanja
              </h2>
              <span className="text-xs bg-herbal-600 text-white font-bold px-2 py-0.5 rounded-full tabular-nums shrink-0">
                {totalQuantity}
              </span>
            </div>
            <button
              type="button"
              aria-label="Tutup keranjang"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-700 rounded-xl hover:bg-slate-200/60 transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5 space-y-4">
            {items.length === 0 ? (
              <div className="text-center py-14 px-4">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-3.5">
                  <ShoppingBag className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-slate-700">Keranjangmu masih kosong</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto leading-relaxed">
                  Yuk, temukan pilihan herbal terdaftar BPOM yang kamu cari di katalog produk kami.
                </p>
              </div>
            ) : (
              <>
                {/* Free Shipping Progress Banner */}
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          freeShippingReached ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      <span className="text-[11px] sm:text-xs font-semibold text-slate-700 leading-snug">
                        {freeShippingReached
                          ? 'Gratis Ongkir Aktif (Min. Rp 150.000)'
                          : `Tambah ${formatRupiah(
                              freeShippingThreshold - subtotal
                            )} lagi untuk Gratis Ongkir`}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                        freeShippingReached
                          ? 'text-herbal-700 bg-herbal-50 border-herbal-200'
                          : 'text-amber-700 bg-amber-50 border-amber-200'
                      }`}
                    >
                      {freeShippingReached ? 'Tercapai' : `${freeShippingProgress}%`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        freeShippingReached ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                      style={{ width: `${freeShippingProgress}%` }}
                    />
                  </div>
                </div>

                {/* Cart Items List */}
                <div className="space-y-3">
                  {items.map((item) => {
                    const key = `${item.productId}-${item.variantId || 'default'}`;
                    return (
                      <div
                        key={key}
                        className="flex gap-3 p-3 bg-white rounded-2xl border border-slate-200/90 shadow-2xs items-start"
                      >
                        <ResilientImage
                          src={item.image}
                          alt={item.name}
                          className="w-16 h-16 object-cover rounded-xl bg-slate-50 border border-slate-100 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-start gap-2">
                            <h4 className="text-xs sm:text-sm font-bold text-slate-800 leading-snug line-clamp-2">
                              {item.name}
                            </h4>
                            <button
                              type="button"
                              aria-label={`Hapus ${item.name}`}
                              onClick={() => onRemoveItem(item.productId, item.variantId)}
                              className="text-slate-400 hover:text-rose-600 p-1 -mr-1 -mt-0.5 rounded-lg hover:bg-rose-50 transition shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {item.variantLabel} &bull; {item.registrationNumber}
                          </p>

                          <div className="flex items-center justify-between gap-2 mt-2.5">
                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-extrabold text-herbal-700 tabular-nums">
                                {formatRupiah(item.price * item.qty)}
                              </p>
                              {item.qty > 1 && (
                                <p className="text-[10px] text-slate-400 tabular-nums">
                                  {formatRupiah(item.price)} / pcs
                                </p>
                              )}
                            </div>

                            <div className="flex items-center border border-slate-200 rounded-xl bg-slate-50 shrink-0 overflow-hidden">
                              <button
                                type="button"
                                aria-label="Kurangi jumlah"
                                onClick={() => onUpdateQty(item.productId, item.variantId, -1)}
                                className="w-8 h-8 flex items-center justify-center text-sm font-bold text-slate-700 hover:bg-slate-200/70 active:bg-slate-200 transition"
                              >
                                &minus;
                              </button>
                              <span className="min-w-8 text-center text-xs font-bold text-slate-900 bg-white h-8 leading-8 border-x border-slate-200 tabular-nums">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                aria-label="Tambah jumlah"
                                disabled={item.qty >= item.maxStock}
                                onClick={() => onUpdateQty(item.productId, item.variantId, 1)}
                                className="w-8 h-8 flex items-center justify-center text-sm font-bold text-slate-700 hover:bg-slate-200/70 active:bg-slate-200 disabled:opacity-35 transition"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Promo Code Input */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                  <label
                    htmlFor="cart-promo-input"
                    className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <Tag className="w-3.5 h-3.5 text-herbal-600" />
                    Punya Kode Promo? (Opsional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="cart-promo-input"
                      type="text"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value)}
                      placeholder="Contoh: HERBALAWAL"
                      className="flex-1 min-w-0 text-xs rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-herbal-600"
                    />
                    <button
                      type="button"
                      onClick={handleApplyPromo}
                      className="px-3.5 py-2.5 text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white rounded-xl transition whitespace-nowrap shrink-0"
                    >
                      Terapkan
                    </button>
                  </div>
                  {promoFeedback && (
                    <p
                      className={`text-[11px] font-medium ${
                        activePromo ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {promoFeedback}
                    </p>
                  )}
                </div>

                <div className="p-3 bg-herbal-50 rounded-2xl border border-herbal-200/80 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-herbal-600 mt-0.5 shrink-0" />
                  <div className="text-[11px] text-herbal-800 leading-relaxed">
                    <span className="font-bold">Jaminan Mutu Herbal:</span> Seluruh produk dikemas
                    dengan segel ganda &amp; lolos uji registrasi resmi.
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Sticky Footer Summary with Mobile Safe Area */}
          <div className="px-4 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5 border-t border-slate-100 bg-white shadow-[0_-4px_16px_rgba(15,23,42,0.04)] space-y-3 shrink-0">
            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex justify-between gap-2">
                <span>Subtotal ({totalQuantity} item)</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatRupiah(subtotal)}
                </span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between gap-2 text-emerald-700">
                  <span>Diskon Promo ({PROMO_CODE})</span>
                  <span className="font-semibold tabular-nums">-{formatRupiah(discount)}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span>Estimasi Ongkir (Jawa-Bali)</span>
                <span
                  className={`font-semibold tabular-nums ${
                    shippingCost === 0 ? 'text-emerald-600' : 'text-slate-800'
                  }`}
                >
                  {shippingCost === 0 ? 'Gratis' : formatRupiah(shippingCost)}
                </span>
              </div>
              <div className="flex justify-between items-baseline gap-2 text-sm font-bold text-slate-900 pt-2 border-t border-slate-200">
                <span>Total Pembayaran</span>
                <span className="text-herbal-700 font-extrabold text-base tabular-nums">
                  {formatRupiah(total)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={items.length === 0}
              onClick={onProceedCheckout}
              className="w-full py-3.5 bg-herbal-600 hover:bg-herbal-700 active:bg-herbal-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-2xl shadow-md shadow-herbal-600/20 transition flex items-center justify-center gap-2"
            >
              <span>Lanjut ke Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
