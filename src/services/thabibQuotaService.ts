import type { ThabibQuotaInfo } from '../types/herbal.ts';
import { getSupabase } from './supabaseClient.ts';

export const THABIB_QUOTA_LIMIT = 5;
export const THABIB_WINDOW_HOURS = 12;
export const THABIB_WINDOW_MS = THABIB_WINDOW_HOURS * 60 * 60 * 1000;

interface QuotaRecord {
  windowStartMs: number;
  count: number;
}

// In-memory store (fallback + fast cache)
const inMemoryQuota = new Map<string, QuotaRecord>();

function buildQuotaInfo(record: QuotaRecord | null, now: number): ThabibQuotaInfo {
  if (!record || now - record.windowStartMs >= THABIB_WINDOW_MS || record.count <= 0) {
    return {
      limit: THABIB_QUOTA_LIMIT,
      used: 0,
      remaining: THABIB_QUOTA_LIMIT,
      resetAt: null,
      windowHours: THABIB_WINDOW_HOURS,
    };
  }

  const used = Math.min(THABIB_QUOTA_LIMIT, record.count);
  const remaining = Math.max(0, THABIB_QUOTA_LIMIT - used);
  const resetAt = new Date(record.windowStartMs + THABIB_WINDOW_MS).toISOString();

  return {
    limit: THABIB_QUOTA_LIMIT,
    used,
    remaining,
    resetAt,
    windowHours: THABIB_WINDOW_HOURS,
  };
}

async function loadRecord(customerId: string): Promise<QuotaRecord | null> {
  const cached = inMemoryQuota.get(customerId);
  const supabase = getSupabase();

  if (!supabase) {
    return cached || null;
  }

  try {
    const { data, error } = await supabase
      .from('thabib_chat_usage')
      .select('window_start, message_count')
      .eq('customer_id', customerId)
      .maybeSingle();

    if (!error && data) {
      const record: QuotaRecord = {
        windowStartMs: new Date(data.window_start).getTime(),
        count: Number(data.message_count) || 0,
      };
      inMemoryQuota.set(customerId, record);
      return record;
    }
  } catch (err) {
    console.warn('[Quota] Failed to load usage from Supabase:', err);
  }

  return cached || null;
}

async function saveRecord(customerId: string, record: QuotaRecord): Promise<void> {
  inMemoryQuota.set(customerId, record);

  const supabase = getSupabase();
  if (!supabase) return;

  try {
    await supabase.from('thabib_chat_usage').upsert(
      {
        customer_id: customerId,
        window_start: new Date(record.windowStartMs).toISOString(),
        message_count: record.count,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'customer_id' }
    );
  } catch (err) {
    console.warn('[Quota] Failed to persist usage to Supabase:', err);
  }
}

export async function getThabibQuota(customerId: string): Promise<ThabibQuotaInfo> {
  const now = Date.now();
  const record = await loadRecord(customerId);
  if (record && now - record.windowStartMs >= THABIB_WINDOW_MS) {
    const resetRecord: QuotaRecord = { windowStartMs: now, count: 0 };
    await saveRecord(customerId, resetRecord);
    return buildQuotaInfo(resetRecord, now);
  }
  return buildQuotaInfo(record, now);
}

export async function consumeThabibQuota(
  customerId: string
): Promise<{ allowed: boolean; quota: ThabibQuotaInfo }> {
  const now = Date.now();
  const existing = await loadRecord(customerId);

  // If no record or 12-hour window expired, start a fresh window with count = 1
  if (!existing || now - existing.windowStartMs >= THABIB_WINDOW_MS || existing.count <= 0) {
    const fresh: QuotaRecord = { windowStartMs: now, count: 1 };
    await saveRecord(customerId, fresh);
    return { allowed: true, quota: buildQuotaInfo(fresh, now) };
  }

  if (existing.count >= THABIB_QUOTA_LIMIT) {
    return { allowed: false, quota: buildQuotaInfo(existing, now) };
  }

  const updated: QuotaRecord = {
    windowStartMs: existing.windowStartMs,
    count: existing.count + 1,
  };
  await saveRecord(customerId, updated);
  return { allowed: true, quota: buildQuotaInfo(updated, now) };
}

export async function refundThabibQuota(customerId: string): Promise<ThabibQuotaInfo> {
  const now = Date.now();
  const existing = await loadRecord(customerId);
  if (!existing || existing.count <= 0) {
    return buildQuotaInfo(null, now);
  }

  const updated: QuotaRecord = {
    windowStartMs: existing.windowStartMs,
    count: Math.max(0, existing.count - 1),
  };
  await saveRecord(customerId, updated);
  return buildQuotaInfo(updated, now);
}
