import { CATEGORIES, PRODUCTS, SEED_ORDER } from '../data/catalog.ts';
import type {
  BodyCategory,
  CheckoutFormData,
  CreateCategoryInput,
  CreateProductInput,
  OrderItemSnapshot,
  OrderMilestone,
  OrderRecord,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductVariant,
  SalesAnalyticsReport,
} from '../types/herbal.ts';
import { calculateOrderTotals } from '../utils/pricing.ts';
import { fallbackToAnonKey, getSupabase, isSupabaseConfigured } from './supabaseClient.ts';

// In-memory cache, overrides & fallback store
const inMemoryCategories: BodyCategory[] = CATEGORIES.map((c) => ({ ...c }));
const deletedCategorySlugs = new Set<string>();

const inMemoryProducts: Product[] = PRODUCTS.map((p) => ({
  ...p,
  variants: p.variants ? p.variants.map((v) => ({ ...v })) : undefined,
}));
const productOverrides = new Map<number, Partial<Product>>();
const deletedProductIds = new Set<number>();

const inMemoryOrders = new Map<string, OrderRecord>();
const inMemoryIdempotency = new Map<string, OrderRecord>();

const CATEGORY_THEME_MAP: Record<
  NonNullable<CreateCategoryInput['colorTheme']>,
  { badgeClass: string; iconBgClass: string; iconTextClass: string }
> = {
  emerald: {
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    iconBgClass: 'bg-emerald-100/70',
    iconTextClass: 'text-emerald-700',
  },
  rose: {
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    iconBgClass: 'bg-rose-100/70',
    iconTextClass: 'text-rose-600',
  },
  cyan: {
    badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    iconBgClass: 'bg-cyan-100/70',
    iconTextClass: 'text-cyan-700',
  },
  amber: {
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    iconBgClass: 'bg-amber-100/70',
    iconTextClass: 'text-amber-700',
  },
  indigo: {
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    iconBgClass: 'bg-indigo-100/70',
    iconTextClass: 'text-indigo-700',
  },
  purple: {
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    iconBgClass: 'bg-purple-100/70',
    iconTextClass: 'text-purple-700',
  },
  teal: {
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    iconBgClass: 'bg-teal-100/70',
    iconTextClass: 'text-teal-800',
  },
};

function normalizeOrderKey(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  return cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
}

// Initialize seed order in memory
inMemoryOrders.set(normalizeOrderKey(SEED_ORDER.orderNumber), {
  ...SEED_ORDER,
  items: SEED_ORDER.items.map((i) => ({ ...i })),
  milestones: SEED_ORDER.milestones.map((m) => ({ ...m })),
});

export interface DatabaseAdapter {
  isConfigured: boolean;
  getCategories: () => Promise<BodyCategory[]>;
  createCategory: (
    input: CreateCategoryInput
  ) => Promise<{ category: BodyCategory; categories: BodyCategory[]; persistedToSupabase: boolean }>;
  deleteCategory: (slug: string) => Promise<{ deleted: boolean; categories: BodyCategory[] }>;
  getProducts: () => Promise<Product[]>;
  createProduct: (
    input: CreateProductInput
  ) => Promise<{ product: Product; products: Product[]; persistedToSupabase: boolean; warning?: string }>;
  updateProduct: (
    productId: number,
    input: CreateProductInput
  ) => Promise<{ product: Product; products: Product[]; persistedToSupabase: boolean } | null>;
  updateProductStock: (
    productId: number,
    stock: number,
    price?: number
  ) => Promise<{ product: Product; products: Product[] } | null>;
  deleteProduct: (productId: number) => Promise<{ deleted: boolean; products: Product[] }>;
  listOrders: () => Promise<OrderRecord[]>;
  followUpOrder: (
    orderNumber: string,
    patch: {
      status?: OrderStatus;
      paymentStatus?: PaymentStatus;
      courierName?: string;
      awbNumber?: string;
      note?: string;
      actorName?: string;
    }
  ) => Promise<OrderRecord | null>;
  getSalesAnalytics: () => Promise<SalesAnalyticsReport>;
  getOrder: (orderNumber: string) => Promise<OrderRecord | null>;
  createOrder: (
    items: Array<{ productId: number; variantId?: string; quantity: number }>,
    form: CheckoutFormData,
    idempotencyKey?: string
  ) => Promise<{ order: OrderRecord; products: Product[] }>;
  updateInstruction: (orderNumber: string, instruction: string) => Promise<OrderRecord | null>;
  confirmDelivery: (orderNumber: string) => Promise<OrderRecord | null>;
  verifyPayment: (orderNumber: string) => Promise<OrderRecord | null>;
}

// Convert Supabase DB product row to application Product model
function mapDbProductToModel(row: any): Product {
  const variants = Array.isArray(row.product_variants)
    ? row.product_variants.map((v: any) => ({
        id: String(v.id),
        label: String(v.label),
        price: Number(v.price),
        stock: Number(v.stock),
      }))
    : undefined;

  let composition: string[] = [];
  if (Array.isArray(row.composition)) {
    composition = row.composition.map(String);
  } else if (typeof row.composition === 'string') {
    try {
      composition = JSON.parse(row.composition);
    } catch {
      composition = [row.composition];
    }
  }

  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    brand: String(row.brand),
    category: row.category_slug,
    categoryLabel: String(row.category_label),
    shortBenefit: String(row.short_benefit),
    description: String(row.description),
    price: Number(row.price),
    stock: Number(row.stock),
    packageSize: String(row.package_size),
    registrationNumber: String(row.registration_number),
    image: String(row.image),
    composition,
    usageInstruction: String(row.usage_instruction),
    warnings: String(row.warnings),
    storage: String(row.storage),
    batchCode: String(row.batch_code),
    expiryDate: String(row.expiry_date),
    variants: variants && variants.length > 0 ? variants : undefined,
  };
}

