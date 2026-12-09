import { createClient } from '@supabase/supabase-js';
import { CheckCircle2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AdminDashboardPage } from './components/AdminDashboardPage.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { CheckoutModal } from './components/CheckoutModal.tsx';
import { CustomerAuthPage, OPEN_CHAT_AFTER_OAUTH_KEY } from './components/CustomerAuthPage.tsx';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { HomeStorefront } from './components/HomeStorefront.tsx';
import { OrderSuccessModal } from './components/OrderSuccessModal.tsx';
import { OrderTrackingPage } from './components/OrderTrackingPage.tsx';
import { PolicyModal, type PolicyTopic } from './components/PolicyModal.tsx';
import { ProductDetailView } from './components/ProductDetailView.tsx';
import { ThabibChatWidget } from './components/ThabibChatWidget.tsx';
import { PRODUCTS, SEED_ORDER, CATEGORIES } from './data/catalog.ts';
import { buildOrderWhatsAppUrl } from './utils/format.ts';
import {
  confirmDeliveryLocally,
  createOrderLocally,
  lookupOrderLocally,
  updateOrderInstructionLocally,
  verifyPaymentLocally,
} from './utils/localOrderFallback.ts';
import type {
  BodyCategory,
  CartItem,
  CategorySlug,
  CheckoutFormData,
  CustomerUser,
  OrderRecord,
  Product,
  ProductVariant,
} from './types/herbal.ts';

const LEGACY_CART_STORAGE_KEY = 'herbalstore_mvp_cart_v1';

function getUserCartStorageKey(customerId: string): string {
  return `herbalstore_cart_user_${customerId}`;
}

