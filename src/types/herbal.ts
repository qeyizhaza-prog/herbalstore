export type CategorySlug = string;

export interface BodyCategory {
  slug: CategorySlug;
  name: string;
  shortDesc: string;
  description: string;
  badgeClass: string;
  iconBgClass: string;
  iconTextClass: string;
}

export interface ProductVariant {
  id: string;
  label: string;
  price: number;
  stock: number;
}

export interface Product {
  id: number;
  slug: string;
  name: string;
  brand: string;
  category: CategorySlug;
  categoryLabel: string;
  shortBenefit: string;
  description: string;
  price: number;
  stock: number;
  packageSize: string;
  registrationNumber: string;
  image: string;
  composition: string[];
  usageInstruction: string;
  warnings: string;
  storage: string;
  batchCode: string;
  expiryDate: string;
  variants?: ProductVariant[];
}

export interface CartItem {
  productId: number;
  variantId?: string;
  name: string;
  variantLabel: string;
  registrationNumber: string;
  price: number;
  qty: number;
  maxStock: number;
  image: string;
}

export type ShippingMethod = 'regular' | 'express';
export type PaymentMethod = 'qris' | 'va_bca' | 'va_mandiri';

export interface CheckoutFormData {
  customerName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  notes: string;
  shippingMethod: ShippingMethod;
  paymentMethod: PaymentMethod;
  promoCode: string;
}

export type OrderStatus =
  | 'Menunggu Pembayaran'
  | 'Diproses'
  | 'Dalam Pengiriman Ekspedisi'
  | 'Selesai'
  | 'Dibatalkan';

export type PaymentStatus =
  | 'Belum Dibayar'
  | 'Menunggu Verifikasi'
  | 'Dibayar';

export interface OrderMilestone {
  id: string;
  title: string;
  timestamp: string;
  description: string;
  completed: boolean;
  active?: boolean;
}

export interface OrderItemSnapshot {
  productId: number;
  productName: string;
  variantLabel: string;
  registrationNumber: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  image: string;
}

export interface OrderRecord {
  orderNumber: string;
  createdAtLabel: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  vaNumber: string;
  shippingMethod: ShippingMethod;
  courierName: string;
  awbNumber: string;
  estimatedArrival: string;
  driverName: string;
  driverHub: string;
  driverPhone: string;
  deliveryInstruction: string;
  customerName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  subtotal: number;
  shippingCost: number;
  discount: number;
  total: number;
  lastSyncedLabel: string;
  items: OrderItemSnapshot[];
  milestones: OrderMilestone[];
}

export interface CustomerUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
}

export interface ThabibQuotaInfo {
  limit: number;
  used: number;
  remaining: number;
  resetAt: string | null;
  windowHours: number;
}

export interface ThabibChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  recommendedProductIds?: number[];
  isError?: boolean;
  retryPrompt?: string;
}

export interface CreateProductInput {
  name: string;
  brand: string;
  category: CategorySlug;
  shortBenefit: string;
  description: string;
  price: number;
  stock: number;
  packageSize: string;
  registrationNumber: string;
  image: string;
  composition: string[];
  usageInstruction: string;
  warnings: string;
  storage: string;
  batchCode: string;
  expiryDate: string;
  variants?: Array<{ label: string; price: number; stock: number }>;
}

export type StaffRole = 'super_admin' | 'admin' | 'kasir' | 'pimpinan';

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  active: boolean;
  createdAt: string;
}

export interface CreateCategoryInput {
  name: string;
  slug?: string;
  shortDesc: string;
  description: string;
  colorTheme?: 'emerald' | 'rose' | 'cyan' | 'amber' | 'indigo' | 'purple' | 'teal';
}

export interface SalesAnalyticsReport {
  totalOrders: number;
  paidOrders: number;
  pendingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  potentialRevenue: number;
  averageOrderValue: number;
  paymentConversionRate: number;
  topProducts: Array<{
    productId: number;
    name: string;
    unitsSold: number;
    revenue: number;
    currentStock: number;
  }>;
  categoryBreakdown: Array<{
    categoryLabel: string;
    unitsSold: number;
    revenue: number;
    productCount: number;
  }>;
  lowStockProducts: Array<{
    id: number;
    name: string;
    stock: number;
    price: number;
  }>;
  marketingRecommendations: Array<{
    title: string;
    priority: 'Tinggi' | 'Sedang' | 'Peluang';
    action: string;
    impact: string;
  }>;
}