// Convert Supabase DB order rows to application OrderRecord model
function mapDbOrderToRecord(
  orderRow: any,
  itemRows: any[],
  milestoneRows: any[]
): OrderRecord {
  const items: OrderItemSnapshot[] = itemRows.map((it) => ({
    productId: Number(it.product_id),
    productName: String(it.product_name),
    variantLabel: String(it.variant_label),
    registrationNumber: String(it.registration_number),
    unitPrice: Number(it.unit_price),
    quantity: Number(it.quantity),
    lineTotal: Number(it.line_total),
    image: String(it.image),
  }));

  const milestones: OrderMilestone[] = milestoneRows.map((m) => ({
    id: String(m.id),
    title: String(m.title),
    timestamp: String(m.timestamp),
    description: String(m.description),
    completed: Boolean(m.completed),
    active: Boolean(m.active),
  }));

  return {
    orderNumber: String(orderRow.order_number),
    createdAtLabel: String(orderRow.created_at_label),
    status: orderRow.status,
    paymentStatus: orderRow.payment_status,
    paymentMethod: orderRow.payment_method,
    vaNumber: String(orderRow.va_number),
    shippingMethod: orderRow.shipping_method,
    courierName: String(orderRow.courier_name),
    awbNumber: String(orderRow.awb_number),
    estimatedArrival: String(orderRow.estimated_arrival),
    driverName: String(orderRow.driver_name),
    driverHub: String(orderRow.driver_hub),
    driverPhone: String(orderRow.driver_phone),
    deliveryInstruction: String(orderRow.delivery_instruction),
    customerName: String(orderRow.customer_name),
    phone: String(orderRow.phone),
    address: String(orderRow.address),
    city: String(orderRow.city),
    postalCode: String(orderRow.postal_code),
    subtotal: Number(orderRow.subtotal),
    shippingCost: Number(orderRow.shipping_cost),
    discount: Number(orderRow.discount),
    total: Number(orderRow.total),
    lastSyncedLabel: String(orderRow.last_synced_label),
    items,
    milestones,
  };
}