function loadCartForCustomer(customerId: string | null): CartItem[] {
  if (!customerId) return [];
  try {
    const raw = localStorage.getItem(getUserCartStorageKey(customerId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CartItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [products, setProducts] = useState<Product[]>(PRODUCTS);
  const [categories, setCategories] = useState<BodyCategory[]>(CATEGORIES);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [realtimeSyncTick, setRealtimeSyncTick] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'home' | 'product' | 'tracking' | 'login' | 'admin'>('home');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [activeCategory, setActiveCategory] = useState<CategorySlug | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [customer, setCustomer] = useState<CustomerUser | null>(null);
  const [thabibChatOpen, setThabibChatOpen] = useState(false);
  const [openChatAfterLogin, setOpenChatAfterLogin] = useState(false);
  const [loginRedirectReason, setLoginRedirectReason] = useState<string | null>(null);

  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartOwnerId, setCartOwnerId] = useState<string | null>(null);
  const [promoCode, setPromoCode] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [successOrder, setSuccessOrder] = useState<OrderRecord | null>(null);

  const [trackedOrder, setTrackedOrder] = useState<OrderRecord>(SEED_ORDER);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [policyTopic, setPolicyTopic] = useState<PolicyTopic | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  // Clean up legacy shared cart key once on mount
  useEffect(() => {
    try {
      sessionStorage.removeItem(LEGACY_CART_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Load isolated cart whenever the logged-in customer changes (new user starts with clear cart)
  useEffect(() => {
    const nextOwnerId = customer?.id ?? null;
    setCartItems(loadCartForCustomer(nextOwnerId));
    setCartOwnerId(nextOwnerId);
    setPromoCode('');
    setCartOpen(false);
    setCheckoutOpen(false);
  }, [customer?.id]);

  // Persist cart strictly under the active authenticated user's own storage key
  useEffect(() => {
    if (!cartOwnerId || cartOwnerId !== customer?.id) return;
    try {
      localStorage.setItem(getUserCartStorageKey(cartOwnerId), JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota issues
    }
  }, [cartItems, cartOwnerId, customer?.id]);

  // Subscribe to Server-Sent Events (/api/events) for live realtime dashboard & catalog sync
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/events');

    const refreshProducts = () => {
      fetch('/api/products', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { products?: Product[] } | null) => {
          if (data?.products) {
            setProducts(data.products);
            setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
          }
        })
        .catch(() => {});
    };

    const refreshCategories = () => {
      fetch('/api/categories', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { categories?: BodyCategory[] } | null) => {
          if (data?.categories) {
            setCategories(data.categories);
            setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
          }
        })
        .catch(() => {});
    };

    es.onopen = () => {
      setRealtimeConnected(true);
    };

    es.onerror = () => {
      setRealtimeConnected(false);
    };

    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as {
          type?: 'connected' | 'products_updated' | 'categories_updated' | 'orders_updated';
          action?: string;
          product?: Product;
        };
        if (payload.type === 'connected') {
          setRealtimeConnected(true);
        } else if (payload.type === 'products_updated') {
          if (payload.product && (payload.action === 'update' || payload.action === 'stock')) {
            const updatedProd = payload.product;
            setProducts((prev) =>
              prev.map((p) => (p.id === updatedProd.id ? updatedProd : p))
            );
            setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
          } else {
            refreshProducts();
          }
          setRealtimeSyncTick((t) => t + 1);
        } else if (payload.type === 'categories_updated') {
          refreshCategories();
          setRealtimeSyncTick((t) => t + 1);
        } else if (payload.type === 'orders_updated') {
          setRealtimeSyncTick((t) => t + 1);
          setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
        }
      } catch {
        // Ignore malformed SSE event
      }
    };

    return () => {
      es.close();
      setRealtimeConnected(false);
    };
  }, []);

  useEffect(() => {
    fetch('/api/categories')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { categories?: BodyCategory[] } | null) => {
        if (data?.categories && data.categories.length > 0) {
          setCategories(data.categories);
        }
      })
      .catch(() => {
        // Keep default categories if offline
      });

    fetch('/api/products')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { products?: Product[] } | null) => {
        if (data?.products && data.products.length > 0) {
          setProducts(data.products);
        }
      })
      .catch(() => {
        // Keep local catalog fallback if offline
      });

    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { customer?: CustomerUser | null } | null) => {
        if (data?.customer) {
          setCustomer(data.customer);
        }
      })
      .catch(() => {
        // Ignore offline auth check error
      });

    // Handle Google OAuth callback from Supabase redirect (?code=... or #access_token=...)
    const hasOAuthCallback =
      window.location.hash.includes('access_token=') ||
      window.location.search.includes('code=') ||
      window.location.search.includes('error_description=');

    if (hasOAuthCallback) {
      const searchParams = new URLSearchParams(window.location.search);
      const oauthErr = searchParams.get('error_description');
      if (oauthErr) {
        showToast(`Login Google dibatalkan: ${oauthErr}`);
        window.history.replaceState({}, document.title, window.location.pathname);
        return;
      }

      fetch('/api/auth/config')
        .then((r) => (r.ok ? r.json() : null))
        .then(
          async (
            cfg: { supabaseUrl?: string | null; supabaseAnonKey?: string | null } | null
          ) => {
            if (!cfg?.supabaseUrl || !cfg?.supabaseAnonKey) return;
            const supabase = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
            const { data } = await supabase.auth.getSession();
            const accessToken = data.session?.access_token;
            if (!accessToken) return;

            const verifyRes = await fetch('/api/auth/supabase-session', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ accessToken }),
            });
            const verifyData = (await verifyRes.json()) as { customer?: CustomerUser };
            if (verifyRes.ok && verifyData.customer) {
              setCustomer(verifyData.customer);
              setActiveView('home');
              const shouldOpenChat = sessionStorage.getItem(OPEN_CHAT_AFTER_OAUTH_KEY) === '1';
              sessionStorage.removeItem(OPEN_CHAT_AFTER_OAUTH_KEY);
              if (shouldOpenChat) {
                setThabibChatOpen(true);
              }
              showToast(`Selamat datang, ${verifyData.customer.name}!`);
            }
          }
        )
        .catch(() => {
          showToast('Gagal menyelesaikan login Google. Silakan coba lagi.');
        })
        .finally(() => {
          window.history.replaceState({}, document.title, window.location.pathname);
        });
    }
  }, []);

  const cartCount = cartItems.reduce((acc, item) => acc + item.qty, 0);

  const handleNavigateHome = (sectionId?: string) => {
    setActiveView('home');
    setSelectedProduct(null);
    if (sectionId) {
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectCategory = (slug: CategorySlug | 'all') => {
    setActiveCategory(slug);
    if (activeView !== 'home') {
      handleNavigateHome('katalog');
    }
  };

  const handleOpenProduct = (product: Product) => {
    setSelectedProduct(product);
    setActiveView('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddToCart = (product: Product, qty = 1, variant?: ProductVariant) => {
    const activeVariant = variant || product.variants?.[0];
    const availableStock = activeVariant ? activeVariant.stock : product.stock;
    if (availableStock <= 0) return;

    const unitPrice = activeVariant ? activeVariant.price : product.price;
    const variantLabel = activeVariant ? activeVariant.label : product.packageSize;
    const variantId = activeVariant?.id;

    setCartItems((prev) => {
      const idx = prev.findIndex(
        (it) => it.productId === product.id && it.variantId === variantId
      );
      if (idx >= 0) {
        const next = [...prev];
        const nextQty = Math.min(availableStock, next[idx].qty + qty);
        next[idx] = { ...next[idx], qty: nextQty, maxStock: availableStock };
        return next;
      }
      return [
        ...prev,
        {
          productId: product.id,
          variantId,
          name: product.name,
          variantLabel,
          registrationNumber: product.registrationNumber,
          price: unitPrice,
          qty: Math.min(availableStock, qty),
          maxStock: availableStock,
          image: product.image,
        },
      ];
    });

    setCartOpen(true);
    showToast(`${product.name} ditambahkan ke keranjang.`);
  };

  const handleUpdateQty = (productId: number, variantId: string | undefined, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.productId === productId && item.variantId === variantId) {
            const nextQty = Math.min(item.maxStock, item.qty + delta);
            return { ...item, qty: nextQty };
          }
          return item;
        })
        .filter((item) => item.qty > 0)
    );
  };

  const handleRemoveItem = (productId: number, variantId: string | undefined) => {
    setCartItems((prev) =>
      prev.filter((item) => !(item.productId === productId && item.variantId === variantId))
    );
  };

  const handleProceedCheckout = () => {
    if (cartItems.length === 0) return;
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  const handleSubmitOrder = async (form: CheckoutFormData, idempotencyKey: string) => {
    let createdOrder: OrderRecord | null = null;
    let updatedProducts: Product[] | null = null;

    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey,
          items: cartItems.map((it) => ({
            productId: it.productId,
            variantId: it.variantId,
            quantity: it.qty,
          })),
          form,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await response.json()) as {
          order?: OrderRecord;
          products?: Product[];
          error?: string;
        };
        if (!response.ok || !data.order) {
          throw new Error(data.error || 'Terjadi kesalahan saat membuat pesanan.');
        }
        createdOrder = data.order;
        updatedProducts = data.products || null;
      } else {
        const local = createOrderLocally(products, cartItems, form);
        createdOrder = local.order;
        updatedProducts = local.updatedProducts;
      }
    } catch (err) {
      if (err instanceof TypeError) {
        const local = createOrderLocally(products, cartItems, form);
        createdOrder = local.order;
        updatedProducts = local.updatedProducts;
      } else {
        throw err;
      }
    }

    if (updatedProducts) {
      setProducts(updatedProducts);
    }

    setCartItems([]);
    setPromoCode('');
    setCheckoutOpen(false);
    setTrackedOrder(createdOrder);
    setSuccessOrder(createdOrder);

    // Forward complete checked-out product list to store WhatsApp (08990615120) for follow-up
    const waUrl = buildOrderWhatsAppUrl(createdOrder);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    showToast('Pesanan diteruskan ke WhatsApp 0899-0615-120 untuk follow up.');
  };

  const handleLookupOrder = async (orderNumber: string) => {
    setLookupError(null);
    const cleaned = encodeURIComponent(orderNumber.replace(/^#/, ''));
    try {
      const res = await fetch(`/api/orders/${cleaned}`);
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as { order?: OrderRecord; error?: string };
        if (!res.ok || !data.order) {
          const localOrder = lookupOrderLocally(orderNumber);
          if (localOrder) {
            setTrackedOrder(localOrder);
            showToast(`Menampilkan status pengiriman ${localOrder.orderNumber}`);
            return;
          }
          setLookupError(data.error || 'Nomor pesanan tidak ditemukan.');
          return;
        }
        setTrackedOrder(data.order);
        showToast(`Menampilkan status pengiriman ${data.order.orderNumber}`);
        return;
      }
    } catch {
      // Fallback below
    }

    const localOrder = lookupOrderLocally(orderNumber);
    if (localOrder) {
      setTrackedOrder(localOrder);
      showToast(`Menampilkan status pengiriman ${localOrder.orderNumber}`);
    } else {
      setLookupError(`Pesanan ${orderNumber} tidak ditemukan. Periksa kembali nomor pesanan Anda.`);
    }
  };

  const handleUpdateInstruction = async (orderNumber: string, instruction: string) => {
    const cleaned = encodeURIComponent(orderNumber.replace(/^#/, ''));
    try {
      const res = await fetch(`/api/orders/${cleaned}/instruction`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as { order?: OrderRecord };
        if (res.ok && data.order) {
          setTrackedOrder(data.order);
          showToast('Instruksi kurir berhasil diperbarui.');
          return;
        }
      }
    } catch {
      // Fallback below
    }

    const updated = updateOrderInstructionLocally(orderNumber, instruction);
    if (updated) {
      setTrackedOrder(updated);
      showToast('Instruksi kurir berhasil diperbarui.');
    }
  };

  const handleConfirmDelivery = async (orderNumber: string) => {
    const cleaned = encodeURIComponent(orderNumber.replace(/^#/, ''));
    try {
      const res = await fetch(`/api/orders/${cleaned}/confirm-delivery`, {
        method: 'PATCH',
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as { order?: OrderRecord };
        if (res.ok && data.order) {
          setTrackedOrder(data.order);
          showToast('Terima kasih! Pesanan telah dikonfirmasi selesai.');
          return;
        }
      }
    } catch {
      // Fallback below
    }

    const updated = confirmDeliveryLocally(orderNumber);
    if (updated) {
      setTrackedOrder(updated);
      showToast('Terima kasih! Pesanan telah dikonfirmasi selesai.');
    }
  };

  const handleVerifyPaymentDemo = async (orderNumber: string) => {
    const cleaned = encodeURIComponent(orderNumber.replace(/^#/, ''));
    try {
      const res = await fetch(`/api/orders/${cleaned}/verify-payment`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-demo-action': 'simulated-payment',
        },
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as { order?: OrderRecord };
        if (res.ok && data.order) {
          setTrackedOrder(data.order);
          showToast('Pembayaran terverifikasi! Paket kini dalam pengiriman ekspedisi.');
          return;
        }
      }
    } catch {
      // Fallback below
    }

    const updated = verifyPaymentLocally(orderNumber);
    if (updated) {
      setTrackedOrder(updated);
      showToast('Pembayaran terverifikasi! Paket kini dalam pengiriman ekspedisi.');
    }
  };

  const handleTrackFromSuccess = (orderNumber: string) => {
    setSuccessOrder(null);
    setActiveView('tracking');
    handleLookupOrder(orderNumber);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyPromoCode = (code: string) => {
    navigator.clipboard?.writeText(code);
    setPromoCode(code);
    showToast(`Kode promo ${code} disalin & siap dipakai di keranjang!`);
  };

  const handleNavigateLogin = (reason?: string) => {
    setLoginRedirectReason(reason || null);
    setActiveView('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRequireLoginForThabib = () => {
    setThabibChatOpen(false);
    setOpenChatAfterLogin(true);
    handleNavigateLogin(
      'Silakan masuk atau daftar akun terlebih dahulu untuk mulai berkonsultasi dengan AI Thabib Assistant.'
    );
  };

  const handleAuthSuccess = (loggedInCustomer: CustomerUser) => {
    setCustomer(loggedInCustomer);
    setLoginRedirectReason(null);
    setActiveView('home');
    if (openChatAfterLogin) {
      setOpenChatAfterLogin(false);
      setThabibChatOpen(true);
    }
    showToast(`Selamat datang, ${loggedInCustomer.name}!`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // Ignore network errors on logout
    }
    setCustomer(null);
    setCartOwnerId(null);
    setCartItems([]);
    setPromoCode('');
    setCartOpen(false);
    setCheckoutOpen(false);
    setThabibChatOpen(false);
    setOpenChatAfterLogin(false);
    showToast('Anda telah keluar dari akun.');
  };

  const relatedProducts = selectedProduct
    ? products
        .filter((p) => p.id !== selectedProduct.id && p.stock > 0)
        .slice(0, 4)
    : [];

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex flex-col bg-surface-base text-[#1A2E26]">
      <Header
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        onNavigateHome={handleNavigateHome}
        onNavigateTracking={() => {
          setActiveView('tracking');
          setLookupError(null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onNavigateLogin={() => {
          setOpenChatAfterLogin(false);
          handleNavigateLogin();
        }}
        onNavigateAdmin={() => {
          setActiveView('admin');
          setThabibChatOpen(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onLogout={handleLogout}
        customer={customer}
        activeView={activeView}
      />

      {activeView === 'home' && (
        <HomeStorefront
          products={products}
          categories={categories}
          activeCategory={activeCategory}
          searchQuery={searchQuery}
          onSelectCategory={handleSelectCategory}
          onClearSearch={() => setSearchQuery('')}
          onResetFilters={() => {
            setSearchQuery('');
            setActiveCategory('all');
          }}
          onAddToCart={(product) => handleAddToCart(product, 1)}
          onOpenProduct={handleOpenProduct}
          onCopyPromoCode={handleCopyPromoCode}
        />
      )}

      {activeView === 'product' && selectedProduct && (
        <ProductDetailView
          product={
            products.find((p) => p.id === selectedProduct.id) || selectedProduct
          }
          relatedProducts={relatedProducts}
          onBack={() => handleNavigateHome('katalog')}
          onAddToCart={handleAddToCart}
          onOpenProduct={handleOpenProduct}
        />
      )}

      {activeView === 'tracking' && (
        <OrderTrackingPage
          order={trackedOrder}
          lookupError={lookupError}
          onLookupOrder={handleLookupOrder}
          onUpdateInstruction={handleUpdateInstruction}
          onConfirmDelivery={handleConfirmDelivery}
          onVerifyPaymentDemo={handleVerifyPaymentDemo}
          onBackHome={() => handleNavigateHome()}
        />
      )}

      {activeView === 'login' && (
        <CustomerAuthPage
          redirectReason={loginRedirectReason}
          openChatAfterLogin={openChatAfterLogin}
          onAuthSuccess={handleAuthSuccess}
          onBackHome={() => {
            setOpenChatAfterLogin(false);
            setLoginRedirectReason(null);
            handleNavigateHome();
          }}
        />
      )}

      {activeView === 'admin' && (
        <AdminDashboardPage
          products={products}
          categories={categories}
          realtimeConnected={realtimeConnected}
          realtimeSyncTick={realtimeSyncTick}
          lastSyncedAt={lastSyncedAt}
          onProductsUpdated={setProducts}
          onCategoriesUpdated={setCategories}
          onOpenProduct={handleOpenProduct}
          onBackHome={() => handleNavigateHome()}
          onShowToast={showToast}
        />
      )}

      <Footer
        onSelectCategory={(slug) => {
          setActiveCategory(slug);
          handleNavigateHome('katalog');
        }}
        onNavigateHome={handleNavigateHome}
        onNavigateTracking={() => {
          setActiveView('tracking');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenPolicyModal={setPolicyTopic}
      />

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        promoCode={promoCode}
        onApplyPromoCode={setPromoCode}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onProceedCheckout={handleProceedCheckout}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={cartItems}
        initialPromoCode={promoCode}
        onClose={() => setCheckoutOpen(false)}
        onSubmitOrder={handleSubmitOrder}
      />

      <OrderSuccessModal
        order={successOrder}
        onClose={() => setSuccessOrder(null)}
        onTrackOrder={handleTrackFromSuccess}
      />

      <PolicyModal topic={policyTopic} onClose={() => setPolicyTopic(null)} />

      {/* Floating AI Thabib Assistant */}
      {activeView !== 'login' && activeView !== 'admin' && (
        <ThabibChatWidget
          customer={customer}
          open={thabibChatOpen}
          onOpenChange={setThabibChatOpen}
          onRequireLogin={handleRequireLoginForThabib}
          products={products}
          cartItems={cartItems}
          onOpenProduct={handleOpenProduct}
          onAddToCart={(product) => handleAddToCart(product, 1)}
        />
      )}

      {/* Subtle Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 right-5 z-50 max-w-sm bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-xl shadow-xl border border-slate-700 flex items-center gap-2.5 no-print"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="flex-1">{toastMessage}</span>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
