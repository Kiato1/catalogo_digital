import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  COLOR_PALETTES,
  HEX_COLOR_REGEX,
  MAX_IMAGE_BYTES,
  PHONE_REGEX,
  buildImmutableFilename,
  detectImageKind,
  escapeCsvCell,
  getDrLocalDate,
  getIsoWeekBounds,
  getIsoWeekFromLocalDate,
  isValidSlug,
  listRecentWeeks,
  normalizeWhatsAppPhone,
  parseWhatsAppOrder,
  resolveAccentTheme,
  resolveSafeChildPath,
  validateCatalogPayload,
  validateSafeSvg,
  writeFileAtomic
} from './lib/helpers.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PANEL_DIR = __dirname;
const PANEL_PUBLIC_DIR = path.join(PANEL_DIR, 'public');
const PROCESS_IMAGE_PS1 = path.join(PANEL_DIR, 'scripts', 'process-image.ps1');
const ANALYTICS_PATH = path.join(PANEL_DIR, 'analytics.json');

const PROJECT_ROOT = path.resolve(PANEL_DIR, '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const VALIDATE_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'validate.mjs');
const BUILD_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'build.mjs');

const HOST = '127.0.0.1';
const PORT = 4321;
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const MAX_JSON_BYTES = 1 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

function createAsyncQueue() {
  let tail = Promise.resolve();
  return function enqueue(fn) {
    const run = tail.then(fn, fn);
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
}

const catalogQueue = createAsyncQueue();
const analyticsQueue = createAsyncQueue();

function setBaseSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res, statusCode, payload) {
  setBaseSecurityHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function sendText(res, statusCode, text, contentType = 'text/plain; charset=utf-8') {
  setBaseSecurityHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': contentType });
  res.end(text);
}

async function readRequestBuffer(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (statusCode, message) => {
      if (settled) return;
      settled = true;
      const err = new Error(message);
      err.statusCode = statusCode;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        fail(413, 'El archivo o cuerpo supera el tamaño máximo permitido.');
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      fail(400, err.message || 'Error leyendo la petición.');
    });
  });
}

async function readJsonBody(req) {
  const buf = await readRequestBuffer(req, MAX_JSON_BYTES);
  if (buf.length === 0) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    const err = new Error('JSON inválido en el cuerpo de la petición.');
    err.statusCode = 400;
    throw err;
  }
}

function checkLocalSecurity(req, urlObj) {
  const host = String(req.headers.host || '').toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) {
    return { ok: false, status: 403, error: 'Host no autorizado.' };
  }

  const method = (req.method || 'GET').toUpperCase();
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();

  if (method === 'POST' || method === 'PUT' || method === 'DELETE' || method === 'PATCH') {
    const origin = String(req.headers.origin || '').toLowerCase();
    const expectedOrigin = `http://${host}`;
    if (!origin || origin !== expectedOrigin) {
      return { ok: false, status: 403, error: 'Origen bloqueado por seguridad local.' };
    }
    if (fetchSite && fetchSite !== 'same-origin') {
      return { ok: false, status: 403, error: 'Petición cross-site bloqueada.' };
    }
    if (req.headers['x-admin-request'] !== '1') {
      return { ok: false, status: 403, error: 'Falta cabecera X-Admin-Request.' };
    }
  } else if (urlObj.pathname.startsWith('/api/') && fetchSite === 'cross-site') {
    return { ok: false, status: 403, error: 'Acceso cross-site a API bloqueado.' };
  }

  return { ok: true };
}

async function readStoreFile(slug) {
  const filePath = path.join(DATA_DIR, `${slug}.json`);
  const rawBuf = await fsp.readFile(filePath);
  const rev = crypto.createHash('sha256').update(rawBuf).digest('hex');
  const catalog = JSON.parse(rawBuf.toString('utf8'));
  const srcStat = await fsp.stat(filePath);

  let needsBuild = true;
  const builtDataPath = path.join(PUBLIC_DIR, 'data', `${slug}.json`);
  const builtHtmlPath = path.join(PUBLIC_DIR, 'c', slug, 'index.html');
  try {
    const [dataStat, htmlStat] = await Promise.all([fsp.stat(builtDataPath), fsp.stat(builtHtmlPath)]);
    needsBuild = srcStat.mtimeMs > dataStat.mtimeMs || srcStat.mtimeMs > htmlStat.mtimeMs;
  } catch {
    needsBuild = true;
  }

  return { catalog, rev, needsBuild };
}

