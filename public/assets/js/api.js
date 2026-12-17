import {
  ALLOWED_STATUSES,
  HEX_COLOR_REGEX,
  PHONE_REGEX,
  SLUG_REGEX,
  sanitizeProductOptions
} from './shared.js';

const FALLBACK_IMAGE = '/assets/img/placeholder.svg';
const catalogPromiseCache = new Map();

/**
 * Comprueba que una URL de imagen apunte únicamente a un recurso local seguro bajo /assets/img/.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isSafeLocalImageUrl(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) {
    return false;
  }
  if (trimmed.includes('\\') || trimmed.toLowerCase().includes('%2e') || /\s/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.origin !== window.location.origin) {
      return false;
    }
    if (!parsed.pathname.startsWith('/assets/img/') || parsed.pathname.includes('..')) {
      return false;
    }
    return trimmed.startsWith('/assets/img/') && !trimmed.includes('..');
  } catch {
    return false;
  }
}

function asTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Valida y normaliza la estructura completa del catálogo recibido desde JSON o API.
 * Descarta productos corruptos en lugar de romper toda la vista.
 * @param {unknown} raw
 * @returns {object | null}
 */
export function sanitizeCatalog(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const rawBusiness = raw.business;
  if (!rawBusiness || typeof rawBusiness !== 'object' || Array.isArray(rawBusiness)) {
    return null;
  }

  const businessName = asTrimmedString(rawBusiness.name);
  const businessSlug = asTrimmedString(rawBusiness.slug);
  if (!businessName || !SLUG_REGEX.test(businessSlug)) {
    return null;
  }

  if (!Array.isArray(raw.categories) || !Array.isArray(raw.products)) {
    return null;
  }

  const rawPhone = asTrimmedString(rawBusiness.whatsapp_phone);
  const rawAccent = asTrimmedString(rawBusiness.accent_color);
  const rawLogo = asTrimmedString(rawBusiness.logo_url);
  const currency = rawBusiness.currency_code === 'USD' ? 'USD' : 'DOP';

  const business = {
    slug: businessSlug,
    name: businessName,
    description: asTrimmedString(rawBusiness.description),
    whatsapp_phone: PHONE_REGEX.test(rawPhone) ? rawPhone : '',
    currency_code: currency,
    logo_url: isSafeLocalImageUrl(rawLogo) ? rawLogo : '',
    accent_color: HEX_COLOR_REGEX.test(rawAccent) ? rawAccent : '#171614',
    location_text: asTrimmedString(rawBusiness.location_text),
    hours_text: asTrimmedString(rawBusiness.hours_text)
  };

  const categories = [];
  const seenCategoryIds = new Set();
  for (const item of raw.categories) {
    if (!item || typeof item !== 'object') continue;
    const id = item.id;
    const name = asTrimmedString(item.name);
    if ((typeof id !== 'number' && typeof id !== 'string') || id === '' || !name) continue;
    if (seenCategoryIds.has(id)) continue;
    seenCategoryIds.add(id);
    categories.push({ id, name });
  }

  const products = [];
  for (const item of raw.products) {
    if (!item || typeof item !== 'object') continue;

    const id = item.id;
    const name = asTrimmedString(item.name);
    const priceCents = item.price_cents;
    const status = item.status;

    if ((typeof id !== 'number' && typeof id !== 'string') || id === '' || !name) {
      continue;
    }
    if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
      continue;
    }
    if (!ALLOWED_STATUSES.has(status)) {
      console.warn('Producto ignorado por estado inválido:', id, status);
      continue;
    }

    let compareAt = null;
    if (
      item.compare_at_price_cents !== null &&
      item.compare_at_price_cents !== undefined &&
      Number.isSafeInteger(item.compare_at_price_cents) &&
      item.compare_at_price_cents > priceCents
    ) {
      compareAt = item.compare_at_price_cents;
    }

    const categoryId = seenCategoryIds.has(item.category_id) ? item.category_id : null;
    const rawImage = asTrimmedString(item.image_url);

    products.push({
      id,
      category_id: categoryId,
      name,
      sku: asTrimmedString(item.sku),
      description: asTrimmedString(item.description),
      price_cents: priceCents,
      compare_at_price_cents: compareAt,
      image_url: isSafeLocalImageUrl(rawImage) ? rawImage : FALLBACK_IMAGE,
      status,
      is_featured: Boolean(item.is_featured),
      options: sanitizeProductOptions(item.options)
    });
  }

  return {
    schema_version: raw.schema_version ?? 1,
    business,
    categories,
    products
  };
}

/**
 * Carga el catálogo de un negocio desde su JSON estático (o API futura).
 * @param {string} slug
 * @returns {Promise<{ ok: true, data: object } | { ok: false, errorType: 'not_found' | 'network' | 'invalid_data' }>}
 */
export function fetchCatalog(slug) {
  if (!SLUG_REGEX.test(slug)) {
    return Promise.resolve({ ok: false, errorType: 'not_found' });
  }

  if (catalogPromiseCache.has(slug)) {
    return catalogPromiseCache.get(slug);
  }

  const requestPromise = (async () => {
    let response;
    try {
      response = await fetch(`/data/${encodeURIComponent(slug)}.json`, {
        headers: { Accept: 'application/json' }
      });
    } catch {
      return { ok: false, errorType: 'network' };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (response.status === 404 || !contentType.includes('application/json')) {
      return { ok: false, errorType: 'not_found' };
    }

    if (!response.ok) {
      return { ok: false, errorType: 'network' };
    }

    let rawJson;
    try {
      rawJson = await response.json();
    } catch {
      return { ok: false, errorType: 'invalid_data' };
    }

    const sanitized = sanitizeCatalog(rawJson);
    if (!sanitized) {
      return { ok: false, errorType: 'invalid_data' };
    }

    return { ok: true, data: sanitized };
  })().then((result) => {
    if (!result.ok) {
      catalogPromiseCache.delete(slug);
    }
    return result;
  });

  catalogPromiseCache.set(slug, requestPromise);
  return requestPromise;
}
