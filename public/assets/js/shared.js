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

const DR_AREA_CODES = new Set(['809', '829', '849']);
const PR_AREA_CODES = new Set(['787', '939']);
const COUNTRY_LABELS = [
  ['507', 'Panamá (+507)'],
  ['506', 'Costa Rica (+506)'],
  ['503', 'El Salvador (+503)'],
  ['502', 'Guatemala (+502)'],
  ['504', 'Honduras (+504)'],
  ['505', 'Nicaragua (+505)'],
  ['593', 'Ecuador (+593)'],
  ['591', 'Bolivia (+591)'],
  ['595', 'Paraguay (+595)'],
  ['598', 'Uruguay (+598)'],
  ['33', 'Francia (+33)'],
  ['34', 'España (+34)'],
  ['57', 'Colombia (+57)'],
  ['52', 'México (+52)'],
  ['58', 'Venezuela (+58)'],
  ['54', 'Argentina (+54)'],
  ['56', 'Chile (+56)'],
  ['51', 'Perú (+51)'],
  ['55', 'Brasil (+55)'],
  ['44', 'Reino Unido (+44)'],
  ['39', 'Italia (+39)'],
  ['49', 'Alemania (+49)']
];

function detectCountryLabel(digits) {
  if (digits.startsWith('1') && digits.length === 11) {
    const area = digits.slice(1, 4);
    if (DR_AREA_CODES.has(area)) return 'Rep. Dom. (+1)';
    if (PR_AREA_CODES.has(area)) return 'Puerto Rico (+1)';
    return 'EE. UU. / Canadá (+1)';
  }
  for (const [prefix, label] of COUNTRY_LABELS) {
    if (digits.startsWith(prefix)) return label;
  }
  return 'Internacional';
}