async function listAllStores() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const entries = (await fsp.readdir(DATA_DIR)).filter((name) => name.endsWith('.json')).sort();
  const stores = [];
  const validCatalogs = [];

  for (const fileName of entries) {
    const slug = path.basename(fileName, '.json');
    try {
      const { catalog, rev, needsBuild } = await readStoreFile(slug);
      const products = Array.isArray(catalog.products) ? catalog.products : [];
      const categories = Array.isArray(catalog.categories) ? catalog.categories : [];
      const counts = {
        total: products.length,
        available: products.filter((p) => p && p.status === 'available').length,
        out_of_stock: products.filter((p) => p && p.status === 'out_of_stock').length,
        hidden: products.filter((p) => p && p.status === 'hidden').length,
        categories: categories.length
      };
      stores.push({
        slug,
        name: catalog.business?.name || slug,
        whatsapp_phone: catalog.business?.whatsapp_phone || '',
        currency_code: catalog.business?.currency_code || 'DOP',
        accent_color: catalog.business?.accent_color || '#171614',
        logo_url: catalog.business?.logo_url || '',
        counts,
        needsBuild,
        rev,
        error: null
      });
      validCatalogs.push(catalog);
    } catch (err) {
      stores.push({
        slug,
        name: slug,
        counts: { total: 0, available: 0, out_of_stock: 0, hidden: 0, categories: 0 },
        needsBuild: true,
        rev: '',
        error: err.message || 'Archivo JSON inválido'
      });
    }
  }

  return { stores, validCatalogs };
}

async function runBuildPipeline() {
  const execOpts = {
    cwd: PROJECT_ROOT,
    timeout: 30000,
    windowsHide: true,
    maxBuffer: 1024 * 1024
  };
  const valRes = await execFileAsync(process.execPath, [VALIDATE_SCRIPT], execOpts);
  const buildRes = await execFileAsync(process.execPath, [BUILD_SCRIPT], execOpts);
  return {
    ok: true,
    stdout: [valRes.stdout.trim(), buildRes.stdout.trim()].filter(Boolean).join('\n'),
    stderr: [valRes.stderr.trim(), buildRes.stderr.trim()].filter(Boolean).join('\n')
  };
}

async function loadAnalytics() {
  try {
    const raw = await fsp.readFile(ANALYTICS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.events)) {
      return parsed;
    }
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      throw err;
    }
  }
  return { schema_version: 1, events: [] };
}

async function saveAnalytics(data) {
  await writeFileAtomic(ANALYTICS_PATH, `${JSON.stringify(data, null, 2)}\n`);
}

