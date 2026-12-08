import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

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

export function resolveSafeChildPath(baseDir, untrustedRelPath) {
  if (typeof untrustedRelPath !== 'string' || untrustedRelPath.includes('\0') || untrustedRelPath.includes('\\')) {
    return null;
  }
  const cleanRel = untrustedRelPath.replace(/^\/+/, '');
  if (!cleanRel || cleanRel.includes('..') || /^[a-zA-Z]:/.test(cleanRel)) {
    return null;
  }

  let baseReal;
  try {
    baseReal = fs.realpathSync(baseDir);
  } catch {
    return null;
  }

  const candidate = path.resolve(baseReal, cleanRel);
  const relFromBase = path.relative(baseReal, candidate);
  if (!relFromBase || relFromBase.startsWith('..') || path.isAbsolute(relFromBase)) {
    return null;
  }

  try {
    const targetReal = fs.realpathSync(candidate);
    const realRel = path.relative(baseReal, targetReal);
    if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
      return null;
    }
    return targetReal;
  } catch {
    return null;
  }
}

function validateLocalImage(fileLabel, fieldName, rawUrl, { required, slug, publicDir }) {
  const errors = [];
  if (!rawUrl || (typeof rawUrl === 'string' && rawUrl.trim() === '')) {
    if (required) {
      errors.push(`${fileLabel}: ${fieldName} es obligatorio.`);
    }
    return errors;
  }

  if (typeof rawUrl !== 'string') {
    errors.push(`${fileLabel}: ${fieldName} debe ser una cadena de texto.`);
    return errors;
  }

  const value = rawUrl.trim();
  if (
    !value.startsWith('/assets/img/') ||
    value.includes('..') ||
    value.includes('\\') ||
    value.toLowerCase().includes('%2e') ||
    /\s/.test(value)
  ) {
    errors.push(`${fileLabel}: ${fieldName} ("${value}") debe ser una ruta local segura bajo /assets/img/.`);
    return errors;
  }

  if (slug && !value.startsWith(`/assets/img/${slug}/`)) {
    errors.push(`${fileLabel}: ${fieldName} ("${value}") debe estar dentro de /assets/img/${slug}/.`);
    return errors;
  }

  const imgRoot = path.join(publicDir, 'assets', 'img');
  const relUnderImg = value.slice('/assets/img/'.length);
  const fullPath = resolveSafeChildPath(imgRoot, relUnderImg);
  if (!fullPath) {
    errors.push(`${fileLabel}: ${fieldName} no existe en disco o apunta fuera de public/assets/img/.`);
    return errors;
  }

  let stat;
  try {
    stat = fs.statSync(fullPath);
  } catch {
    errors.push(`${fileLabel}: ${fieldName} no se pudo leer (${fullPath}).`);
    return errors;
  }

  if (!stat.isFile()) {
    errors.push(`${fileLabel}: ${fieldName} no es un archivo válido.`);
    return errors;
  }

  if (stat.size > MAX_IMAGE_BYTES) {
    errors.push(
      `${fileLabel}: ${fieldName} pesa ${stat.size} bytes y supera el límite de ${MAX_IMAGE_BYTES} bytes (250 KB).`
    );
  }

  return errors;
}

