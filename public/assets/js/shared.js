export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'app',
  'assets',
  'c',
  'data',
  'health',
  'index',
  'login',
  'p',
  'robots',
  'sitemap',
  'static',
  'www'
]);
export const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
export const PHONE_REGEX = /^[1-9][0-9]{10,14}$/;
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
export const ALLOWED_STATUSES = new Set(['available', 'out_of_stock', 'hidden']);
export const MAX_IMAGE_BYTES = 250 * 1024; // 256,000 bytes (250 KB)
export const MAX_CENTS = 99_999_999_999n;

export const COLOR_PALETTES = [
  { id: 'obsidiana', name: 'Obsidiana', hex: '#171614' },
  { id: 'bosque', name: 'Bosque', hex: '#1B4332' },
  { id: 'marino', name: 'Marino', hex: '#1E3A5F' }
];

export function isValidSlug(slug) {
  return (
    typeof slug === 'string' &&
    slug.length >= 3 &&
    slug.length <= 60 &&
    SLUG_REGEX.test(slug) &&
    !RESERVED_SLUGS.has(slug) &&
    !WINDOWS_RESERVED_NAMES.test(slug)
  );
}

export function normalizeText(value) {
  return String(value || '')
    .replace(/[\u00A0\u202F]/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Formatea centavos enteros a moneda legible sin usar decimales flotantes.
 * @param {number} priceCents
 * @param {'DOP' | 'USD'} currencyCode
 * @returns {string}
 */
export function formatPrice(priceCents, currencyCode = 'DOP') {
  if (priceCents === 0) {
    return 'Consultar precio';
  }

  const whole = Math.floor(priceCents / 100);
  const cents = priceCents % 100;
  const formattedWhole = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  if (currencyCode === 'USD') {
    return `US$ ${formattedWhole}.${String(cents).padStart(2, '0')}`;
  }

  if (cents === 0) {
    return `RD$ ${formattedWhole}`;
  }
  return `RD$ ${formattedWhole}.${String(cents).padStart(2, '0')}`;
}

export function parsePesosToCents(rawInput, { allowEmpty = false } = {}) {
  const cleaned = String(rawInput ?? '')
    .trim()
    .replace(/^(?:RD\$|US\$|\$)\s*/i, '')
    .trim();

  if (cleaned === '') {
    if (allowEmpty) {
      return { ok: true, value: null };
    }
    return { ok: false, error: 'Ingresa un precio numérico válido (usa 0 para "Consultar precio").' };
  }

  if (/^\d{1,},\d{2}$/.test(cleaned)) {
    return { ok: false, error: 'Usa punto para centavos, ej. 3500.50 (la coma se usa solo para miles).' };
  }

  const match = cleaned.match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/);
  if (!match) {
    return {
      ok: false,
      error: 'Formato de precio inválido. Usa dígitos sin signos y punto para hasta 2 decimales (ej. 3500 o 3500.50).'
    };
  }

  const wholeStr = match[1].replaceAll(',', '');
  const fracStr = (match[2] || '').padEnd(2, '0');
  const centsBig = BigInt(wholeStr) * 100n + BigInt(fracStr);

  if (centsBig > MAX_CENTS) {
    return { ok: false, error: 'El monto supera el límite máximo permitido.' };
  }

  return { ok: true, value: Number(centsBig) };
}

export function getRelativeLuminance(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastRatio(l1, l2) {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function resolveAccentTheme(hex) {
  const cleanHex = HEX_COLOR_REGEX.test(hex || '') ? hex : '#171614';
  const accentLum = getRelativeLuminance(cleanHex);
  const darkHex = '#171614';
  const lightHex = '#F3F2EE';
  const contrastDark = getContrastRatio(accentLum, getRelativeLuminance(darkHex));
  const contrastLight = getContrastRatio(accentLum, getRelativeLuminance(lightHex));
  const textColor = contrastDark >= contrastLight ? darkHex : lightHex;
  const contrastGround = getContrastRatio(accentLum, getRelativeLuminance('#F3F2EE'));
  const lineColor = contrastGround >= 3 ? cleanHex : darkHex;
  return {
    cleanHex,
    textColor,
    lineColor,
    contrastGround: Number(contrastGround.toFixed(2)),
    uiSafeOnLight: contrastGround >= 3.0
  };
}

export function computeCartTotals(items, availableById) {
  let totalItems = 0;
  let totalKnownCents = 0;
  let consultItemCount = 0;
  const resolved = [];

  for (const entry of items || []) {
    const product = availableById.get(String(entry.id));
    if (!product) continue;

    const qty = entry.qty;
    totalItems += qty;

    if (product.price_cents === 0) {
      consultItemCount += qty;
    } else {
      totalKnownCents += product.price_cents * qty;
    }

    resolved.push({ product, qty });
  }

  return { resolved, totalItems, totalKnownCents, consultItemCount };
}

export function formatCartTotalSummary(totals, currencyCode = 'DOP') {
  if (totals.totalKnownCents === 0 && totals.consultItemCount > 0) {
    return { main: 'A consultar', note: '' };
  }
  const main = formatPrice(totals.totalKnownCents, currencyCode);
  const note =
    totals.consultItemCount > 0
      ? `+ ${totals.consultItemCount} ${totals.consultItemCount === 1 ? 'artículo' : 'artículos'} a consultar`
      : '';
  return { main, note };
}

export function buildCartWhatsAppUrl({ business, totals, pageUrl, maxUrlLength = 2000 }) {
  if (!business?.whatsapp_phone || !totals?.resolved?.length) return '';

  const currency = business.currency_code || 'DOP';
  const { main, note } = formatCartTotalSummary(totals, currency);
  const header = `Hola ${business.name}, quiero hacer este pedido:`;
  const totalLine = note ? `Total estimado: ${main} (${note})` : `Total estimado: ${main}`;
  const catalogLine = `Catálogo: ${pageUrl}`;

  const itemLines = totals.resolved.map(({ product, qty }) => {
    const skuPart = product.sku ? ` (SKU ${product.sku})` : '';
    const lineAmount =
      product.price_cents === 0
        ? 'Consultar precio'
        : formatPrice(product.price_cents * qty, currency);
    return `- ${qty}x ${product.name}${skuPart} — ${lineAmount}`;
  });

  const composeUrl = (lines) => {
    const body = [header, '', ...lines, '', totalLine, catalogLine].join('\n');
    return `https://wa.me/${business.whatsapp_phone}?text=${encodeURIComponent(body)}`;
  };

  const fullUrl = composeUrl(itemLines);
  if (fullUrl.length <= maxUrlLength) {
    return fullUrl;
  }

  const kept = [];
  for (let i = 0; i < itemLines.length; i += 1) {
    const remaining = itemLines.length - (kept.length + 1);
    const overflowNote =
      remaining > 0 ? [`- ... y ${remaining} ${remaining === 1 ? 'artículo' : 'artículos'} más`] : [];
    const candidate = composeUrl([...kept, itemLines[i], ...overflowNote]);
    if (candidate.length <= maxUrlLength) {
      kept.push(itemLines[i]);
    } else {
      const leftOut = itemLines.length - kept.length;
      const finalOverflow =
        leftOut > 0 ? [`- ... y ${leftOut} ${leftOut === 1 ? 'artículo' : 'artículos'} más`] : [];
      return composeUrl([...kept, ...finalOverflow]);
    }
  }

  return fullUrl;
}