function buildWeeklyAnalyticsReport(analyticsData, storesList, targetWeek, storeFilter) {
  const currentLocalDate = getDrLocalDate();
  const currentWeek = getIsoWeekFromLocalDate(currentLocalDate);
  const effectiveWeek = targetWeek && getIsoWeekBounds(targetWeek) ? targetWeek : currentWeek;
  const weekBounds = getIsoWeekBounds(effectiveWeek);

  const recentWeeks = listRecentWeeks(10);
  const knownWeeksMap = new Map(recentWeeks.map((w) => [w.week, w]));
  for (const ev of analyticsData.events) {
    const wk = ev.iso_week || getIsoWeekFromLocalDate(ev.local_date);
    if (wk && !knownWeeksMap.has(wk)) {
      const bounds = getIsoWeekBounds(wk);
      if (bounds) knownWeeksMap.set(wk, bounds);
    }
  }
  const availableWeeks = Array.from(knownWeeksMap.values()).sort((a, b) =>
    b.week.localeCompare(a.week)
  );

  const storeNamesMap = new Map(storesList.map((s) => [s.slug, s.name]));
  const weekEventsAllStores = analyticsData.events.filter(
    (ev) => (ev.iso_week || getIsoWeekFromLocalDate(ev.local_date)) === effectiveWeek
  );

  const filteredEvents =
    storeFilter && storeFilter !== 'all'
      ? weekEventsAllStores.filter((ev) => ev.store_slug === storeFilter)
      : weekEventsAllStores;

  const productAgg = new Map();
  const storeAgg = new Map();
  const dailyMap = new Map(weekBounds.days.map((day) => [day, { date: day, qty: 0, requests: 0 }]));

  let totalUnits = 0;
  for (const ev of filteredEvents) {
    const qty = Math.max(1, Math.floor(Number(ev.qty) || 1));
    totalUnits += qty;

    const pKey = `${ev.store_slug}::${String(ev.product_id ?? ev.product_name)}`;
    const existing = productAgg.get(pKey) || {
      store_slug: ev.store_slug,
      store_name: storeNamesMap.get(ev.store_slug) || ev.store_slug,
      product_id: ev.product_id,
      product_name: ev.product_name || 'Producto',
      sku: ev.sku || '',
      total_qty: 0,
      requests_count: 0,
      last_requested_at: ev.created_at || ''
    };
    existing.total_qty += qty;
    existing.requests_count += 1;
    if (ev.created_at && ev.created_at > existing.last_requested_at) {
      existing.last_requested_at = ev.created_at;
    }
    productAgg.set(pKey, existing);

    if (dailyMap.has(ev.local_date)) {
      const bucket = dailyMap.get(ev.local_date);
      bucket.qty += qty;
      bucket.requests += 1;
    }
  }

  for (const ev of weekEventsAllStores) {
    const qty = Math.max(1, Math.floor(Number(ev.qty) || 1));
    const sItem = storeAgg.get(ev.store_slug) || {
      store_slug: ev.store_slug,
      store_name: storeNamesMap.get(ev.store_slug) || ev.store_slug,
      total_qty: 0,
      requests_count: 0
    };
    sItem.total_qty += qty;
    sItem.requests_count += 1;
    storeAgg.set(ev.store_slug, sItem);
  }

  const ranking = Array.from(productAgg.values()).sort(
    (a, b) => b.total_qty - a.total_qty || b.requests_count - a.requests_count
  );
  const byStore = Array.from(storeAgg.values()).sort(
    (a, b) => b.total_qty - a.total_qty || b.requests_count - a.requests_count
  );
  const recentEvents = [...filteredEvents]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 40)
    .map((ev) => ({
      ...ev,
      store_name: storeNamesMap.get(ev.store_slug) || ev.store_slug
    }));

  return {
    week: weekBounds,
    current_week: currentWeek,
    current_local_date: currentLocalDate,
    store_filter: storeFilter || 'all',
    available_weeks: availableWeeks,
    summary: {
      total_requests: filteredEvents.length,
      total_units: totalUnits,
      unique_products: ranking.length,
      top_product: ranking[0] || null,
      top_store: byStore[0] || null
    },
    ranking,
    by_store: byStore,
    daily: Array.from(dailyMap.values()),
    recent_events: recentEvents
  };
}

async function serveStaticFile(res, filePath, { isAdminHtml = false, isStoreHtml = false } = {}) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const buf = await fsp.readFile(filePath);

  setBaseSecurityHeaders(res);
  if (ext === '.svg') {
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  } else if (isAdminHtml) {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; font-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    );
  } else if (isStoreHtml) {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    );
  }

  res.writeHead(200, { 'Content-Type': mime });
  res.end(buf);
}

function collectReferencedImages(catalog, slug) {
  const prefix = `/assets/img/${slug}/`;
  const urls = new Set();
  if (typeof catalog?.business?.logo_url === 'string' && catalog.business.logo_url.startsWith(prefix)) {
    urls.add(catalog.business.logo_url);
  }
  for (const prod of catalog?.products || []) {
    if (typeof prod?.image_url === 'string' && prod.image_url.startsWith(prefix)) {
      urls.add(prod.image_url);
    }
  }
  return urls;
}

async function cleanupRemovedImages(slug, oldUrls, newUrls) {
  const storeImgDir = path.join(PUBLIC_DIR, 'assets', 'img', slug);
  const prefix = `/assets/img/${slug}/`;
  const removed = [];

  for (const url of oldUrls) {
    if (newUrls.has(url) || !url.startsWith(prefix)) continue;
    const rel = url.slice(prefix.length);
    const safePath = resolveSafeChildPath(storeImgDir, rel);
    if (!safePath) continue;
    try {
      await fsp.unlink(safePath);
      removed.push(url);
    } catch {
      // Ignorar si ya no existía en disco
    }
  }

  return removed;
}

