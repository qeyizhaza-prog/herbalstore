import {
  AlertCircle,
  Clock,
  ExternalLink,
  Loader2,
  MessageCircleHeart,
  RotateCcw,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type {
  CartItem,
  CustomerUser,
  Product,
  ThabibChatMessage,
  ThabibQuotaInfo,
} from '../types/herbal.ts';
import { formatRupiah } from '../utils/format.ts';

interface ThabibChatWidgetProps {
  customer: CustomerUser | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequireLogin: () => void;
  products: Product[];
  cartItems: CartItem[];
  onOpenProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
}

const QUICK_PROMPTS = [
  'Perut saya sering kembung dan tidak nyaman, herbal apa yang cocok?',
  'Tenggorokan gatal dan batuk ringan, ada rekomendasi produk yang tersedia?',
  'Saya butuh herbal untuk membantu tidur lebih nyenyak dan kurangi stres.',
  'Produk apa saja yang stoknya tersedia di bawah Rp 100.000?',
];

function getStorageKey(customerId: string): string {
  return `herbalstore_thabib_session_${customerId}`;
}

function loadSessionMessages(customerId: string): ThabibChatMessage[] {
  try {
    const raw = sessionStorage.getItem(getStorageKey(customerId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ThabibChatMessage[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatResetCountdown(resetAt: string | null): string | null {
  if (!resetAt) return null;
  const diffMs = new Date(resetAt).getTime() - Date.now();
  if (diffMs <= 0) return 'sebentar lagi';
  const totalMinutes = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} jam ${minutes} menit`;
  if (hours > 0) return `${hours} jam`;
  return `${minutes} menit`;
}

export function ThabibChatWidget({
  customer,
  open,
  onOpenChange,
  onRequireLogin,
  products,
  cartItems,
  onOpenProduct,
  onAddToCart,
}: ThabibChatWidgetProps) {
  const [messages, setMessages] = useState<ThabibChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [quota, setQuota] = useState<ThabibQuotaInfo | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Load persisted chat history for the active customer session
  useEffect(() => {
    if (!customer) {
      setMessages([]);
      setQuota(null);
      setGlobalError(null);
      return;
    }
    setMessages(loadSessionMessages(customer.id));
  }, [customer]);

  // Save conversation history during session
  useEffect(() => {
    if (!customer) return;
    try {
      sessionStorage.setItem(getStorageKey(customer.id), JSON.stringify(messages));
    } catch {
      // Ignore storage quota issues
    }
  }, [customer, messages]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, isStreaming]);

  // Focus input when opening
  useEffect(() => {
    if (open && customer) {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [open, customer]);

  // Fetch authoritative quota from backend whenever chat opens
  const fetchQuota = useCallback(async () => {
    if (!customer) return;
    setQuotaLoading(true);
    try {
      const res = await fetch('/api/thabib/quota', {
        credentials: 'same-origin',
      });
      if (res.status === 401) {
        onOpenChange(false);
        onRequireLogin();
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { quota?: ThabibQuotaInfo };
        if (data.quota) {
          setQuota(data.quota);
        }
      }
    } catch {
      // Keep previous quota state if offline
    } finally {
      setQuotaLoading(false);
    }
  }, [customer, onOpenChange, onRequireLogin]);

  useEffect(() => {
    if (open && customer) {
      fetchQuota();
    }
  }, [open, customer, fetchQuota]);

  const handleToggleFloatingButton = () => {
    if (!customer) {
      onRequireLogin();
      return;
    }
    onOpenChange(!open);
  };

  const sendMessage = async (rawText: string, retryErrorMsgId?: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isStreaming) return;

    if (!customer) {
      onOpenChange(false);
      onRequireLogin();
      return;
    }

    setGlobalError(null);

    // Prepare history BEFORE adding the new message (excluding error bubbles)
    const historyPayload = messages
      .filter((m) => !m.isError && m.content.trim().length > 0 && m.id !== retryErrorMsgId)
      .slice(-10)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;
    const nowIso = new Date().toISOString();

    if (retryErrorMsgId) {
      // Replace the failed error bubble with a fresh loading assistant bubble
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== retryErrorMsgId),
        {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          createdAt: nowIso,
        },
      ]);
    } else {
      setInput('');
      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          role: 'user',
          content: trimmed,
          createdAt: nowIso,
        },
        {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          createdAt: nowIso,
        },
      ]);
    }

    setIsStreaming(true);
    setStreamingMessageId(assistantMsgId);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/thabib/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          history: historyPayload,
          cartItems: cartItems.map((it) => ({
            productId: it.productId,
            name: it.name,
            variantLabel: it.variantLabel,
            qty: it.qty,
          })),
        }),
      });

      if (res.status === 401) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        onOpenChange(false);
        onRequireLogin();
        return;
      }

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream')) {
        let errText = 'Gagal menghubungi AI Thabib Assistant. Silakan coba lagi.';
        try {
          const errData = (await res.json()) as { error?: string; quota?: ThabibQuotaInfo };
          if (errData.error) errText = errData.error;
          if (errData.quota) setQuota(errData.quota);
        } catch {
          // Use default error text
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: errText,
                  isError: true,
                  retryPrompt: res.status === 429 ? undefined : trimmed,
                }
              : m
          )
        );
        return;
      }

      // Consume Server-Sent Events stream
      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error('Browser tidak mendukung streaming respons.');
      }

      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let receivedDoneOrError = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const rawEvent of events) {
          const dataLine = rawEvent
            .split('\n')
            .find((line) => line.startsWith('data: '));
          if (!dataLine) continue;

          try {
            const payload = JSON.parse(dataLine.slice(6)) as {
              type: 'meta' | 'update' | 'done' | 'error';
              content?: string;
              error?: string;
              quota?: ThabibQuotaInfo;
              recommendedProductIds?: number[];
            };

            if (payload.quota) {
              setQuota(payload.quota);
            }

            if (payload.type === 'update' && typeof payload.content === 'string') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: payload.content || '' } : m
                )
              );
            } else if (payload.type === 'done') {
              receivedDoneOrError = true;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: payload.content || m.content,
                        recommendedProductIds: payload.recommendedProductIds || [],
                        isError: false,
                      }
                    : m
                )
              );
            } else if (payload.type === 'error') {
              receivedDoneOrError = true;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content:
                          payload.error ||
                          'Maaf, terjadi kendala saat memproses jawaban. Silakan coba lagi.',
                        isError: true,
                        retryPrompt: trimmed,
                      }
                    : m
                )
              );
            }
          } catch {
            // Ignore malformed SSE chunk
          }
        }
      }

      if (!receivedDoneOrError) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId && !m.content.trim()
              ? {
                  ...m,
                  content: 'Koneksi terputus sebelum jawaban selesai. Silakan coba lagi.',
                  isError: true,
                  retryPrompt: trimmed,
                }
              : m
          )
        );
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content:
                  'Tidak dapat terhubung ke server AI Thabib Assistant. Periksa koneksi internet Anda lalu coba lagi.',
                isError: true,
                retryPrompt: trimmed,
              }
            : m
        )
      );
    } finally {
      setIsStreaming(false);
      setStreamingMessageId(null);
      abortRef.current = null;
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const handleClearSessionChat = () => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    setMessages([]);
    setGlobalError(null);
  };

  const remaining = quota?.remaining ?? 5;
  const limit = quota?.limit ?? 5;
  const isQuotaExhausted = quota !== null && quota.remaining <= 0;
  const resetCountdown = formatResetCountdown(quota?.resetAt || null);

  const quotaBadgeClass =
    remaining === 0
      ? 'bg-rose-100 text-rose-700 border-rose-200'
      : remaining <= 2
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : 'bg-herbal-100 text-herbal-800 border-herbal-200';

  return (
    <>
      {/* Floating Action Button */}
      {!open && (
        <button
          type="button"
          onClick={handleToggleFloatingButton}
          aria-label="Buka AI Thabib Assistant"
          className="fixed bottom-5 right-5 z-40 group flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full bg-herbal-600 hover:bg-herbal-700 text-white shadow-xl shadow-herbal-900/25 border border-herbal-500/40 transition-all hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-herbal-500 focus-visible:ring-offset-2 no-print"
        >
          <span className="relative flex items-center justify-center w-8 h-8 rounded-full bg-white/15">
            <MessageCircleHeart className="w-5 h-5 text-white" />
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-300 ring-2 ring-herbal-600 animate-pulse" />
          </span>
          <span className="flex flex-col text-left leading-tight">
            <span className="text-sm font-bold tracking-tight">AI Thabib</span>
            <span className="text-[10px] text-herbal-100 hidden sm:inline">
              {customer ? 'Konsultasi Keluhan & Produk' : 'Masuk untuk Konsultasi'}
            </span>
          </span>
        </button>
      )}

      {/* Chat Window */}
      {open && customer && (
        <section
          aria-label="Jendela Chat AI Thabib Assistant"
          className="fixed inset-0 sm:inset-auto sm:bottom-5 sm:right-5 z-50 w-full h-[100dvh] sm:w-[410px] sm:h-[620px] sm:max-h-[calc(100vh-3.5rem)] bg-white sm:rounded-3xl shadow-2xl shadow-herbal-950/20 border border-surface-border flex flex-col overflow-hidden no-print"
        >
          {/* Chat Header */}
          <div className="bg-herbal-900 text-white px-4 py-3.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-herbal-600 flex items-center justify-center shrink-0 shadow-inner">
                  <Sparkles className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold tracking-tight truncate">
                    AI Thabib Assistant
                  </h2>
                  <p className="text-[11px] text-herbal-200 truncate">
                    Konsultasi Keluhan &amp; Katalog HerbalStore
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearSessionChat}
                    title="Bersihkan tampilan chat"
                    aria-label="Bersihkan tampilan chat"
                    className="p-2 rounded-xl text-herbal-200 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Tutup jendela chat"
                  className="p-2 rounded-xl text-herbal-200 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Quota Bar */}
            <div className="mt-2.5 flex items-center justify-between gap-2 bg-white/10 rounded-xl px-3 py-1.5 text-[11px]">
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${quotaBadgeClass}`}
                >
                  {quotaLoading && !quota
                    ? 'Memuat kuota...'
                    : `${remaining}/${limit} pesan tersisa`}
                </span>
              </div>
              <span className="text-herbal-200 flex items-center gap-1 truncate">
                <Clock className="w-3 h-3 shrink-0" />
                {resetCountdown
                  ? `Reset ${resetCountdown}`
                  : `Batas ${quota?.windowHours ?? 12} jam`}
              </span>
            </div>
          </div>

          {/* Messages Container */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5 bg-surface-base">
            {/* Welcome Card */}
            <div className="bg-white rounded-2xl border border-surface-border p-3.5 shadow-2xs">
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                Halo <span className="font-semibold text-herbal-800">{customer.name}</span>! Saya{' '}
                <span className="font-semibold text-herbal-700">AI Thabib Assistant</span>. Ceritakan
                keluhan atau gejala yang sedang Anda rasakan, atau tanyakan detail produk, manfaat,
                harga, dan stok terkini HerbalStore.
              </p>

              {messages.length === 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={isStreaming || isQuotaExhausted}
                      onClick={() => sendMessage(prompt)}
                      className="text-left text-[11px] px-2.5 py-1.5 rounded-xl bg-herbal-50 hover:bg-herbal-100 text-herbal-800 border border-herbal-200/80 transition-colors disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {globalError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{globalError}</span>
              </div>
            )}

            {/* Chat Messages */}
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isCurrentlyStreaming = isStreaming && streamingMessageId === msg.id;
              const recommendedProducts = (msg.recommendedProductIds || [])
                .map((id) => products.find((p) => p.id === id))
                .filter((p): p is Product => Boolean(p));

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-herbal-600 text-white rounded-br-md shadow-xs'
                        : msg.isError
                        ? 'bg-rose-50 text-rose-800 border border-rose-200 rounded-bl-md'
                        : 'bg-white text-slate-800 border border-surface-border rounded-bl-md shadow-2xs'
                    }`}
                  >
                    {!isUser && !msg.content && isCurrentlyStreaming ? (
                      <div className="flex items-center gap-2 text-slate-500 py-0.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-herbal-600" />
                        <span className="text-xs">AI Thabib sedang menyusun rekomendasi...</span>
                      </div>
                    ) : (
                      <>
                        {msg.isError && (
                          <div className="flex items-center gap-1.5 font-semibold text-rose-700 mb-1 text-xs">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Terjadi Kendala</span>
                          </div>
                        )}
                        <span>{msg.content}</span>
                        {isCurrentlyStreaming && (
                          <span
                            aria-hidden="true"
                            className="inline-block w-1.5 h-3.5 ml-1 bg-herbal-600 align-middle animate-pulse rounded-xs"
                          />
                        )}
                      </>
                    )}

                    {msg.isError && msg.retryPrompt && (
                      <div className="mt-2.5">
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() => sendMessage(msg.retryPrompt!, msg.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Coba Lagi
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Interactive Recommended Products */}
                  {!isUser && !msg.isError && recommendedProducts.length > 0 && (
                    <div className="mt-2 w-full max-w-[92%] space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-500 px-1">
                        Produk yang direkomendasikan:
                      </p>
                      {recommendedProducts.map((prod) => (
                        <div
                          key={prod.id}
                          className="bg-white rounded-xl border border-herbal-200/80 p-2.5 flex items-center gap-2.5 shadow-2xs"
                        >
                          <img
                            src={prod.image}
                            alt={prod.name}
                            className="w-11 h-11 rounded-lg object-cover bg-slate-100 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-800 truncate">
                              {prod.name}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                              <span className="font-bold text-herbal-700">
                                {formatRupiah(prod.price)}
                              </span>
                              <span
                                className={
                                  prod.stock > 0 ? 'text-emerald-600' : 'text-rose-600 font-medium'
                                }
                              >
                                {prod.stock > 0 ? `Stok: ${prod.stock}` : 'Habis'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onOpenProduct(prod);
                                if (window.innerWidth < 640) {
                                  onOpenChange(false);
                                }
                              }}
                              title="Lihat detail produk"
                              className="p-1.5 rounded-lg text-slate-600 hover:text-herbal-700 hover:bg-herbal-50 border border-slate-200 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                            {prod.stock > 0 && (
                              <button
                                type="button"
                                onClick={() => onAddToCart(prod)}
                                title="Tambah ke keranjang"
                                className="p-1.5 rounded-lg bg-herbal-600 hover:bg-herbal-700 text-white transition-colors"
                              >
                                <ShoppingBag className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            <div ref={messagesEndRef} />
          </div>

          {/* Quota Exhausted Notice */}
          {isQuotaExhausted && (
            <div className="px-4 py-2.5 bg-amber-50 border-t border-amber-200 text-xs text-amber-900 flex items-start gap-2 shrink-0">
              <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                Kuota 5/5 pesan Anda untuk periode 12 jam sudah habis. Kuota akan otomatis direset{' '}
                {resetCountdown ? `dalam ${resetCountdown}` : 'setelah 12 jam'}.
              </p>
            </div>
          )}

          {/* Input Form */}
          <form
            onSubmit={handleFormSubmit}
            className="p-3 bg-white border-t border-surface-border shrink-0"
          >
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                disabled={isStreaming || isQuotaExhausted}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={1000}
                placeholder={
                  isQuotaExhausted
                    ? 'Kuota konsultasi habis. Tunggu reset otomatis...'
                    : 'Tulis keluhan, gejala, atau tanya produk...'
                }
                className="flex-1 resize-none max-h-28 px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600 disabled:opacity-60 disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={isStreaming || isQuotaExhausted || !input.trim()}
                aria-label="Kirim pesan"
                className="p-2.5 rounded-2xl bg-herbal-600 hover:bg-herbal-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white transition-colors shrink-0"
              >
                {isStreaming ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </div>
            <p className="mt-1.5 text-[10px] text-slate-400 text-center">
              Rekomendasi berbasis katalog BPOM HerbalStore. Bukan pengganti diagnosis dokter.
            </p>
          </form>
        </section>
      )}
    </>
  );
}