function formatNormalizedPhone(digits) {
  if (digits.startsWith('1') && digits.length === 11) {
    return `+1 ${digits.slice(1, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (digits.startsWith('33') && digits.length === 11) {
    return `+33 ${digits.slice(2, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)} ${digits.slice(9, 11)}`;
  }
  for (const [prefix] of COUNTRY_LABELS) {
    if (digits.startsWith(prefix)) {
      return `+${prefix} ${digits.slice(prefix.length)}`;
    }
  }
  return `+${digits}`;
}

export function normalizeWhatsAppPhone(rawInput) {
  let raw = String(rawInput ?? '').trim();
  if (!raw) {
    return {
      ok: false,
      digits: '',
      error: 'Ingresa un número de WhatsApp (ej. +1 (809) 555-1234 o 8095551234).'
    };
  }

  const waLinkMatch = raw.match(/(?:wa\.me\/|phone=)(\+?\d[\d\s().-]{7,})/i);
  if (waLinkMatch) {
    raw = waLinkMatch[1];
  }

  const strippedRaw = raw.replace(/^[\u200E\u200F\u202A-\u202E\s]+/, '');
  const hasExplicitPlus = strippedRaw.startsWith('+');
  let digits = strippedRaw.replace(/\D+/g, '');
  let hasExplicitIntlPrefix = hasExplicitPlus;

  if (!hasExplicitPlus && digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
    hasExplicitIntlPrefix = true;
  }

  let autoCorrected = false;
  let note = '';

  // Rep. Dom. / Puerto Rico / NANP (EE. UU. y Canadá) de 10 dígitos sin el 1 inicial
  if (digits.length === 10 && /^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) {
    const area = digits.slice(0, 3);
    if (DR_AREA_CODES.has(area)) {
      digits = `1${digits}`;
      autoCorrected = true;
      note = 'Se agregó +1 automáticamente (Rep. Dom.)';
    } else if (PR_AREA_CODES.has(area)) {
      digits = `1${digits}`;
      autoCorrected = true;
      note = 'Se agregó +1 automáticamente (Puerto Rico)';
    } else if (!hasExplicitIntlPrefix) {
      digits = `1${digits}`;
      autoCorrected = true;
      note = 'Se agregó +1 automáticamente (EE. UU. / Canadá)';
    }
  }

  // Francia escrito como +33 (0)6 XX XX XX XX o 3306...
  if (/^330[1-9]\d{8}$/.test(digits)) {
    digits = `33${digits.slice(3)}`;
    autoCorrected = true;
    note = 'Se quitó el 0 inicial después de +33 (Francia)';
  }

  if (digits.startsWith('1')) {
    if (digits.length < 11) {
      const missing = 11 - digits.length;
      return {
        ok: false,
        digits,
        error: `Falta${missing === 1 ? '' : 'n'} ${missing} dígito${missing === 1 ? '' : 's'}: un número +1 (RD / EE. UU.) debe tener 11 dígitos en total (ej. +1 809 555 1234).`
      };
    }
    if (digits.length > 11) {
      const extra = digits.length - 11;
      return {
        ok: false,
        digits,
        error: `Sobra${extra === 1 ? '' : 'n'} ${extra} dígito${extra === 1 ? '' : 's'}: un número +1 (RD / EE. UU.) debe tener exactamente 11 dígitos.`
      };
    }
  }

  if (digits.startsWith('33') && digits.length !== 11) {
    return {
      ok: false,
      digits,
      error: `Un número de Francia (+33) debe tener 11 dígitos en total (ej. +33 6 12 34 56 78); recibimos ${digits.length}.`
    };
  }

  if (!PHONE_REGEX.test(digits)) {
    return {
      ok: false,
      digits,
      error:
        digits.length < 11
          ? `Número incompleto (${digits.length} dígitos). Incluye el código de país o usa 10 dígitos para RD/EE. UU. (ej. 809-555-1234 o +33 6 12 34 56 78).`
          : 'Número demasiado largo o formato inválido (debe tener entre 11 y 15 dígitos con código de país).'
    };
  }

  return {
    ok: true,
    digits,
    formatted: formatNormalizedPhone(digits),
    countryLabel: detectCountryLabel(digits),
    autoCorrected,
    note
  };
}
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
export const ALLOWED_STATUSES = new Set(['available', 'out_of_stock', 'hidden']);
export const MAX_IMAGE_BYTES = 250 * 1024; // 256,000 bytes (250 KB)
export const MAX_CENTS = 99_999_999_999n;
export const MAX_OPTION_GROUPS = 4;
export const MAX_OPTION_VALUES = 20;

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

export function sanitizeProductOptions(rawOptions) {
  if (!Array.isArray(rawOptions)) {
    return [];
  }

  const sanitized = [];
  const seenLabels = new Set();

  for (const group of rawOptions) {
    if (!group || typeof group !== 'object' || Array.isArray(group)) continue;
    const label = typeof group.label === 'string' ? group.label.trim() : '';
    if (!label || label.length > 30) continue;

    const labelKey = normalizeText(label);
    if (!labelKey || seenLabels.has(labelKey)) continue;

    if (!Array.isArray(group.values)) continue;
    const values = [];
    const seenValues = new Set();
    for (const rawVal of group.values) {
      if (typeof rawVal !== 'string') continue;
      const val = rawVal.trim();
      if (!val || val.length > 40) continue;
      const valKey = normalizeText(val);
      if (!valKey || seenValues.has(valKey)) continue;
      seenValues.add(valKey);
      values.push(val);
      if (values.length >= MAX_OPTION_VALUES) break;
    }

    if (values.length === 0) continue;
    seenLabels.add(labelKey);
    sanitized.push({ label, values });
    if (sanitized.length >= MAX_OPTION_GROUPS) break;
  }

  return sanitized;
}

function getOrderedVariantEntries(variant, options = null) {
  if (!variant || typeof variant !== 'object' || Array.isArray(variant)) {
    return [];
  }

  if (Array.isArray(options) && options.length > 0) {
    const ordered = [];
    for (const group of options) {
      const val = typeof variant[group.label] === 'string' ? variant[group.label].trim() : '';
      if (val) {
        ordered.push([group.label, val]);
      }
    }
    return ordered;
  }

  return Object.keys(variant)
    .sort()
    .map((key) => [key.trim(), typeof variant[key] === 'string' ? variant[key].trim() : ''])
    .filter(([k, v]) => k && v);
}

export function formatVariantText(variant, options = null) {
  const entries = getOrderedVariantEntries(variant, options);
  if (entries.length === 0) return '';
  return entries.map(([label, val]) => `${label}: ${val}`).join(' · ');
}

export function buildCartItemKey(productId, variant = null, options = null) {
  const base = String(productId);
  const entries = getOrderedVariantEntries(variant, options);
  if (entries.length === 0) return base;
  return `${base}::${entries.map(([k, v]) => `${k}=${v}`).join('|')}`;
}

export function getDefaultVariantSelection(product) {
  const options = Array.isArray(product?.options) ? product.options : [];
  if (options.length === 0) return null;
  const selection = {};
  for (const group of options) {
    if (Array.isArray(group.values) && group.values.length > 0) {
      selection[group.label] = group.values[0];
    }
  }
  return Object.keys(selection).length > 0 ? selection : null;
}

export function validateVariantSelection(product, rawVariant) {
  const options = Array.isArray(product?.options) ? product.options : [];
  if (options.length === 0) {
    return { ok: true, variant: null };
  }

  if (!rawVariant || typeof rawVariant !== 'object' || Array.isArray(rawVariant)) {
    return { ok: false, missingLabel: options[0].label };
  }

  const normalized = {};
  for (const group of options) {
    const selected = typeof rawVariant[group.label] === 'string' ? rawVariant[group.label].trim() : '';
    const matched = group.values.find((v) => v === selected);
    if (!matched) {
      return { ok: false, missingLabel: group.label };
    }
    normalized[group.label] = matched;
  }

  return { ok: true, variant: normalized };
}

export function parseOptionsTextarea(rawText) {
  const text = String(rawText ?? '').replace(/\r\n?/g, '\n').trim();
  if (!text) {
    return { ok: true, value: [] };
  }

  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length > MAX_OPTION_GROUPS) {
    return { ok: false, error: `Máximo ${MAX_OPTION_GROUPS} grupos de variantes por producto.` };
  }

  const groups = [];
  const seenLabels = new Set();

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) {
      return {
        ok: false,
        error: `Formato inválido en "${line}". Usa "Nombre: valor1, valor2" (ej. Talla: 38, 39, 40).`
      };
    }

    const label = line.slice(0, colonIdx).trim();
    const rawValues = line.slice(colonIdx + 1);
    if (!label || label.length > 30) {
      return { ok: false, error: 'Cada nombre de variante debe tener entre 1 y 30 caracteres.' };
    }

    const labelKey = normalizeText(label);
    if (seenLabels.has(labelKey)) {
      return { ok: false, error: `La variante "${label}" está repetida.` };
    }

    const parts = rawValues
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (parts.length === 0) {
      return { ok: false, error: `Agrega al menos una opción para "${label}" separada por comas.` };
    }
    if (parts.length > MAX_OPTION_VALUES) {
      return { ok: false, error: `"${label}" supera el máximo de ${MAX_OPTION_VALUES} opciones.` };
    }

    const values = [];
    const seenVals = new Set();
    for (const val of parts) {
      if (val.length > 40) {
        return { ok: false, error: `La opción "${val}" en "${label}" supera 40 caracteres.` };
      }
      const valKey = normalizeText(val);
      if (seenVals.has(valKey)) continue;
      seenVals.add(valKey);
      values.push(val);
    }

    seenLabels.add(labelKey);
    groups.push({ label, values });
  }

  return { ok: true, value: groups };
}

export function formatOptionsTextarea(options) {
  if (!Array.isArray(options) || options.length === 0) return '';
  return options
    .filter((g) => g && typeof g.label === 'string' && Array.isArray(g.values) && g.values.length > 0)
    .map((g) => `${g.label}: ${g.values.join(', ')}`)
    .join('\n');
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
    const variant = entry.variant || null;
    const key = buildCartItemKey(product.id, variant, product.options);
    totalItems += qty;

    if (product.price_cents === 0) {
      consultItemCount += qty;
    } else {
      totalKnownCents += product.price_cents * qty;
    }

    resolved.push({ key, product, qty, variant });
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

  const itemLines = totals.resolved.map(({ product, qty, variant }) => {
    const variantText = formatVariantText(variant, product.options);
    const variantPart = variantText ? ` [${variantText}]` : '';
    const skuPart = product.sku ? ` (SKU ${product.sku})` : '';
    const lineAmount =
      product.price_cents === 0
        ? 'Consultar precio'
        : formatPrice(product.price_cents * qty, currency);
    return `- ${qty}x ${product.name}${variantPart}${skuPart} — ${lineAmount}`;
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