async function handleImageUpload(req, res, slug, kind) {
  const targetImgDir = path.join(PUBLIC_DIR, 'assets', 'img', slug);
  await fsp.mkdir(targetImgDir, { recursive: true });

  const rawBuffer = await readRequestBuffer(req, MAX_UPLOAD_BYTES);
  if (rawBuffer.length === 0) {
    sendJson(res, 400, { ok: false, error: 'No se recibió ningún archivo.' });
    return;
  }

  let rawName = 'imagen';
  try {
    rawName = decodeURIComponent(String(req.headers['x-filename'] || 'imagen'));
  } catch {
    rawName = 'imagen';
  }

  const detected = detectImageKind(rawBuffer);
  if (!detected) {
    sendJson(res, 415, {
      ok: false,
      error: 'Formato no soportado. Usa JPG, PNG, WebP (o SVG solo para logotipo).'
    });
    return;
  }

  if (detected === 'svg') {
    if (kind !== 'logo') {
      sendJson(res, 415, {
        ok: false,
        error: 'Las fotos de productos deben ser JPG, PNG o WebP (no SVG).'
      });
      return;
    }
    const svgCheck = validateSafeSvg(rawBuffer);
    if (!svgCheck.ok) {
      sendJson(res, 400, { ok: false, error: svgCheck.error });
      return;
    }
    const fileName = buildImmutableFilename(rawName, 'svg');
    const outPath = path.join(targetImgDir, fileName);
    await fsp.writeFile(outPath, rawBuffer);
    sendJson(res, 200, {
      ok: true,
      url: `/assets/img/${slug}/${fileName}`,
      bytes: rawBuffer.length
    });
    return;
  }

  if (rawBuffer.length <= MAX_IMAGE_BYTES) {
    const fileName = buildImmutableFilename(rawName, detected);
    const outPath = path.join(targetImgDir, fileName);
    await fsp.writeFile(outPath, rawBuffer);
    sendJson(res, 200, {
      ok: true,
      url: `/assets/img/${slug}/${fileName}`,
      bytes: rawBuffer.length
    });
    return;
  }

  if (detected === 'webp') {
    sendJson(res, 415, {
      ok: false,
      error: 'Este WebP supera 250 KB. Sube la imagen desde el navegador del panel para comprimirla automáticamente.'
    });
    return;
  }

  // Respaldo servidor PowerShell únicamente para JPG/PNG > 250 KB fuera del navegador
  const tmpId = crypto.randomUUID();
  const tmpIn = path.join(PANEL_DIR, `.upload-in-${tmpId}.${detected}`);
  const tmpOut = path.join(PANEL_DIR, `.upload-out-${tmpId}.jpg`);

  try {
    await fsp.writeFile(tmpIn, rawBuffer);
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        PROCESS_IMAGE_PS1,
        '-InputPath',
        tmpIn,
        '-OutputPath',
        tmpOut
      ],
      { timeout: 15000, windowsHide: true, maxBuffer: 1024 * 1024 }
    );

    const outBuf = await fsp.readFile(tmpOut);
    if (outBuf.length > MAX_IMAGE_BYTES) {
      sendJson(res, 400, { ok: false, error: 'La imagen sigue pesando más de 250 KB.' });
      return;
    }

    const fileName = buildImmutableFilename(rawName, 'jpg');
    const finalPath = path.join(targetImgDir, fileName);
    await fsp.writeFile(finalPath, outBuf);
    sendJson(res, 200, {
      ok: true,
      url: `/assets/img/${slug}/${fileName}`,
      bytes: outBuf.length
    });
  } finally {
    await fsp.unlink(tmpIn).catch(() => {});
    await fsp.unlink(tmpOut).catch(() => {});
  }
}