export function validateCatalogPayload(data, expectedSlug, publicDir) {
  const errors = [];
  const fileName = `${expectedSlug}.json`;

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return [`${fileName}: la raíz debe ser un objeto JSON.`];
  }

  if (data.schema_version !== 1) {
    errors.push(`${fileName}: schema_version debe ser 1.`);
  }

  const b = data.business;
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    return [`${fileName}: falta el objeto business.`];
  }

  if (typeof b.slug !== 'string' || b.slug !== expectedSlug) {
    errors.push(`${fileName}: business.slug ("${b.slug}") debe coincidir exactamente con "${expectedSlug}".`);
  } else if (!isValidSlug(b.slug)) {
    errors.push(`${fileName}: business.slug ("${b.slug}") no cumple formato válido o es reservado.`);
  }

  if (typeof b.name !== 'string' || b.name.trim().length < 2 || b.name.trim().length > 100) {
    errors.push(`${fileName}: business.name debe tener entre 2 y 100 caracteres.`);
  }

  if (typeof b.whatsapp_phone !== 'string' || !PHONE_REGEX.test(b.whatsapp_phone)) {
    errors.push(
      `${fileName}: business.whatsapp_phone ("${b.whatsapp_phone}") debe tener 11 a 15 dígitos sin '+' ni espacios (ej. 18090000000).`
    );
  }

  if (b.currency_code !== 'DOP' && b.currency_code !== 'USD') {
    errors.push(`${fileName}: business.currency_code debe ser "DOP" o "USD".`);
  }

  if (typeof b.accent_color !== 'string' || !HEX_COLOR_REGEX.test(b.accent_color)) {
    errors.push(`${fileName}: business.accent_color debe tener formato #RRGGBB.`);
  }

  errors.push(...validateLocalImage(fileName, 'business.logo_url', b.logo_url, {
    required: false,
    slug: expectedSlug,
    publicDir
  }));

  if (!Array.isArray(data.categories)) {
    errors.push(`${fileName}: categories debe ser un arreglo.`);
  }
  if (!Array.isArray(data.products)) {
    errors.push(`${fileName}: products debe ser un arreglo.`);
  }
  if (!Array.isArray(data.categories) || !Array.isArray(data.products)) {
    return errors;
  }

  const categoryIds = new Set();
  data.categories.forEach((cat, idx) => {
    const label = `${fileName} categories[${idx}]`;
    if (!cat || typeof cat !== 'object') {
      errors.push(`${label}: debe ser un objeto.`);
      return;
    }
    if ((typeof cat.id !== 'number' && typeof cat.id !== 'string') || cat.id === '') {
      errors.push(`${label}: id inválido.`);
    } else if (categoryIds.has(cat.id)) {
      errors.push(`${label}: id duplicado (${cat.id}).`);
    } else {
      categoryIds.add(cat.id);
    }

    if (typeof cat.name !== 'string' || cat.name.trim().length < 1 || cat.name.trim().length > 60) {
      errors.push(`${label}: name debe tener entre 1 y 60 caracteres.`);
    }
  });

  const productIds = new Set();
  data.products.forEach((prod, idx) => {
    const label = `${fileName} products[${idx}]`;
    if (!prod || typeof prod !== 'object') {
      errors.push(`${label}: debe ser un objeto.`);
      return;
    }

    if ((typeof prod.id !== 'number' && typeof prod.id !== 'string') || prod.id === '') {
      errors.push(`${label}: id inválido.`);
    } else if (productIds.has(prod.id)) {
      errors.push(`${label}: id duplicado (${prod.id}).`);
    } else {
      productIds.add(prod.id);
    }

    if (prod.category_id !== null && prod.category_id !== undefined && !categoryIds.has(prod.category_id)) {
      errors.push(`${label}: category_id (${prod.category_id}) no existe en categories.`);
    }

    if (typeof prod.name !== 'string' || prod.name.trim().length < 2 || prod.name.trim().length > 120) {
      errors.push(`${label}: name debe tener entre 2 y 120 caracteres.`);
    }

    if (!Number.isSafeInteger(prod.price_cents) || prod.price_cents < 0) {
      errors.push(`${label}: price_cents debe ser un entero seguro >= 0.`);
    }

    if (prod.compare_at_price_cents !== null && prod.compare_at_price_cents !== undefined) {
      if (
        !Number.isSafeInteger(prod.compare_at_price_cents) ||
        (Number.isSafeInteger(prod.price_cents) && prod.compare_at_price_cents <= prod.price_cents)
      ) {
        errors.push(`${label}: compare_at_price_cents debe ser null o estrictamente mayor que price_cents.`);
      }
    }

    if (!ALLOWED_STATUSES.has(prod.status)) {
      errors.push(`${label}: status inválido ("${prod.status}").`);
    }

    if (typeof prod.is_featured !== 'boolean') {
      errors.push(`${label}: is_featured debe ser booleano (true o false).`);
    }

    errors.push(...validateLocalImage(label, 'image_url', prod.image_url, {
      required: true,
      slug: expectedSlug,
      publicDir
    }));
  });

  return errors;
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