export const db: DatabaseAdapter = {
  get isConfigured() {
    return isSupabaseConfigured();
  },

  async getCategories(): Promise<BodyCategory[]> {
    const supabase = getSupabase();
    if (!supabase) {
      return inMemoryCategories.filter((c) => !deletedCategorySlugs.has(c.slug));
    }

    try {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('sort_order', { ascending: true });

      if (error || !data || data.length === 0) {
        return inMemoryCategories.filter((c) => !deletedCategorySlugs.has(c.slug));
      }

      const dbCats: BodyCategory[] = data
        .filter((row: any) => !deletedCategorySlugs.has(String(row.slug)))
        .map((row: any) => ({
          slug: String(row.slug),
          name: String(row.name),
          shortDesc: String(row.short_desc),
          description: String(row.description),
          badgeClass: String(row.badge_class),
          iconBgClass: String(row.icon_bg_class),
          iconTextClass: String(row.icon_text_class),
        }));

      const dbSlugs = new Set(dbCats.map((c) => c.slug));
      const extras = inMemoryCategories.filter(
        (c) => !dbSlugs.has(c.slug) && !deletedCategorySlugs.has(c.slug)
      );
      return [...dbCats, ...extras];
    } catch {
      return inMemoryCategories.filter((c) => !deletedCategorySlugs.has(c.slug));
    }
  },

  async createCategory(input: CreateCategoryInput): Promise<{
    category: BodyCategory;
    categories: BodyCategory[];
    persistedToSupabase: boolean;
  }> {
    const name = input.name.trim();
    if (name.length < 2) {
      throw new Error('Nama kategori minimal 2 karakter.');
    }
    const rawSlug = (input.slug || name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const slug = rawSlug || `kategori-${Date.now().toString(36).slice(-4)}`;

    const existingList = await this.getCategories();
    if (existingList.some((c) => c.slug === slug)) {
      throw new Error(`Kategori dengan slug "${slug}" sudah ada.`);
    }

    const theme = CATEGORY_THEME_MAP[input.colorTheme || 'emerald'] || CATEGORY_THEME_MAP.emerald;
    const category: BodyCategory = {
      slug,
      name,
      shortDesc: input.shortDesc.trim() || name,
      description:
        input.description.trim() ||
        `Pilihan produk herbal terpercaya untuk mendukung kesehatan ${name.toLowerCase()}.`,
      badgeClass: theme.badgeClass,
      iconBgClass: theme.iconBgClass,
      iconTextClass: theme.iconTextClass,
    };

    deletedCategorySlugs.delete(slug);
    inMemoryCategories.push(category);

    let persistedToSupabase = false;
    const supabase = getSupabase();
    if (supabase) {
      try {
        const { error } = await supabase.from('categories').insert({
          slug: category.slug,
          name: category.name,
          short_desc: category.shortDesc,
          description: category.description,
          badge_class: category.badgeClass,
          icon_bg_class: category.iconBgClass,
          icon_text_class: category.iconTextClass,
          sort_order: existingList.length + 1,
        });
        if (!error) persistedToSupabase = true;
      } catch (err) {
        console.warn('[Admin] Supabase createCategory failed:', err);
      }
    }

    const categories = await this.getCategories();
    return { category, categories, persistedToSupabase };
  },

  async deleteCategory(slug: string): Promise<{ deleted: boolean; categories: BodyCategory[] }> {
    const cleanSlug = slug.trim().toLowerCase();
    deletedCategorySlugs.add(cleanSlug);
    const idx = inMemoryCategories.findIndex((c) => c.slug === cleanSlug);
    if (idx >= 0) inMemoryCategories.splice(idx, 1);

    const supabase = getSupabase();
    if (supabase) {
      try {
        await supabase.from('categories').delete().eq('slug', cleanSlug);
      } catch (err) {
        console.warn('[Admin] Supabase deleteCategory failed:', err);
      }
    }

    const categories = await this.getCategories();
    return { deleted: true, categories };
  },

  async getProducts(): Promise<Product[]> {
    const applyLocalMutations = (list: Product[]): Product[] =>
      list
        .filter((p) => !deletedProductIds.has(p.id))
        .map((p) => {
          const ov = productOverrides.get(p.id);
          return ov ? { ...p, ...ov } : p;
        });

    const supabase = getSupabase();
    if (!supabase) {
      return applyLocalMutations(inMemoryProducts);
    }

    try {
      let { data, error } = await supabase
        .from('products')
        .select('*, product_variants(*)')
        .order('id', { ascending: true });

      if (error?.message?.toLowerCase().includes('invalid api key')) {
        const anonClient = fallbackToAnonKey();
        if (anonClient) {
          const retry = await anonClient
            .from('products')
            .select('*, product_variants(*)')
            .order('id', { ascending: true });
          data = retry.data;
          error = retry.error;
        }
      }

      if (error || !data || data.length === 0) {
        console.warn('Supabase products fetch failed or empty; using catalog fallback.', error?.message);
        return applyLocalMutations(inMemoryProducts);
      }

      const mapped = data.map(mapDbProductToModel);
      const dbIds = new Set(mapped.map((p) => p.id));
      const extras = inMemoryProducts.filter((p) => p.id > 100000 && !dbIds.has(p.id));
      return applyLocalMutations([...mapped, ...extras]);
    } catch (err) {
      console.error('Error fetching products from Supabase:', err);
      return applyLocalMutations(inMemoryProducts);
    }
  },

  async createProduct(input: CreateProductInput): Promise<{
    product: Product;
    products: Product[];
    persistedToSupabase: boolean;
    warning?: string;
  }> {
    const currentProducts = await this.getProducts();
    const allCategories = await this.getCategories();
    const categoryMeta = allCategories.find((c) => c.slug === input.category) || allCategories[0];
    const baseSlug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const slug = `${baseSlug || 'produk-herbal'}-${Date.now().toString(36).slice(-4)}`;

    const nextId = Math.max(0, ...currentProducts.map((p) => p.id), ...inMemoryProducts.map((p) => p.id)) + 1;

    const normalizedVariants: ProductVariant[] | undefined =
      input.variants && input.variants.length > 0
        ? input.variants.map((v, idx) => ({
            id: `${nextId}-v${idx + 1}-${Date.now().toString(36).slice(-3)}`,
            label: v.label.trim(),
            price: Math.max(0, Math.round(Number(v.price) || 0)),
            stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
          }))
        : undefined;

    const totalStock = normalizedVariants
      ? normalizedVariants.reduce((sum, v) => sum + v.stock, 0)
      : Math.max(0, Math.floor(Number(input.stock) || 0));

    const basePrice = normalizedVariants
      ? normalizedVariants[0].price
      : Math.max(0, Math.round(Number(input.price) || 0));

    const defaultImage =
      'https://images.unsplash.com/photo-1512069772995-ec65ed45afd6?auto=format&fit=crop&w=800&q=80';

    const newProduct: Product = {
      id: nextId,
      slug,
      name: input.name.trim(),
      brand: input.brand.trim() || 'HerbalStore Nusantara',
      category: categoryMeta.slug,
      categoryLabel: categoryMeta.name,
      shortBenefit: input.shortBenefit.trim(),
      description: input.description.trim(),
      price: basePrice,
      stock: totalStock,
      packageSize: input.packageSize.trim() || (normalizedVariants?.[0]?.label ?? '60 Kapsul'),
      registrationNumber: input.registrationNumber.trim() || 'BPOM TR (Dalam Proses)',
      image: input.image.trim() || defaultImage,
      composition:
        input.composition.length > 0
          ? input.composition.map((c) => c.trim()).filter(Boolean)
          : ['Ekstrak herbal alami pilihan terstandar'],
      usageInstruction:
        input.usageInstruction.trim() || 'Dewasa: 2 kali sehari 1 kapsul setelah makan.',
      warnings:
        input.warnings.trim() ||
        'Simpan jauh dari jangkauan anak-anak. Konsultasikan dengan dokter jika sedang hamil, menyusui, atau mengonsumsi obat resep.',
      storage:
        input.storage.trim() ||
        'Simpan di tempat sejuk dan kering (di bawah 30°C), terlindung dari sinar matahari langsung.',
      batchCode: input.batchCode.trim() || `HBS-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      expiryDate: input.expiryDate.trim() || 'Desember 2028',
      variants: normalizedVariants,
    };

    let persistedToSupabase = false;
    let warning: string | undefined;

    const supabase = getSupabase();
    if (supabase) {
      try {
        const { data: insertedRow, error: insertErr } = await supabase
          .from('products')
          .insert({
            slug: newProduct.slug,
            name: newProduct.name,
            brand: newProduct.brand,
            category_slug: newProduct.category,
            category_label: newProduct.categoryLabel,
            short_benefit: newProduct.shortBenefit,
            description: newProduct.description,
            price: newProduct.price,
            stock: newProduct.stock,
            package_size: newProduct.packageSize,
            registration_number: newProduct.registrationNumber,
            image: newProduct.image,
            composition: newProduct.composition,
            usage_instruction: newProduct.usageInstruction,
            warnings: newProduct.warnings,
            storage: newProduct.storage,
            batch_code: newProduct.batchCode,
            expiry_date: newProduct.expiryDate,
          })
          .select('id')
          .single();

        if (!insertErr && insertedRow?.id) {
          newProduct.id = Number(insertedRow.id);
          if (newProduct.variants && newProduct.variants.length > 0) {
            await supabase.from('product_variants').insert(
              newProduct.variants.map((v) => ({
                id: v.id,
                product_id: newProduct.id,
                label: v.label,
                price: v.price,
                stock: v.stock,
              }))
            );
          }
          persistedToSupabase = true;
        } else {
          // Mark high ID so in-memory merge preserves it alongside Supabase rows
          newProduct.id = Math.max(100001, nextId);
          warning =
            'Produk aktif di etalase sesi ini, namun penyimpanan permanen ke Supabase diblokir RLS. Tambahkan SUPABASE_SERVICE_ROLE_KEY yang valid di .env atau aktifkan policy INSERT tabel products.';
          console.warn('[Admin] Supabase product insert failed:', insertErr?.message);
        }
      } catch (err: any) {
        newProduct.id = Math.max(100001, nextId);
        warning = 'Produk aktif di etalase sesi ini (fallback memori).';
        console.warn('[Admin] Error inserting product to Supabase:', err?.message);
      }
    }

    inMemoryProducts.push(newProduct);
    const updatedProducts = await this.getProducts();
    return {
      product: newProduct,
      products: updatedProducts,
      persistedToSupabase,
      warning,
    };
  },

  async updateProduct(
    productId: number,
    input: CreateProductInput
  ): Promise<{ product: Product; products: Product[]; persistedToSupabase: boolean } | null> {
    const currentProducts = await this.getProducts();
    const existing = currentProducts.find((p) => p.id === productId);
    if (!existing) return null;

    const allCats = await this.getCategories();
    const categoryMeta = allCats.find((c) => c.slug === input.category) || allCats[0];

    const normalizedVariants: ProductVariant[] | undefined =
      input.variants && input.variants.length > 0
        ? input.variants.map((v, idx) => ({
            id: `${productId}-v${idx + 1}-${Date.now().toString(36).slice(-3)}`,
            label: v.label.trim(),
            price: Math.max(0, Math.round(Number(v.price) || 0)),
            stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
          }))
        : undefined;

    const totalStock = normalizedVariants
      ? normalizedVariants.reduce((sum, v) => sum + v.stock, 0)
      : Math.max(0, Math.floor(Number(input.stock) || 0));

    const basePrice = normalizedVariants
      ? normalizedVariants[0].price
      : Math.max(0, Math.round(Number(input.price) || 0));

    const updated: Product = {
      ...existing,
      name: input.name.trim(),
      brand: input.brand.trim() || existing.brand,
      category: categoryMeta ? categoryMeta.slug : input.category,
      categoryLabel: categoryMeta ? categoryMeta.name : existing.categoryLabel,
      shortBenefit: input.shortBenefit.trim(),
      description: input.description.trim(),
      price: basePrice,
      stock: totalStock,
      packageSize: input.packageSize.trim() || existing.packageSize,
      registrationNumber: input.registrationNumber.trim() || existing.registrationNumber,
      image: input.image.trim() || existing.image,
      composition:
        input.composition.length > 0
          ? input.composition.map((c) => c.trim()).filter(Boolean)
          : existing.composition,
      usageInstruction: input.usageInstruction.trim() || existing.usageInstruction,
      warnings: input.warnings.trim() || existing.warnings,
      storage: input.storage.trim() || existing.storage,
      batchCode: input.batchCode.trim() || existing.batchCode,
      expiryDate: input.expiryDate.trim() || existing.expiryDate,
      variants: normalizedVariants,
    };

    // Always record override so UI & AI Thabib immediately reflect changes even if RLS blocks UPDATE
    productOverrides.set(productId, { ...updated });
    const memIdx = inMemoryProducts.findIndex((p) => p.id === productId);
    if (memIdx >= 0) {
      inMemoryProducts[memIdx] = { ...updated };
    }

    let persistedToSupabase = false;
    const supabase = getSupabase();
    if (supabase && productId < 100000) {
      try {
        const { data: updatedRows, error } = await supabase
          .from('products')
          .update({
            name: updated.name,
            brand: updated.brand,
            category_slug: updated.category,
            category_label: updated.categoryLabel,
            short_benefit: updated.shortBenefit,
            description: updated.description,
            price: updated.price,
            stock: updated.stock,
            package_size: updated.packageSize,
            registration_number: updated.registrationNumber,
            image: updated.image,
            composition: updated.composition,
            usage_instruction: updated.usageInstruction,
            warnings: updated.warnings,
            storage: updated.storage,
            batch_code: updated.batchCode,
            expiry_date: updated.expiryDate,
            updated_at: new Date().toISOString(),
          })
          .eq('id', productId)
          .select('id');

        if (!error && updatedRows && updatedRows.length > 0) {
          persistedToSupabase = true;
          productOverrides.delete(productId);
        }
      } catch (err) {
        console.warn('[Admin] Supabase updateProduct failed:', err);
      }
    }

    const products = await this.getProducts();
    return { product: updated, products, persistedToSupabase };
  },

  async updateProductStock(
    productId: number,
    stock: number,
    price?: number
  ): Promise<{ product: Product; products: Product[] } | null> {
    const safeStock = Math.max(0, Math.floor(Number(stock) || 0));
    const safePrice = price !== undefined ? Math.max(0, Math.round(Number(price) || 0)) : undefined;

    const currentProducts = await this.getProducts();
    const target = currentProducts.find((p) => p.id === productId);
    if (!target) return null;

    const nextVariants = target.variants
      ? target.variants.map((v, i) =>
          i === 0 ? { ...v, stock: safeStock } : v
        )
      : undefined;

    const patch: Partial<Product> = {
      stock: safeStock,
      ...(safePrice !== undefined ? { price: safePrice } : {}),
      ...(nextVariants ? { variants: nextVariants } : {}),
    };

    // Always store override first so +/- immediately reflects in UI even if RLS blocks UPDATE
    const prevOverride = productOverrides.get(productId) || {};
    productOverrides.set(productId, { ...prevOverride, ...patch });

    const memItem = inMemoryProducts.find((p) => p.id === productId);
    if (memItem) {
      const idx = inMemoryProducts.findIndex((p) => p.id === productId);
      inMemoryProducts[idx] = { ...memItem, ...patch };
    }

    const supabase = getSupabase();
    if (supabase && productId < 100000) {
      try {
        const updatePayload: Record<string, unknown> = {
          stock: safeStock,
          updated_at: new Date().toISOString(),
        };
        if (safePrice !== undefined) updatePayload.price = safePrice;
        const { data: updatedRows, error } = await supabase
          .from('products')
          .update(updatePayload)
          .eq('id', productId)
          .select('id');
        if (!error && updatedRows && updatedRows.length > 0) {
          // Only clear override if Supabase actually updated the row
          productOverrides.delete(productId);
        }
      } catch (err) {
        console.warn('[Admin] Supabase updateProductStock failed:', err);
      }
    }

    const updatedProducts = await this.getProducts();
    const updatedTarget = { ...target, ...patch };
    return { product: updatedTarget, products: updatedProducts };
  },

  async deleteProduct(productId: number): Promise<{ deleted: boolean; products: Product[] }> {
    deletedProductIds.add(productId);
    productOverrides.delete(productId);
    const idx = inMemoryProducts.findIndex((p) => p.id === productId);
    if (idx >= 0) {
      inMemoryProducts.splice(idx, 1);
    }

    const supabase = getSupabase();
    if (supabase && productId < 100000) {
      try {
        await supabase.from('products').delete().eq('id', productId);
      } catch (err) {
        console.warn('[Admin] Supabase deleteProduct failed:', err);
      }
    }

    const updatedProducts = await this.getProducts();
    return { deleted: true, products: updatedProducts };
  },

  async listOrders(): Promise<OrderRecord[]> {
    const orderMap = new Map<string, OrderRecord>();
    for (const [k, v] of inMemoryOrders.entries()) {
      orderMap.set(k, v);
    }

    const supabase = getSupabase();
    if (supabase) {
      try {
        const { data: orderRows } = await supabase
          .from('orders')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100);

        if (orderRows && orderRows.length > 0) {
          const orderNumbers = orderRows.map((o: any) => String(o.order_number));
          const [{ data: allItems }, { data: allMilestones }] = await Promise.all([
            supabase.from('order_items').select('*').in('order_number', orderNumbers),
            supabase
              .from('order_milestones')
              .select('*')
              .in('order_number', orderNumbers)
              .order('sort_order', { ascending: false }),
          ]);

          for (const row of orderRows) {
            const num = String(row.order_number);
            const key = normalizeOrderKey(num);
            if (!orderMap.has(key)) {
              const items = (allItems || []).filter((it: any) => it.order_number === num);
              const milestones = (allMilestones || []).filter((m: any) => m.order_number === num);
              orderMap.set(key, mapDbOrderToRecord(row, items, milestones));
            }
          }
        }
      } catch (err) {
        console.warn('[Admin] Supabase listOrders failed:', err);
      }
    }

    return Array.from(orderMap.values());
  },

  async followUpOrder(
    orderNumber: string,
    patch: {
      status?: OrderStatus;
      paymentStatus?: PaymentStatus;
      courierName?: string;
      awbNumber?: string;
      note?: string;
      actorName?: string;
    }
  ): Promise<OrderRecord | null> {
    const key = normalizeOrderKey(orderNumber);
    const order = await this.getOrder(key);
    if (!order) return null;

    if (patch.status) order.status = patch.status;
    if (patch.paymentStatus) order.paymentStatus = patch.paymentStatus;
    if (patch.courierName?.trim()) order.courierName = patch.courierName.trim();
    if (patch.awbNumber?.trim()) order.awbNumber = patch.awbNumber.trim();

    const now = new Date();
    const timeLabel = `${now.getDate()} Des 2026, ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')} WIB`;

    order.milestones = order.milestones.map((m) => ({ ...m, active: false }));
    const newMilestone: OrderMilestone = {
      id: `m-fu-${Date.now()}`,
      title: `Follow Up (${order.status})`,
      timestamp: timeLabel,
      description:
        patch.note?.trim() ||
        `Status diperbarui menjadi "${order.status}" (Pembayaran: ${order.paymentStatus}) oleh ${
          patch.actorName || 'Tim Kasir HerbalStore'
        }.`,
      completed: true,
      active: true,
    };
    order.milestones.unshift(newMilestone);
    order.lastSyncedLabel = 'Baru saja diperbarui';
    inMemoryOrders.set(key, order);

    const supabase = getSupabase();
    if (supabase) {
      try {
        await supabase
          .from('orders')
          .update({
            status: order.status,
            payment_status: order.paymentStatus,
            courier_name: order.courierName,
            awb_number: order.awbNumber,
            last_synced_label: order.lastSyncedLabel,
          })
          .eq('order_number', key);

        await supabase
          .from('order_milestones')
          .update({ active: false })
          .eq('order_number', key);

        await supabase.from('order_milestones').insert({
          id: newMilestone.id,
          order_number: key,
          title: newMilestone.title,
          timestamp: newMilestone.timestamp,
          description: newMilestone.description,
          completed: true,
          active: true,
          sort_order: order.milestones.length + 5,
        });
      } catch (err) {
        console.warn('[Admin] Supabase followUpOrder failed:', err);
      }
    }

    return order;
  },

  async getSalesAnalytics(): Promise<SalesAnalyticsReport> {
    const [orders, products] = await Promise.all([this.listOrders(), this.getProducts()]);

    let paidOrders = 0;
    let pendingOrders = 0;
    let completedOrders = 0;
    let cancelledOrders = 0;
    let totalRevenue = 0;
    let potentialRevenue = 0;

    const productSales = new Map<number, { name: string; unitsSold: number; revenue: number }>();
    const categorySales = new Map<string, { unitsSold: number; revenue: number }>();

    for (const order of orders) {
      if (order.status === 'Dibatalkan') {
        cancelledOrders += 1;
        continue;
      }

      if (order.status === 'Selesai') completedOrders += 1;

      if (order.paymentStatus === 'Dibayar') {
        paidOrders += 1;
        totalRevenue += order.total;
      } else {
        pendingOrders += 1;
        potentialRevenue += order.total;
      }

      for (const item of order.items) {
        const existingProd = productSales.get(item.productId) || {
          name: item.productName,
          unitsSold: 0,
          revenue: 0,
        };
        existingProd.unitsSold += item.quantity;
        existingProd.revenue += item.lineTotal;
        productSales.set(item.productId, existingProd);

        const catalogProd = products.find((p) => p.id === item.productId);
        const catLabel = catalogProd?.categoryLabel || 'Lainnya';
        const existingCat = categorySales.get(catLabel) || { unitsSold: 0, revenue: 0 };
        existingCat.unitsSold += item.quantity;
        existingCat.revenue += item.lineTotal;
        categorySales.set(catLabel, existingCat);
      }
    }

    const activeOrderCount = orders.length - cancelledOrders;
    const averageOrderValue = paidOrders > 0 ? Math.round(totalRevenue / paidOrders) : 0;
    const paymentConversionRate =
      activeOrderCount > 0 ? Math.round((paidOrders / activeOrderCount) * 100) : 0;

    const topProducts = Array.from(productSales.entries())
      .map(([productId, stats]) => ({
        productId,
        name: stats.name,
        unitsSold: stats.unitsSold,
        revenue: stats.revenue,
        currentStock: products.find((p) => p.id === productId)?.stock ?? 0,
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    const catCountMap = new Map<string, number>();
    for (const p of products) {
      catCountMap.set(p.categoryLabel, (catCountMap.get(p.categoryLabel) || 0) + 1);
    }

    const categoryBreakdown = Array.from(
      new Set([...catCountMap.keys(), ...categorySales.keys()])
    )
      .map((categoryLabel) => ({
        categoryLabel,
        unitsSold: categorySales.get(categoryLabel)?.unitsSold || 0,
        revenue: categorySales.get(categoryLabel)?.revenue || 0,
        productCount: catCountMap.get(categoryLabel) || 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const lowStockProducts = products
      .filter((p) => p.stock <= 8)
      .sort((a, b) => a.stock - b.stock)
      .map((p) => ({ id: p.id, name: p.name, stock: p.stock, price: p.price }));

    // Generate actionable data-driven marketing recommendations
    const marketingRecommendations: SalesAnalyticsReport['marketingRecommendations'] = [];

    if (pendingOrders > 0) {
      marketingRecommendations.push({
        title: `Follow Up ${pendingOrders} Pesanan Belum Dibayar`,
        priority: 'Tinggi',
        action: `Terdapat potensi omzet Rp ${potentialRevenue.toLocaleString('id-ID')} yang tertahan. Instruksikan tim Kasir mengirim pengingat WhatsApp ramah disertai panduan QRIS/VA dalam 2 jam setelah checkout.`,
        impact: 'Meningkatkan konversi pembayaran hingga 25-40%.',
      });
    }

    if (lowStockProducts.length > 0) {
      const topLow = lowStockProducts
        .slice(0, 3)
        .map((p) => `${p.name} (sisa ${p.stock})`)
        .join(', ');
      marketingRecommendations.push({
        title: 'Segera Restock & Manfaatkan Urgency Promo',
        priority: 'Tinggi',
        action: `Stok menipis pada: ${topLow}. Lakukan restock segera agar tidak kehilangan penjualan dari rekomendasi AI Thabib Assistant, dan tampilkan badge "Stok Terbatas" untuk mempercepat keputusan beli.`,
        impact: 'Mencegah lost sales dan menjaga rating ketersediaan katalog.',
      });
    }

    if (topProducts.length > 0) {
      marketingRecommendations.push({
        title: `Paket Bundling Produk Terlaris (${topProducts[0].name})`,
        priority: 'Peluang',
        action: `Pasangkan ${topProducts[0].name} dengan produk komplementer dari kategori berbeda (mis. Madu atau Teh Relaksasi) dengan diskon bundling 10% agar total keranjang melampaui batas gratis ongkir Rp 150.000.`,
        impact: 'Menaikkan Average Order Value (AOV) sebesar 15-30%.',
      });
    }

    const unsoldCats = categoryBreakdown.filter((c) => c.unitsSold === 0);
    if (unsoldCats.length > 0) {
      marketingRecommendations.push({
        title: `Aktivasi Kategori Belum Terjual (${unsoldCats.slice(0, 2).map((c) => c.categoryLabel).join(', ')})`,
        priority: 'Sedang',
        action: `Buat kampanye edukasi singkat di beranda dan kode voucher khusus (mis. SEHAT10) untuk kategori ${unsoldCats
          .slice(0, 2)
          .map((c) => c.categoryLabel)
          .join(' & ')} agar distribusi penjualan lebih merata.`,
        impact: 'Memperluas penetrasi katalog dan menarik segmen keluhan baru.',
      });
    }

    marketingRecommendations.push({
      title: 'Optimalkan Retensi Repeat Order 30 Hari',
      priority: 'Peluang',
      action:
        'Produk herbal kapsul/madu umumnya habis dalam 25-30 hari. Jadwalkan follow-up WhatsApp pada hari ke-25 setelah status Selesai dengan penawaran repeat order + konsultasi lanjutan gratis di AI Thabib Assistant.',
      impact: 'Meningkatkan retensi pelanggan dan Customer Lifetime Value (CLV).',
    });

    return {
      totalOrders: orders.length,
      paidOrders,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      totalRevenue,
      potentialRevenue,
      averageOrderValue,
      paymentConversionRate,
      topProducts,
      categoryBreakdown,
      lowStockProducts,
      marketingRecommendations,
    };
  },

  async getOrder(orderNumber: string): Promise<OrderRecord | null> {
    const key = normalizeOrderKey(orderNumber);
    const supabase = getSupabase();

    if (!supabase) {
      return inMemoryOrders.get(key) || null;
    }

    try {
      const { data: orderRow, error: orderErr } = await supabase
        .from('orders')
        .select('*')
        .eq('order_number', key)
        .maybeSingle();

      if (orderErr || !orderRow) {
        return inMemoryOrders.get(key) || null;
      }

      const [{ data: itemRows }, { data: milestoneRows }] = await Promise.all([
        supabase.from('order_items').select('*').eq('order_number', key),
        supabase
          .from('order_milestones')
          .select('*')
          .eq('order_number', key)
          .order('sort_order', { ascending: false }),
      ]);

      const record = mapDbOrderToRecord(orderRow, itemRows || [], milestoneRows || []);
      inMemoryOrders.set(key, record);
      return record;
    } catch (err) {
      console.error('Error fetching order from Supabase:', err);
      return inMemoryOrders.get(key) || null;
    }
  },

  async createOrder(
    items: Array<{ productId: number; variantId?: string; quantity: number }>,
    form: CheckoutFormData,
    idempotencyKey?: string
  ): Promise<{ order: OrderRecord; products: Product[] }> {
    if (idempotencyKey && inMemoryIdempotency.has(idempotencyKey)) {
      return {
        order: inMemoryIdempotency.get(idempotencyKey)!,
        products: inMemoryProducts,
      };
    }

    const currentProducts = await this.getProducts();

    // Validate stocks & calculate server-side line totals
    const snapshots: OrderItemSnapshot[] = [];
    let subtotal = 0;

    for (const requested of items) {
      const product = currentProducts.find((p) => p.id === requested.productId);
      if (!product) {
        throw new Error('Salah satu produk di keranjang tidak ditemukan.');
      }

      const qty = Math.floor(Number(requested.quantity));
      if (!Number.isFinite(qty) || qty < 1) {
        throw new Error(`Jumlah untuk ${product.name} tidak valid.`);
      }

      const variant = requested.variantId
        ? product.variants?.find((v) => v.id === requested.variantId)
        : undefined;

      const unitPrice = variant ? variant.price : product.price;
      const availableStock = variant ? variant.stock : product.stock;
      const variantLabel = variant ? variant.label : product.packageSize;

      if (availableStock <= 0) {
        throw new Error(
          `Maaf, stok ${product.name} (${variantLabel}) baru saja habis. Silakan perbarui keranjang Anda.`
        );
      }

      if (qty > availableStock) {
        throw new Error(
          `Stok ${product.name} tersisa ${availableStock}. Silakan sesuaikan jumlah di keranjang.`
        );
      }

      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      snapshots.push({
        productId: product.id,
        productName: product.name,
        variantLabel,
        registrationNumber: product.registrationNumber,
        unitPrice,
        quantity: qty,
        lineTotal,
        image: product.image,
      });
    }

    const shippingMethod = form.shippingMethod === 'express' ? 'express' : 'regular';
    const { discount, shippingCost, total } = calculateOrderTotals(
      subtotal,
      shippingMethod,
      form.promoCode
    );

    const now = new Date();
    const uniqueSuffix = `${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const orderNumber = `#HBS-${uniqueSuffix}`;
    const awbNumber = `HBS${Date.now().toString().slice(-6)}${Math.floor(100000 + Math.random() * 900000)}ID`;
    const timeLabel = `${now.getDate()} Nov 2026, ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')} WIB`;

    const phoneDigits = (form.phone || '').replace(/\D/g, '');
    const vaPrefix = form.paymentMethod === 'va_mandiri' ? '8950' : '8271';
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const vaNumber = `${vaPrefix} ${phoneDigits.slice(0, 4).padEnd(4, '0')} ${phoneDigits
      .slice(4, 8)
      .padEnd(4, '0')} ${String(randomSuffix)}`;

    const initialMilestones: OrderMilestone[] = [
      {
        id: `m-init-${Date.now()}`,
        title: 'Pesanan Berhasil Dibuat — Menunggu Pembayaran',
        timestamp: timeLabel,
        description:
          'Pesanan Anda tercatat di sistem. Silakan selesaikan pembayaran via QRIS atau Virtual Account sebelum batas waktu berakhir.',
        completed: true,
        active: true,
      },
    ];

    const newOrder: OrderRecord = {
      orderNumber,
      createdAtLabel: timeLabel,
      status: 'Menunggu Pembayaran',
      paymentStatus: 'Belum Dibayar',
      paymentMethod: form.paymentMethod || 'qris',
      vaNumber,
      shippingMethod,
      courierName:
        shippingMethod === 'express' ? 'SiCepat Express 1 Hari' : 'SiCepat Reguler Higienis',
      awbNumber,
      estimatedArrival:
        shippingMethod === 'express'
          ? 'Besok, 19 Nov (09:00 - 13:00)'
          : '2–3 Hari Kerja (15:00 - 18:00)',
      driverName: 'Menunggu Alokasi Kurir Hub',
      driverHub: 'Gudang Pusat HerbalStore Bandung',
      driverPhone: '+62 812-9900-8800',
      deliveryInstruction:
        form.notes?.trim() || 'Hubungi penerima setibanya di alamat tujuan.',
      customerName: form.customerName.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      postalCode: form.postalCode.trim(),
      subtotal,
      shippingCost,
      discount,
      total,
      lastSyncedLabel: 'Baru saja diperbarui',
      items: snapshots,
      milestones: initialMilestones,
    };

    // Update in-memory stocks
    for (const requested of items) {
      const product = inMemoryProducts.find((p) => p.id === requested.productId)!;
      const variant = requested.variantId
        ? product.variants?.find((v) => v.id === requested.variantId)
        : undefined;

      if (variant) {
        variant.stock = Math.max(0, variant.stock - requested.quantity);
        if (product.variants && product.variants.length > 0) {
          product.stock = product.variants.reduce((acc, v) => acc + v.stock, 0);
        } else {
          product.stock = Math.max(0, product.stock - requested.quantity);
        }
      } else {
        product.stock = Math.max(0, product.stock - requested.quantity);
      }
    }

    inMemoryOrders.set(normalizeOrderKey(orderNumber), newOrder);
    if (idempotencyKey) {
      inMemoryIdempotency.set(idempotencyKey, newOrder);
    }

    // Persist to Supabase if configured
    const supabase = getSupabase();
    if (supabase) {
      try {
        // 1. Insert order
        await supabase.from('orders').insert({
          order_number: orderNumber,
          idempotency_key: idempotencyKey || null,
          created_at_label: timeLabel,
          status: newOrder.status,
          payment_status: newOrder.paymentStatus,
          payment_method: newOrder.paymentMethod,
          va_number: newOrder.vaNumber,
          shipping_method: newOrder.shippingMethod,
          courier_name: newOrder.courierName,
          awb_number: newOrder.awbNumber,
          estimated_arrival: newOrder.estimatedArrival,
          driver_name: newOrder.driverName,
          driver_hub: newOrder.driverHub,
          driver_phone: newOrder.driverPhone,
          delivery_instruction: newOrder.deliveryInstruction,
          customer_name: newOrder.customerName,
          phone: newOrder.phone,
          address: newOrder.address,
          city: newOrder.city,
          postal_code: newOrder.postalCode,
          subtotal: newOrder.subtotal,
          shipping_cost: newOrder.shippingCost,
          discount: newOrder.discount,
          total: newOrder.total,
          last_synced_label: newOrder.lastSyncedLabel,
        });

        // 2. Insert order items
        await supabase.from('order_items').insert(
          snapshots.map((item) => ({
            order_number: orderNumber,
            product_id: item.productId,
            product_name: item.productName,
            variant_label: item.variantLabel,
            registration_number: item.registrationNumber,
            unit_price: item.unitPrice,
            quantity: item.quantity,
            line_total: item.lineTotal,
            image: item.image,
          }))
        );

        // 3. Insert initial milestone
        await supabase.from('order_milestones').insert({
          id: initialMilestones[0].id,
          order_number: orderNumber,
          title: initialMilestones[0].title,
          timestamp: initialMilestones[0].timestamp,
          description: initialMilestones[0].description,
          completed: initialMilestones[0].completed,
          active: initialMilestones[0].active,
          sort_order: 1,
        });

        // 4. Update stocks in Supabase
        for (const requested of items) {
          const product = inMemoryProducts.find((p) => p.id === requested.productId)!;
          if (requested.variantId) {
            const variant = product.variants?.find((v) => v.id === requested.variantId);
            if (variant) {
              await supabase
                .from('product_variants')
                .update({ stock: variant.stock })
                .eq('id', requested.variantId);
            }
          }
          await supabase
            .from('products')
            .update({ stock: product.stock })
            .eq('id', product.id);
        }
      } catch (dbErr) {
        console.error('Failed to persist order to Supabase:', dbErr);
      }
    }

    return { order: newOrder, products: inMemoryProducts };
  },

  async updateInstruction(
    orderNumber: string,
    instruction: string
  ): Promise<OrderRecord | null> {
    const key = normalizeOrderKey(orderNumber);
    const order = await this.getOrder(key);
    if (!order) return null;

    order.deliveryInstruction = instruction;
    order.lastSyncedLabel = 'Baru saja diperbarui';
    inMemoryOrders.set(key, order);

    const supabase = getSupabase();
    if (supabase) {
      try {
        await supabase
          .from('orders')
          .update({
            delivery_instruction: instruction,
            last_synced_label: order.lastSyncedLabel,
          })
          .eq('order_number', key);
      } catch (err) {
        console.error('Error updating instruction in Supabase:', err);
      }
    }

    return order;
  },

  async confirmDelivery(orderNumber: string): Promise<OrderRecord | null> {
    const key = normalizeOrderKey(orderNumber);
    const order = await this.getOrder(key);
    if (!order || order.status !== 'Dalam Pengiriman Ekspedisi') return null;

    order.status = 'Selesai';
    order.milestones = order.milestones.map((m) => ({ ...m, active: false }));
    const completionMilestone: OrderMilestone = {
      id: `m-deliv-${Date.now()}`,
      title: 'Paket Diterima oleh Penerima',
      timestamp: 'Hari ini, Selesai',
      description: `Pesanan dikonfirmasi telah diterima dengan segel higienis utuh oleh ${order.customerName}.`,
      completed: true,
      active: true,
    };
    order.milestones.unshift(completionMilestone);
    order.lastSyncedLabel = 'Baru saja diperbarui';
    inMemoryOrders.set(key, order);

    const supabase = getSupabase();
    if (supabase) {
      try {
        await supabase
          .from('orders')
          .update({
            status: 'Selesai',
            last_synced_label: order.lastSyncedLabel,
          })
          .eq('order_number', key);

        await supabase
          .from('order_milestones')
          .update({ active: false })
          .eq('order_number', key);

        await supabase.from('order_milestones').insert({
          id: completionMilestone.id,
          order_number: key,
          title: completionMilestone.title,
          timestamp: completionMilestone.timestamp,
          description: completionMilestone.description,
          completed: true,
          active: true,
          sort_order: 10,
        });
      } catch (err) {
        console.error('Error confirming delivery in Supabase:', err);
      }
    }

    return order;
  },

  async verifyPayment(orderNumber: string): Promise<OrderRecord | null> {
    const key = normalizeOrderKey(orderNumber);
    const order = await this.getOrder(key);
    if (!order) return null;

    order.paymentStatus = 'Dibayar';
    order.status = 'Dalam Pengiriman Ekspedisi';
    order.driverName = 'Rian Firmansyah';
    order.driverHub = 'SiCepat Delivery Hub Bandung Barat';
    order.driverPhone = '+62 813-9821-44xx';
    order.milestones = order.milestones.map((m) => ({ ...m, active: false }));

    const dispatchMilestones: OrderMilestone[] = [
      {
        id: `m-ship-${Date.now()}`,
        title: 'Sedang Dibawa Kurir Menuju Alamat Penerima (Out for Delivery)',
        timestamp: 'Hari ini, 08:30 WIB',
        description:
          'Pembayaran terverifikasi & paket telah dikemas higienis. Kurir Rian Firmansyah sedang menuju alamat tujuan.',
        completed: true,
        active: true,
      },
      {
        id: `m-pack-${Date.now()}`,
        title: 'Dikemas Higienis dengan Bubble Wrap & Segel Khusus Herbal',
        timestamp: 'Hari ini, 07:15 WIB',
        description:
          'Gudang Pusat HerbalStore telah melakukan quality check nomor batch, segel botol, dan kemasan kedap suhu.',
        completed: true,
        active: false,
      },
    ];

    order.milestones.unshift(...dispatchMilestones);
    order.lastSyncedLabel = 'Baru saja diperbarui';
    inMemoryOrders.set(key, order);

    const supabase = getSupabase();
    if (supabase) {
      try {
        await supabase
          .from('orders')
          .update({
            payment_status: 'Dibayar',
            status: 'Dalam Pengiriman Ekspedisi',
            driver_name: order.driverName,
            driver_hub: order.driverHub,
            driver_phone: order.driverPhone,
            last_synced_label: order.lastSyncedLabel,
          })
          .eq('order_number', key);

        await supabase
          .from('order_milestones')
          .update({ active: false })
          .eq('order_number', key);

        await supabase.from('order_milestones').insert([
          {
            id: dispatchMilestones[0].id,
            order_number: key,
            title: dispatchMilestones[0].title,
            timestamp: dispatchMilestones[0].timestamp,
            description: dispatchMilestones[0].description,
            completed: true,
            active: true,
            sort_order: 8,
          },
          {
            id: dispatchMilestones[1].id,
            order_number: key,
            title: dispatchMilestones[1].title,
            timestamp: dispatchMilestones[1].timestamp,
            description: dispatchMilestones[1].description,
            completed: true,
            active: false,
            sort_order: 7,
          },
        ]);
      } catch (err) {
        console.error('Error verifying payment in Supabase:', err);
      }
    }

    return order;
  },
};