async function handleApi(req, res, urlObj) {
  const method = (req.method || 'GET').toUpperCase();
  const pathname = urlObj.pathname;

  if (method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true, app: 'catalogo-digital-admin', pid: process.pid });
    return;
  }

  if (method === 'GET' && pathname === '/api/stores') {
    const { stores } = await listAllStores();
    sendJson(res, 200, {
      ok: true,
      palettes: COLOR_PALETTES,
      current_week: getIsoWeekFromLocalDate(getDrLocalDate()),
      stores
    });
    return;
  }

  if (method === 'POST' && pathname === '/api/stores') {
    const body = await readJsonBody(req);
    const slug = String(body.slug || '').trim().toLowerCase();
    if (!isValidSlug(slug)) {
      sendJson(res, 400, {
        ok: false,
        error: 'El identificador (slug) debe tener 3–60 caracteres en minúsculas, números o guiones y no ser reservado.'
      });
      return;
    }

    const result = await catalogQueue(async () => {
      const targetPath = path.join(DATA_DIR, `${slug}.json`);
      if (fs.existsSync(targetPath)) {
        return { status: 409, payload: { ok: false, error: `Ya existe una tienda con el slug "${slug}".` } };
      }

      const name = String(body.name || '').trim();
      const phoneParsed = normalizeWhatsAppPhone(body.whatsapp_phone);
      if (!phoneParsed.ok) {
        return { status: 400, payload: { ok: false, error: phoneParsed.error } };
      }
      const whatsappPhone = phoneParsed.digits;
      const currencyCode = body.currency_code === 'USD' ? 'USD' : 'DOP';
      const accentColor = HEX_COLOR_REGEX.test(body.accent_color || '') ? body.accent_color : '#171614';

      const newCatalog = {
        schema_version: 1,
        business: {
          slug,
          name,
          description: String(body.description || '').trim(),
          whatsapp_phone: whatsappPhone,
          currency_code: currencyCode,
          logo_url: '',
          accent_color: accentColor,
          location_text: String(body.location_text || '').trim(),
          hours_text: String(body.hours_text || '').trim()
        },
        categories: [{ id: 1, name: 'General' }],
        products: []
      };

      const errors = validateCatalogPayload(newCatalog, slug, PUBLIC_DIR);
      if (errors.length > 0) {
        return { status: 400, payload: { ok: false, error: errors[0], errors } };
      }

      await fsp.mkdir(path.join(PUBLIC_DIR, 'assets', 'img', slug), { recursive: true });
      await writeFileAtomic(targetPath, `${JSON.stringify(newCatalog, null, 2)}\n`);

      let buildWarning = null;
      try {
        await runBuildPipeline();
      } catch (buildErr) {
        buildWarning = buildErr.message || 'No se pudo compilar automáticamente.';
      }

      return { status: 201, payload: { ok: true, slug, catalog: newCatalog, buildWarning } };
    });

    sendJson(res, result.status, result.payload);
    return;
  }

  const storeCleanupMatch = pathname.match(/^\/api\/stores\/([^/]+)\/cleanup-images$/);
  if (method === 'POST' && storeCleanupMatch) {
    const slug = storeCleanupMatch[1];
    if (!isValidSlug(slug) || !fs.existsSync(path.join(DATA_DIR, `${slug}.json`))) {
      sendJson(res, 404, { ok: false, error: 'Tienda no encontrada.' });
      return;
    }

    const result = await catalogQueue(async () => {
      const { catalog } = await readStoreFile(slug);
      const activeUrls = collectReferencedImages(catalog, slug);
      const storeImgDir = path.join(PUBLIC_DIR, 'assets', 'img', slug);
      const removed = [];

      if (fs.existsSync(storeImgDir)) {
        const files = await fsp.readdir(storeImgDir, { withFileTypes: true });
        for (const entry of files) {
          if (!entry.isFile()) continue;
          const url = `/assets/img/${slug}/${entry.name}`;
          if (activeUrls.has(url)) continue;
          const safePath = resolveSafeChildPath(storeImgDir, entry.name);
          if (!safePath) continue;
          await fsp.unlink(safePath);
          removed.push(url);
        }
      }

      return { ok: true, removed };
    });

    sendJson(res, 200, result);
    return;
  }

  const storeImgMatch = pathname.match(/^\/api\/stores\/([^/]+)\/images$/);
  if (method === 'POST' && storeImgMatch) {
    const slug = storeImgMatch[1];
    if (!isValidSlug(slug) || !fs.existsSync(path.join(DATA_DIR, `${slug}.json`))) {
      sendJson(res, 404, { ok: false, error: 'Tienda no encontrada.' });
      return;
    }
    const kind = urlObj.searchParams.get('kind') === 'logo' ? 'logo' : 'product';
    await handleImageUpload(req, res, slug, kind);
    return;
  }

  const storeMatch = pathname.match(/^\/api\/stores\/([^/]+)$/);
  if (storeMatch) {
    const slug = storeMatch[1];
    if (!isValidSlug(slug)) {
      sendJson(res, 400, { ok: false, error: 'Slug inválido.' });
      return;
    }

    const filePath = path.join(DATA_DIR, `${slug}.json`);
    if (!fs.existsSync(filePath)) {
      sendJson(res, 404, { ok: false, error: 'Tienda no encontrada.' });
      return;
    }

    if (method === 'GET') {
      const data = await readStoreFile(slug);
      sendJson(res, 200, { ok: true, ...data, accent_info: resolveAccentTheme(data.catalog.business.accent_color) });
      return;
    }

    if (method === 'PUT') {
      const body = await readJsonBody(req);
      const expectedRev = typeof body.rev === 'string' ? body.rev : '';
      const payload = body.catalog;

      const result = await catalogQueue(async () => {
        const current = await readStoreFile(slug);
        if (!expectedRev || expectedRev !== current.rev) {
          return {
            status: 409,
            payload: {
              ok: false,
              error: 'El archivo cambió en disco fuera del panel. Recarga la tienda antes de guardar.'
            }
          };
        }

        if (payload && payload.business && typeof payload.business === 'object') {
          const phoneParsed = normalizeWhatsAppPhone(payload.business.whatsapp_phone);
          if (!phoneParsed.ok) {
            return { status: 400, payload: { ok: false, error: phoneParsed.error } };
          }
          payload.business.whatsapp_phone = phoneParsed.digits;
        }

        if (payload && Array.isArray(payload.products)) {
          for (const p of payload.products) {
            if (p && p.price_cents === 0) {
              p.compare_at_price_cents = null;
            }
          }
        }

        const errors = validateCatalogPayload(payload, slug, PUBLIC_DIR);
        if (errors.length > 0) {
          return { status: 400, payload: { ok: false, error: errors[0], errors } };
        }

        const oldUrls = collectReferencedImages(current.catalog, slug);
        const newUrls = collectReferencedImages(payload, slug);

        await writeFileAtomic(filePath, `${JSON.stringify(payload, null, 2)}\n`);
        const removedImages = await cleanupRemovedImages(slug, oldUrls, newUrls);
        const updated = await readStoreFile(slug);
        return {
          status: 200,
          payload: {
            ok: true,
            rev: updated.rev,
            needsBuild: updated.needsBuild,
            catalog: updated.catalog,
            removed_images: removedImages
          }
        };
      });

      sendJson(res, result.status, result.payload);
      return;
    }
  }

  if (method === 'POST' && pathname === '/api/build') {
    const result = await catalogQueue(async () => {
      try {
        return { status: 200, payload: await runBuildPipeline() };
      } catch (err) {
        return {
          status: 400,
          payload: {
            ok: false,
            error: 'Error al validar o compilar el sitio.',
            stdout: err.stdout || '',
            stderr: err.stderr || err.message || ''
          }
        };
      }
    });
    sendJson(res, result.status, result.payload);
    return;
  }

  if (method === 'GET' && pathname === '/api/analytics/weekly') {
    const week = urlObj.searchParams.get('week') || '';
    const rawStore = urlObj.searchParams.get('store') || 'all';
    const storeFilter = rawStore === 'all' || isValidSlug(rawStore) ? rawStore : 'all';
    const [{ stores }, analyticsData] = await Promise.all([listAllStores(), loadAnalytics()]);
    const report = buildWeeklyAnalyticsReport(analyticsData, stores, week, storeFilter);
    sendJson(res, 200, { ok: true, ...report });
    return;
  }

  if (method === 'GET' && pathname === '/api/analytics/export.csv') {
    const week = urlObj.searchParams.get('week') || '';
    const rawStore = urlObj.searchParams.get('store') || 'all';
    const storeFilter = rawStore === 'all' || isValidSlug(rawStore) ? rawStore : 'all';
    const [{ stores }, analyticsData] = await Promise.all([listAllStores(), loadAnalytics()]);
    const report = buildWeeklyAnalyticsReport(analyticsData, stores, week, storeFilter);

    const header = [
      'Posicion',
      'Semana',
      'Tienda',
      'Slug',
      'Producto',
      'SKU',
      'Unidades_Demandadas',
      'Solicitudes'
    ].join(',');
    const rows = report.ranking.map((row, idx) =>
      [
        idx + 1,
        report.week.week,
        row.store_name,
        row.store_slug,
        row.product_name,
        row.sku || '',
        row.total_qty,
        row.requests_count
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    const csv = `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
    setBaseSecurityHeaders(res);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="demanda-${report.week.week}-${report.store_filter}.csv"`
    );
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8' });
    res.end(csv);
    return;
  }

  if (method === 'POST' && pathname === '/api/analytics/parse-whatsapp') {
    const body = await readJsonBody(req);
    const [{ validCatalogs }, analyticsData] = await Promise.all([listAllStores(), loadAnalytics()]);
    const parsed = parseWhatsAppOrder(body.text, validCatalogs);
    if (!parsed.ok) {
      sendJson(res, 400, parsed);
      return;
    }
    const duplicateHashExists = analyticsData.events.some(
      (ev) => ev.message_hash && ev.message_hash === parsed.message_hash
    );
    sendJson(res, 200, { ...parsed, duplicate_hash_exists: duplicateHashExists });
    return;
  }

  if (method === 'POST' && pathname === '/api/analytics/events') {
    const body = await readJsonBody(req);
    const rawItems = Array.isArray(body.items) ? body.items : [body];
    if (rawItems.length === 0 || rawItems.length > 50) {
      sendJson(res, 400, { ok: false, error: 'Envía entre 1 y 50 solicitudes por lote.' });
      return;
    }

    const { validCatalogs } = await listAllStores();
    const storeMap = new Map(validCatalogs.map((c) => [c.business.slug, c]));
    const now = new Date();
    const defaultLocalDate = getDrLocalDate(now);
    const createdEvents = [];

    for (const item of rawItems) {
      if (!item || typeof item !== 'object') {
        sendJson(res, 400, { ok: false, error: 'Evento inválido.' });
        return;
      }
      const slug = String(item.store_slug || '').trim();
      const store = storeMap.get(slug);
      if (!store) {
        sendJson(res, 400, { ok: false, error: `Tienda desconocida: "${slug}".` });
        return;
      }

      const qty = Number(item.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
        sendJson(res, 400, { ok: false, error: 'La cantidad debe ser un entero entre 1 y 99.' });
        return;
      }

      const product = (store.products || []).find((p) => String(p.id) === String(item.product_id));
      const productName = product ? product.name : String(item.product_name || '').trim();
      if (!productName) {
        sendJson(res, 400, { ok: false, error: 'Falta el nombre o ID del producto.' });
        return;
      }

      const localDate = /^\d{4}-\d{2}-\d{2}$/.test(String(item.local_date || ''))
        ? String(item.local_date)
        : defaultLocalDate;
      const isoWeek = getIsoWeekFromLocalDate(localDate);
      if (!isoWeek) {
        sendJson(res, 400, { ok: false, error: 'Fecha local inválida.' });
        return;
      }

      createdEvents.push({
        id: crypto.randomUUID(),
        store_slug: slug,
        product_id: product ? product.id : item.product_id ?? null,
        product_name: productName.slice(0, 120),
        sku: product ? product.sku || '' : String(item.sku || '').slice(0, 40),
        qty,
        source: item.source === 'whatsapp_paste' ? 'whatsapp_paste' : 'manual',
        message_hash: typeof item.message_hash === 'string' ? item.message_hash : null,
        local_date: localDate,
        iso_week: isoWeek,
        created_at: now.toISOString()
      });
    }

    await analyticsQueue(async () => {
      const data = await loadAnalytics();
      data.events.push(...createdEvents);
      await saveAnalytics(data);
    });

    sendJson(res, 201, { ok: true, added: createdEvents.length, events: createdEvents });
    return;
  }

  const delMatch = pathname.match(/^\/api\/analytics\/events\/([a-zA-Z0-9-]+)$/);
  if (method === 'DELETE' && delMatch) {
    const eventId = delMatch[1];
    const removed = await analyticsQueue(async () => {
      const data = await loadAnalytics();
      const prevLen = data.events.length;
      data.events = data.events.filter((ev) => ev.id !== eventId);
      if (data.events.length === prevLen) {
        return false;
      }
      await saveAnalytics(data);
      return true;
    });

    if (!removed) {
      sendJson(res, 404, { ok: false, error: 'Registro no encontrado.' });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Ruta API no encontrada.' });
}

async function handleStatic(req, res, urlObj) {
  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    sendText(res, 405, 'Método no permitido');
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(urlObj.pathname);
  } catch {
    sendText(res, 400, 'URL inválida');
    return;
  }

  if (decodedPath === '/' || decodedPath === '/index.html') {
    await serveStaticFile(res, path.join(PANEL_PUBLIC_DIR, 'index.html'), { isAdminHtml: true });
    return;
  }

  if (decodedPath === '/admin.css' || decodedPath === '/admin.js') {
    const safeAdminFile = resolveSafeChildPath(PANEL_PUBLIC_DIR, decodedPath.slice(1));
    if (safeAdminFile) {
      await serveStaticFile(res, safeAdminFile);
      return;
    }
  }

  if (decodedPath.startsWith('/assets/')) {
    const safeAsset = resolveSafeChildPath(
      path.join(PUBLIC_DIR, 'assets'),
      decodedPath.slice('/assets/'.length)
    );
    if (safeAsset && fs.statSync(safeAsset).isFile()) {
      await serveStaticFile(res, safeAsset);
      return;
    }
  }

  if (decodedPath.startsWith('/data/') && decodedPath.endsWith('.json')) {
    const safeData = resolveSafeChildPath(
      path.join(PUBLIC_DIR, 'data'),
      decodedPath.slice('/data/'.length)
    );
    if (safeData && fs.statSync(safeData).isFile()) {
      await serveStaticFile(res, safeData);
      return;
    }
  }

  const storeRouteMatch = decodedPath.match(/^\/c\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/(index\.html|theme\.css)?)?$/);
  if (storeRouteMatch) {
    const slug = storeRouteMatch[1];
    if (isValidSlug(slug)) {
      const targetFile = storeRouteMatch[2] || 'index.html';
      const safeStoreFile = resolveSafeChildPath(
        path.join(PUBLIC_DIR, 'c', slug),
        targetFile
      );
      if (safeStoreFile && fs.statSync(safeStoreFile).isFile()) {
        await serveStaticFile(res, safeStoreFile, { isStoreHtml: targetFile === 'index.html' });
        return;
      }
    }
  }

  sendText(res, 404, 'Archivo no encontrado');
}