export function formatCents(cents, currencyCode = 'DOP') {
  if (cents === 0) return 'Consultar precio';
  const whole = Math.floor(cents / 100);
  const rem = cents % 100;
  const formattedWhole = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (currencyCode === 'USD') {
    return `US$ ${formattedWhole}.${String(rem).padStart(2, '0')}`;
  }
  return rem === 0
    ? `RD$ ${formattedWhole}`
    : `RD$ ${formattedWhole}.${String(rem).padStart(2, '0')}`;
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
  const contrastGround = getContrastRatio(accentLum, getRelativeLuminance('#F3F2EE'));
  return {
    cleanHex,
    textColor: contrastDark >= contrastLight ? darkHex : lightHex,
    contrastGround: Number(contrastGround.toFixed(2)),
    uiSafeOnLight: contrastGround >= 3.0
  };
}

export function detectImageKind(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  const head = buffer.subarray(0, 512).toString('utf8').replace(/^\uFEFF/, '').trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    return 'svg';
  }
  return null;
}

export function validateSafeSvg(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, error: 'El SVG está vacío.' };
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'El SVG supera el límite máximo de 250 KB.' };
  }
  if (buffer.includes(0x00)) {
    return { ok: false, error: 'El SVG contiene bytes nulos inválidos.' };
  }

  const text = buffer.toString('utf8');
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!/<svg[\s/>]/i.test(trimmed)) {
    return { ok: false, error: 'El archivo no contiene una raíz <svg> válida.' };
  }

  const sanitizedForUrlCheck = trimmed.replace(
    /\bxmlns(?::[a-z0-9_-]+)?\s*=\s*(?:"http:\/\/www\.w3\.org\/2000\/svg"|'http:\/\/www\.w3\.org\/2000\/svg')/gi,
    ''
  );

  const forbiddenPatterns = [
    /<!doctype/i,
    /<!entity/i,
    /<script[\s/>]/i,
    /<foreignobject[\s/>]/i,
    /<iframe[\s/>]/i,
    /<object[\s/>]/i,
    /<embed[\s/>]/i,
    /<image[\s/>]/i,
    /<use[\s/>]/i,
    /<style[\s/>]/i,
    /<link[\s/>]/i,
    /<animate/i,
    /<set[\s/>]/i,
    /<handler[\s/>]/i,
    /\bon[a-z]+\s*=/i,
    /javascript\s*:/i,
    /vbscript\s*:/i,
    /data\s*:/i,
    /https?:\/\//i,
    /\b(?:xlink:)?href\s*=/i,
    /&#/i
  ];

  for (const pattern of forbiddenPatterns) {
    if (pattern.test(sanitizedForUrlCheck)) {
      return { ok: false, error: 'El SVG contiene elementos o atributos no permitidos por seguridad.' };
    }
  }

  return { ok: true };
}

export function sanitizeFilenameStem(rawName) {
  const base = path.basename(String(rawName || 'imagen'), path.extname(String(rawName || '')));
  let stem = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');

  if (!stem || WINDOWS_RESERVED_NAMES.test(stem)) {
    stem = 'img';
  }
  return stem;
}

