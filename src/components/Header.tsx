import {
  LogIn,
  LogOut,
  Menu,
  PackageSearch,
  Search,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  User,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { CustomerUser } from '../types/herbal.ts';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  cartCount: number;
  onOpenCart: () => void;
  onNavigateHome: (sectionId?: string) => void;
  onNavigateTracking: () => void;
  onNavigateLogin: () => void;
  onNavigateAdmin: () => void;
  onLogout: () => void;
  customer: CustomerUser | null;
  activeView: 'home' | 'product' | 'tracking' | 'login' | 'admin';
}

export function Header({
  searchQuery,
  onSearchChange,
  cartCount,
  onOpenCart,
  onNavigateHome,
  onNavigateTracking,
  onNavigateLogin,
  onNavigateAdmin,
  onLogout,
  customer,
  activeView,
}: HeaderProps) {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleMobileNav = (action: () => void) => {
    setMobileMenuOpen(false);
    setMobileSearchOpen(false);
    action();
  };

  return (
    <>
      <aside
        className="bg-herbal-900 text-herbal-100 text-[11px] sm:text-xs py-1.5 sm:py-2 px-3 sm:px-4 border-b border-herbal-800/60 no-print"
        aria-label="Informasi Jaminan Mutu"
      >
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-1.5 sm:gap-2">
          <div className="flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-center sm:text-left">
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-semibold bg-herbal-600 text-white tracking-wide uppercase shrink-0">
              BPOM
            </span>
            <span className="leading-snug">
              Herbal alami terdaftar resmi. Gratis ongkir min. Rp 150.000.
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-4 text-xs text-herbal-200 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateHome('edukasi')}
              className="hover:text-white transition-colors flex items-center gap-1 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-herbal-500" />
              Panduan Konsumsi Aman
            </button>
            <span className="hidden md:inline text-herbal-700" aria-hidden="true">
              |
            </span>
            <span className="hidden md:inline whitespace-nowrap">
              Layanan Pelanggan: 08.00 - 17.00 WIB
            </span>
            <span className="text-herbal-700" aria-hidden="true">
              |
            </span>
            <button
              type="button"
              onClick={onNavigateAdmin}
              className={`inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                activeView === 'admin' ? 'text-emerald-300 font-semibold' : 'hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-emerald-400" />
              Mode Admin
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-surface-border shadow-xs no-print">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-15 sm:h-20 gap-2 sm:gap-5">
            {/* Brand Logo */}
            <button
              type="button"
              onClick={() => handleMobileNav(() => onNavigateHome())}
              className="flex items-center gap-2 sm:gap-2.5 shrink-0 min-w-0 group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-herbal-600 rounded-xl p-1 -ml-1"
            >
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-herbal-600 flex items-center justify-center text-white shadow-md shadow-herbal-600/20 group-hover:bg-herbal-700 transition shrink-0">
                <Sprout className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-base sm:text-xl font-bold tracking-tight text-herbal-dark flex items-center whitespace-nowrap">
                  Herbal<span className="text-herbal-600">Store</span>
                </span>
                <span className="hidden sm:block text-[10px] tracking-wider text-neutral-500 uppercase font-medium whitespace-nowrap">
                  Katalog Terpercaya
                </span>
              </div>
            </button>

            {/* Desktop Search */}
            <div className="flex-1 max-w-lg mx-2 hidden md:block">
              <div className="relative">
                <label className="sr-only" htmlFor="desktop-search-input">
                  Cari produk herbal
                </label>
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Search className="w-4 h-4" />
                </div>
                <input
                  id="desktop-search-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    onSearchChange(e.target.value);
                    if (activeView !== 'home') {
                      onNavigateHome('katalog');
                    }
                  }}
                  placeholder="Cari nama produk herbal, temulawak, madu, habbatussauda..."
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-full text-sm placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600 focus:border-transparent transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Bersihkan pencarian"
                    onClick={() => onSearchChange('')}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Right Nav & Actions */}
            <nav aria-label="Navigasi Utama" className="flex items-center gap-1.5 sm:gap-3 lg:gap-5 shrink-0">
              <ul className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-700">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateHome('kategori')}
                    className="hover:text-herbal-600 transition-colors whitespace-nowrap"
                  >
                    Sistem Tubuh
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateHome('katalog')}
                    className="hover:text-herbal-600 transition-colors whitespace-nowrap"
                  >
                    Katalog Pilihan
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateHome('promo')}
                    className="hover:text-herbal-600 transition-colors whitespace-nowrap"
                  >
                    Promo
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigateHome('edukasi')}
                    className="hover:text-herbal-600 transition-colors whitespace-nowrap"
                  >
                    Transparansi
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onNavigateTracking}
                    className={`transition-colors whitespace-nowrap ${
                      activeView === 'tracking'
                        ? 'text-herbal-700 font-semibold underline underline-offset-4'
                        : 'hover:text-herbal-600'
                    }`}
                  >
                    Lacak Pesanan
                  </button>
                </li>
              </ul>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Mobile Search Toggle */}
                <button
                  type="button"
                  aria-label="Buka pencarian"
                  onClick={() => {
                    setMobileSearchOpen((prev) => !prev);
                    setMobileMenuOpen(false);
                  }}
                  className="md:hidden p-2 text-slate-600 hover:text-herbal-600 rounded-xl hover:bg-slate-100"
                >
                  <Search className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>

                {/* Customer Auth Button */}
                {customer ? (
                  <div className="flex items-center gap-1 sm:gap-1.5 pl-1 pr-1 sm:pl-1.5 sm:pr-1.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700">
                    {customer.avatarUrl ? (
                      <img
                        src={customer.avatarUrl}
                        alt={customer.name}
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <span className="w-5 h-5 rounded-full bg-herbal-600 text-white flex items-center justify-center shrink-0">
                        <User className="w-3 h-3" />
                      </span>
                    )}
                    <span className="hidden sm:inline max-w-24 truncate">
                      {customer.name.split(' ')[0]}
                    </span>
                    <button
                      type="button"
                      onClick={onLogout}
                      title="Keluar akun"
                      aria-label="Keluar akun"
                      className="p-1 rounded-full text-slate-500 hover:text-rose-600 hover:bg-white transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleMobileNav(onNavigateLogin)}
                    className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-semibold border transition-all whitespace-nowrap ${
                      activeView === 'login'
                        ? 'bg-herbal-600 text-white border-herbal-600'
                        : 'bg-white text-slate-700 hover:text-herbal-700 hover:bg-herbal-50 border-slate-200'
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Masuk</span>
                  </button>
                )}

                {/* Cart Button */}
                <button
                  type="button"
                  aria-label="Buka keranjang belanja"
                  onClick={() => handleMobileNav(onOpenCart)}
                  className="relative flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full bg-herbal-50 text-herbal-700 hover:bg-herbal-100 border border-herbal-200/80 transition-all font-medium text-xs sm:text-sm focus-visible:ring-2 focus-visible:ring-herbal-500 focus:outline-none whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4 text-herbal-600" />
                  <span className="hidden sm:inline">Keranjang</span>
                  <span className="inline-flex items-center justify-center min-w-4.5 h-4.5 sm:min-w-5 sm:h-5 px-1 text-[11px] sm:text-xs font-bold text-white bg-herbal-600 rounded-full tabular-nums">
                    {cartCount}
                  </span>
                </button>

                {/* Mobile Hamburger Menu Button */}
                <button
                  type="button"
                  aria-label={mobileMenuOpen ? 'Tutup menu' : 'Buka menu navigasi'}
                  onClick={() => {
                    setMobileMenuOpen((prev) => !prev);
                    setMobileSearchOpen(false);
                  }}
                  className="lg:hidden p-2 rounded-xl text-slate-700 hover:bg-slate-100 border border-slate-200/80"
                >
                  {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                </button>
              </div>
            </nav>
          </div>

          {/* Mobile Search Bar */}
          {mobileSearchOpen && (
            <div className="pb-3 md:hidden">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => {
                    onSearchChange(e.target.value);
                    if (activeView !== 'home') {
                      onNavigateHome('katalog');
                    }
                  }}
                  placeholder="Cari kapsul, madu, ekstrak herbal..."
                  className="w-full pl-9 pr-9 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-herbal-600 focus:bg-white"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Bersihkan pencarian"
                    onClick={() => onSearchChange('')}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mobile Dropdown Menu */}
          {mobileMenuOpen && (
            <div className="pb-4 pt-2 border-t border-slate-100 lg:hidden space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleMobileNav(() => onNavigateHome('kategori'))}
                  className="px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-herbal-50 hover:text-herbal-700"
                >
                  Sistem Tubuh
                </button>
                <button
                  type="button"
                  onClick={() => handleMobileNav(() => onNavigateHome('katalog'))}
                  className="px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-herbal-50 hover:text-herbal-700"
                >
                  Katalog Pilihan
                </button>
                <button
                  type="button"
                  onClick={() => handleMobileNav(() => onNavigateHome('promo'))}
                  className="px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-herbal-50 hover:text-herbal-700"
                >
                  Promo
                </button>
                <button
                  type="button"
                  onClick={() => handleMobileNav(() => onNavigateHome('edukasi'))}
                  className="px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-herbal-50 hover:text-herbal-700"
                >
                  Transparansi BPOM
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleMobileNav(onNavigateTracking)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                    activeView === 'tracking'
                      ? 'bg-herbal-50 text-herbal-700 border-herbal-200'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <PackageSearch className="w-3.5 h-3.5 text-herbal-600" />
                  Lacak Pesanan
                </button>
                <button
                  type="button"
                  onClick={() => handleMobileNav(onNavigateAdmin)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                    activeView === 'admin'
                      ? 'bg-herbal-900 text-white border-herbal-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5 text-herbal-600" />
                  Mode Admin
                </button>
              </div>
            </div>
          )}
        </div>
      </header>
    </>
  );
}