const server = http.createServer(async (req, res) => {
  let urlObj;
  try {
    urlObj = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  } catch {
    sendText(res, 400, 'URL inválida');
    return;
  }

  const securityCheck = checkLocalSecurity(req, urlObj);
  if (!securityCheck.ok) {
    if (urlObj.pathname.startsWith('/api/')) {
      sendJson(res, securityCheck.status, { ok: false, error: securityCheck.error });
    } else {
      sendText(res, securityCheck.status, securityCheck.error);
    }
    return;
  }

  try {
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
    } else {
      await handleStatic(req, res, urlObj);
    }
  } catch (err) {
    const status = err && err.statusCode ? err.statusCode : 500;
    const message = err && err.message ? err.message : 'Error interno del servidor.';
    if (urlObj.pathname.startsWith('/api/')) {
      sendJson(res, status, { ok: false, error: message });
    } else {
      sendText(res, status, message);
    }
  }
});

function openBrowser() {
  execFile('cmd.exe', ['/c', 'start', '', `http://${HOST}:${PORT}`], { windowsHide: true }, () => {});
}

const shouldOpen = process.argv.includes('--open');

server.on('error', async (err) => {
  if (err && err.code === 'EADDRINUSE') {
    try {
      const resp = await fetch(`http://${HOST}:${PORT}/api/health`);
      const data = await resp.json();
      if (data && data.app === 'catalogo-digital-admin') {
        console.log(`El panel ya estaba abierto en http://${HOST}:${PORT}.`);
        if (shouldOpen) openBrowser();
        process.exit(0);
      }
    } catch {
      // Otro proceso ocupa el puerto 4321
    }
    console.error(`Error: el puerto ${PORT} ya está en uso por otra aplicación.`);
    process.exit(1);
  }
  console.error('Error iniciando el servidor:', err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Panel de Catálogos Digitales listo en http://${HOST}:${PORT}`);
  if (shouldOpen) {
    openBrowser();
  }
});