export function buildImmutableFilename(rawName, ext) {
  const stem = sanitizeFilenameStem(rawName);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${stem}-${suffix}.${ext}`;
}

export async function writeFileAtomic(targetPath, content) {
  const dir = path.dirname(targetPath);
  const base = path.basename(targetPath);
  const tmpPath = path.join(dir, `.${base}.${process.pid}.${crypto.randomUUID()}.tmp`);

  try {
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(tmpPath, content, 'utf8');

    const backoffs = [25, 50, 80, 120, 150];
    for (let attempt = 0; attempt <= backoffs.length; attempt += 1) {
      try {
        await fsp.rename(tmpPath, targetPath);
        return;
      } catch (err) {
        const retryable = err && (err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'EBUSY');
        if (!retryable || attempt === backoffs.length) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, backoffs[attempt]));
      }
    }
  } catch (err) {
    try {
      await fsp.unlink(tmpPath);
    } catch {
      // Ignorar error de limpieza
    }
    throw err;
  }
}

export function getDrLocalDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

export function getIsoWeekFromLocalDate(ymd) {
  const match = String(ymd).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const dayNum = dt.getUTCDay() || 7; // Mon=1 .. Sun=7
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum); // Jueves de la semana ISO
  const isoYear = dt.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((dt - yearStart) / 86400000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

export function getIsoWeekBounds(weekStr) {
  const match = String(weekStr || '').match(/^(\d{4})-W(\d{2})$/);
  if (!match) return null;
  const isoYear = Number(match[1]);
  const weekNo = Number(match[2]);
  if (weekNo < 1 || weekNo > 53) return null;

  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - (jan4Day - 1));

  const targetMonday = new Date(week1Monday);
  targetMonday.setUTCDate(week1Monday.getUTCDate() + (weekNo - 1) * 7);

  if (getIsoWeekFromLocalDate(targetMonday.toISOString().slice(0, 10)) !== weekStr) {
    return null;
  }

  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const dayDate = new Date(targetMonday);
    dayDate.setUTCDate(targetMonday.getUTCDate() + i);
    days.push(dayDate.toISOString().slice(0, 10));
  }

  return {
    week: weekStr,
    startDate: days[0],
    endDate: days[6],
    days
  };
}

export function listRecentWeeks(count = 8, referenceDate = new Date()) {
  const todayLocal = getDrLocalDate(referenceDate);
  const currentWeek = getIsoWeekFromLocalDate(todayLocal);
  const bounds = getIsoWeekBounds(currentWeek);
  if (!bounds) return [];

  const [y, m, d] = bounds.startDate.split('-').map(Number);
  const monday = new Date(Date.UTC(y, m - 1, d));
  const weeks = [];

  for (let i = 0; i < count; i += 1) {
    const dt = new Date(monday);
    dt.setUTCDate(monday.getUTCDate() - i * 7);
    const ymd = dt.toISOString().slice(0, 10);
    const week = getIsoWeekFromLocalDate(ymd);
    const b = getIsoWeekBounds(week);
    if (b) weeks.push(b);
  }
  return weeks;
}

export function escapeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

function matchProductInStore(store, rawName, rawSku) {
  const products = store.products || [];
  if (rawSku) {
    const normSku = normalizeText(rawSku);
    const bySku = products.filter((p) => p.sku && normalizeText(p.sku) === normSku);
    if (bySku.length === 1) return bySku[0];
  }

  const normName = normalizeText(rawName);
  if (!normName) return null;
  const exact = products.filter((p) => normalizeText(p.name) === normName);
  if (exact.length === 1) return exact[0];

  const partial = products.filter(
    (p) => normalizeText(p.name).includes(normName) || normName.includes(normalizeText(p.name))
  );
  if (partial.length === 1) return partial[0];
  return null;
}

export function parseWhatsAppOrder(rawText, stores) {
  const clean = String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00A0\u202F]/g, ' ')
    .trim();

  if (!clean) {
    return {
      ok: false,
      error: 'Pega primero un mensaje de WhatsApp para analizarlo.'
    };
  }

  // Quitar prefijo típico al copiar mensaje desde WhatsApp Desktop/Web: [10:42 a. m., 8/12/2026] Cliente:
  const strippedLines = clean
    .split('\n')
    .map((line) => line.replace(/^\[\d{1,2}:\d{2}[^\]]*\]\s*[^:]{1,60}:\s*/i, '').trimEnd())
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

  const normalizedText = strippedLines.join('\n').trim();
  const messageHash = crypto.createHash('sha256').update(normalizedText).digest('hex');

  // 1. Detectar tienda por URL /c/<slug> o por "Hola <Nombre>,"
  let matchedStore = null;
  let candidateStores = [];
  const urlMatch = normalizedText.match(/\/c\/([a-z0-9]+(?:-[a-z0-9]+)*)/i);
  if (urlMatch) {
    const slug = urlMatch[1].toLowerCase();
    matchedStore = stores.find((s) => s.business.slug === slug) || null;
  }

  if (!matchedStore) {
    const helloMatch = normalizedText.match(/^Hola\s+([^,\n]+),/i);
    if (helloMatch) {
      const targetName = normalizeText(helloMatch[1]);
      candidateStores = stores.filter((s) => normalizeText(s.business.name) === targetName);
      if (candidateStores.length === 1) {
        matchedStore = candidateStores[0];
      }
    }
  }

  const ambiguous = !matchedStore && candidateStores.length > 1;

  // 2. Extraer líneas de producto (formato carrito o formato individual)
  const rawItems = [];
  let truncatedNotice = false;
  let truncatedCount = 0;

  for (const line of strippedLines) {
    const overflowMatch = line.match(/^-\s*\.\.\.\s*y\s+(\d+)\s+art[ií]culos?\s+m[aá]s$/i);
    if (overflowMatch) {
      truncatedNotice = true;
      truncatedCount += Number(overflowMatch[1]) || 0;
      continue;
    }

    const cartLine = line.match(/^-\s*(\d+)x\s+(.+)$/i);
    if (cartLine) {
      const qty = Math.min(99, Math.max(1, Number(cartLine[1])));
      let rest = cartLine[2].trim();
      rest = rest.replace(/\s*(?:—|--|-)\s*(?:RD\$|US\$|Consultar(?:\s+precio)?).*$/i, '').trim();
      let sku = '';
      const skuEnd = rest.match(/\s*\(SKU\s+([^)]+)\)$/i);
      if (skuEnd) {
        sku = skuEnd[1].trim();
        rest = rest.slice(0, skuEnd.index).trim();
      }
      if (rest) {
        rawItems.push({ qty, name: rest, sku });
      }
    }
  }

  if (rawItems.length === 0) {
    const singleMatch = normalizedText.match(/Hola,\s*me\s*interesa:\s*(.+)/i);
    if (singleMatch) {
      const parts = singleMatch[1].split('|').map((s) => s.trim()).filter(Boolean);
      const name = parts[0] || '';
      let sku = '';
      for (const part of parts.slice(1)) {
        const skuPart = part.match(/^SKU:\s*(.+)$/i);
        if (skuPart) {
          sku = skuPart[1].trim();
        }
      }
      if (name) {
        rawItems.push({ qty: 1, name, sku });
      }
    }
  }

  // 3. Emparejar tienda si aún no hay y los productos apuntan inequívocamente a una sola
  let resolutionStores = matchedStore ? [matchedStore] : candidateStores.length > 0 ? candidateStores : stores;
  if (!matchedStore && !ambiguous && rawItems.length > 0) {
    const matchingStores = stores.filter((store) =>
      rawItems.every((item) => Boolean(matchProductInStore(store, item.name, item.sku)))
    );
    if (matchingStores.length === 1) {
      matchedStore = matchingStores[0];
      resolutionStores = [matchedStore];
    } else if (matchingStores.length > 1) {
      candidateStores = matchingStores;
    }
  }

  const parsedItems = rawItems.map((item) => {
    const product = matchedStore
      ? matchProductInStore(matchedStore, item.name, item.sku)
      : resolutionStores.length === 1
        ? matchProductInStore(resolutionStores[0], item.name, item.sku)
        : null;

    return {
      qty: item.qty,
      raw_name: item.name,
      raw_sku: item.sku,
      matched: Boolean(product),
      product_id: product ? product.id : null,
      product_name: product ? product.name : item.name,
      sku: product ? product.sku || '' : item.sku
    };
  });

  return {
    ok: true,
    store_slug: matchedStore ? matchedStore.business.slug : '',
    store_name: matchedStore ? matchedStore.business.name : '',
    ambiguous: !matchedStore && candidateStores.length > 1,
    candidate_stores: candidateStores.map((s) => ({
      slug: s.business.slug,
      name: s.business.name
    })),
    items: parsedItems,
    truncated_notice: truncatedNotice,
    truncated_count: truncatedCount,
    message_hash: messageHash
  };
}
