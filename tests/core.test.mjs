import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import {
  buildCartItemKey,
  buildCartWhatsAppUrl,
  computeCartTotals,
  formatCartTotalSummary,
  formatOptionsTextarea,
  formatPrice,
  formatVariantText,
  isValidSlug,
  normalizeWhatsAppPhone,
  parseOptionsTextarea,
  parsePesosToCents,
  resolveAccentTheme,
  sanitizeProductOptions,
  validateVariantSelection
} from '../public/assets/js/shared.js';
import {
  escapeCsvCell,
  getDrLocalDate,
  getIsoWeekFromLocalDate,
  parseWhatsAppOrder,
  validateSafeSvg
} from '../admin-panel/lib/helpers.mjs';

const ROOT_DIR = process.cwd();

test('formatPrice formatea centavos enteros DOP y USD sin decimales flotantes', () => {
  assert.equal(formatPrice(0, 'DOP'), 'Consultar precio');
  assert.equal(formatPrice(350000, 'DOP'), 'RD$ 3,500');
  assert.equal(formatPrice(350050, 'DOP'), 'RD$ 3,500.50');
  assert.equal(formatPrice(957505, 'DOP'), 'RD$ 9,575.05');
  assert.equal(formatPrice(125000, 'USD'), 'US$ 1,250.00');
  assert.equal(formatPrice(1999, 'USD'), 'US$ 19.99');
});

test('parsePesosToCents valida entrada decimal limpia y rechaza ambiguedad o negativos', () => {
  assert.deepEqual(parsePesosToCents('3500'), { ok: true, value: 350000 });
  assert.deepEqual(parsePesosToCents('3500.5'), { ok: true, value: 350050 });
  assert.deepEqual(parsePesosToCents('RD$ 9,575.25'), { ok: true, value: 957525 });
  assert.deepEqual(parsePesosToCents('0'), { ok: true, value: 0 });
  assert.deepEqual(parsePesosToCents('', { allowEmpty: true }), { ok: true, value: null });
  assert.equal(parsePesosToCents('', { allowEmpty: false }).ok, false);
  assert.equal(parsePesosToCents('-10').ok, false);
  assert.equal(parsePesosToCents('3,50').ok, false);
  assert.equal(parsePesosToCents('1e5').ok, false);
  assert.equal(parsePesosToCents('100.999').ok, false);
});

test('resolveAccentTheme unifica contraste WCAG de texto y borde (--accent-line)', () => {
  const dark = resolveAccentTheme('#171614');
  assert.equal(dark.cleanHex, '#171614');
  assert.equal(dark.textColor, '#F3F2EE');
  assert.equal(dark.lineColor, '#171614');
  assert.equal(dark.uiSafeOnLight, true);

  const brightYellow = resolveAccentTheme('#F5D90A');
  assert.equal(brightYellow.textColor, '#171614');
  assert.equal(brightYellow.lineColor, '#171614');
  assert.equal(brightYellow.uiSafeOnLight, false);
});

test('computeCartTotals y buildCartWhatsAppUrl manejan totales y truncado <= 2000 chars', () => {
  const availableById = new Map([
    ['1', { id: 1, name: 'Tenis High-Top', sku: 'TEN-01', price_cents: 350000 }],
    ['2', { id: 2, name: 'Servicio Especial', sku: 'SRV-02', price_cents: 0 }]
  ]);

  const mixedTotals = computeCartTotals(
    [
      { id: '1', qty: 2 },
      { id: '2', qty: 3 }
    ],
    availableById
  );
  assert.equal(mixedTotals.totalItems, 5);
  assert.equal(mixedTotals.totalKnownCents, 700000);
  assert.equal(mixedTotals.consultItemCount, 3);
  assert.deepEqual(formatCartTotalSummary(mixedTotals, 'DOP'), {
    main: 'RD$ 7,000',
    note: '+ 3 artículos a consultar'
  });

  const zeroOnlyTotals = computeCartTotals([{ id: '2', qty: 2 }], availableById);
  assert.deepEqual(formatCartTotalSummary(zeroOnlyTotals, 'DOP'), {
    main: 'A consultar',
    note: ''
  });

  // Prueba de truncado seguro con 30 artículos distintos
  const hugeMap = new Map();
  const hugeCart = [];
  for (let i = 1; i <= 30; i += 1) {
    hugeMap.set(String(i), {
      id: i,
      name: `Producto Largo Numero ${i} Edicion Especial Urbana`,
      sku: `SKU-${i}`,
      price_cents: 250000
    });
    hugeCart.push({ id: String(i), qty: 1 });
  }
  const hugeTotals = computeCartTotals(hugeCart, hugeMap);
  const waUrl = buildCartWhatsAppUrl({
    business: { name: 'Mi Tienda', whatsapp_phone: '18492816515', currency_code: 'DOP' },
    totals: hugeTotals,
    pageUrl: 'https://catalogo.ejemplo.workers.dev/c/mi-tienda/',
    maxUrlLength: 2000
  });
  assert.ok(waUrl.length <= 2000);
  const decoded = decodeURIComponent(waUrl.split('?text=')[1]);
  assert.match(decoded, /art[ií]culos m[aá]s/);
  assert.match(decoded, /Total estimado: RD\$ 75,000/);
  assert.match(decoded, /Catálogo: https:\/\//);
});

test('parseWhatsAppOrder interpreta mensajes de carrito, individuales y prefijos copiados', () => {
  const store = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'mi-tienda.json'), 'utf8'));

  const cartMsg =
    '[13:15, 8/12/2026] Cliente: Hola Mi Tienda, quiero hacer este pedido:\r\n\r\n' +
    '- 2x Tenis High-Top Rojo Blanco (SKU TEN-013) — RD$ 7,000\r\n' +
    '- ... y 1 artículo más\r\n\r\nTotal estimado: RD$ 7,000\r\nCatálogo: http://127.0.0.1:4321/c/mi-tienda/';

  const parsedCart = parseWhatsAppOrder(cartMsg, [store]);
  assert.equal(parsedCart.ok, true);
  assert.equal(parsedCart.store_slug, 'mi-tienda');
  assert.equal(parsedCart.truncated_notice, true);
  assert.equal(parsedCart.truncated_count, 1);
  assert.equal(parsedCart.items.length, 1);
  assert.equal(parsedCart.items[0].qty, 2);
  assert.equal(parsedCart.items[0].product_id, 1);

  const singleMsg = 'Hola, me interesa: Fragancia Amaderada 100 ml | SKU: PER-033 | Precio: RD$ 9,575';
  const parsedSingle = parseWhatsAppOrder(singleMsg, [store]);
  assert.equal(parsedSingle.ok, true);
  assert.equal(parsedSingle.items[0].matched, true);
  assert.equal(parsedSingle.items[0].product_id, 2);
});

test('Zona horaria Santo Domingo (UTC-4), validacion SVG y slugs reservados de Windows', () => {
  // Domingo 2026-12-06 23:00 RD = Lunes 2026-12-07 03:00 UTC
  const sundayNightDr = new Date('2026-12-07T03:00:00Z');
  const localYmd = getDrLocalDate(sundayNightDr);
  assert.equal(localYmd, '2026-12-06');
  assert.equal(getIsoWeekFromLocalDate(localYmd), '2026-W49');

  // Limite de fin de ano ISO: 2025-12-31 22:00 RD = 2026-01-01 02:00 UTC
  const nyeDr = new Date('2026-01-01T02:00:00Z');
  const nyeLocal = getDrLocalDate(nyeDr);
  assert.equal(nyeLocal, '2025-12-31');
  assert.equal(getIsoWeekFromLocalDate(nyeLocal), '2026-W01');

  assert.equal(isValidSlug('con'), false);
  assert.equal(isValidSlug('aux'), false);
  assert.equal(isValidSlug('mi-tienda-2'), true);

  const realLogo = fs.readFileSync(
    path.join(ROOT_DIR, 'public', 'assets', 'img', 'mi-tienda', 'logo-v1.svg')
  );
  assert.equal(validateSafeSvg(realLogo).ok, true);
  assert.equal(validateSafeSvg(Buffer.from('<svg><script>alert(1)</script></svg>')).ok, false);
  assert.equal(validateSafeSvg(Buffer.from('<svg><foreignObject/></svg>')).ok, false);
  assert.equal(escapeCsvCell('=1+1'), "'=1+1");
});

test('scripts/build.mjs rechaza SITE_URL con placeholder TU-SUBDOMINIO', () => {
  assert.throws(() => {
    execFileSync(process.execPath, [path.join(ROOT_DIR, 'scripts', 'build.mjs'), '--require-site-url'], {
      cwd: ROOT_DIR,
      env: { ...process.env, SITE_URL: 'https://catalogo-digital.TU-SUBDOMINIO.workers.dev' },
      stdio: 'pipe'
    });
  });
});

test('Variantes talla/color: sanitizacion, clave de carrito, mensaje WhatsApp y parseWhatsAppOrder', () => {
  const options = sanitizeProductOptions([
    { label: ' Talla ', values: ['38', '39', '38', '40'] },
    { label: 'Color', values: ['Rojo/Blanco', 'Negro'] },
    { label: 'talla', values: ['41'] }
  ]);
  assert.deepEqual(options, [
    { label: 'Talla', values: ['38', '39', '40'] },
    { label: 'Color', values: ['Rojo/Blanco', 'Negro'] }
  ]);

  const parsedTextarea = parseOptionsTextarea('Talla: 38, 39, 40\nColor: Rojo/Blanco, Negro');
  assert.equal(parsedTextarea.ok, true);
  assert.deepEqual(parsedTextarea.value, options);
  assert.equal(formatOptionsTextarea(options), 'Talla: 38, 39, 40\nColor: Rojo/Blanco, Negro');
  assert.equal(parseOptionsTextarea('Talla sin dos puntos').ok, false);

  const sneaker = {
    id: 1,
    name: 'Tenis High-Top Rojo Blanco',
    sku: 'TEN-013',
    price_cents: 350000,
    options
  };
  assert.equal(validateVariantSelection(sneaker, { Talla: '39' }).ok, false);
  const validA = validateVariantSelection(sneaker, { Talla: '39', Color: 'Rojo/Blanco' });
  const validB = validateVariantSelection(sneaker, { Talla: '40', Color: 'Negro' });
  assert.equal(validA.ok, true);
  assert.equal(validB.ok, true);
  assert.notEqual(
    buildCartItemKey(1, validA.variant, sneaker.options),
    buildCartItemKey(1, validB.variant, sneaker.options)
  );
  assert.equal(formatVariantText(validA.variant, sneaker.options), 'Talla: 39 · Color: Rojo/Blanco');

  const availableById = new Map([['1', sneaker]]);
  const totals = computeCartTotals(
    [
      { id: '1', qty: 1, variant: validA.variant },
      { id: '1', qty: 2, variant: validB.variant }
    ],
    availableById
  );
  assert.equal(totals.totalItems, 3);
  assert.equal(totals.totalKnownCents, 1050000);
  assert.equal(totals.resolved.length, 2);

  const waUrl = buildCartWhatsAppUrl({
    business: { name: 'Mi Tienda', whatsapp_phone: '18492816515', currency_code: 'DOP' },
    totals,
    pageUrl: 'https://catalogo.ejemplo.workers.dev/c/mi-tienda/'
  });
  const decoded = decodeURIComponent(waUrl.split('?text=')[1]);
  assert.match(decoded, /- 1x Tenis High-Top Rojo Blanco \[Talla: 39 · Color: Rojo\/Blanco\] \(SKU TEN-013\) — RD\$ 3,500/);
  assert.match(decoded, /- 2x Tenis High-Top Rojo Blanco \[Talla: 40 · Color: Negro\] \(SKU TEN-013\) — RD\$ 7,000/);

  const store = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'data', 'mi-tienda.json'), 'utf8'));
  const parsedOrder = parseWhatsAppOrder(decoded, [store]);
  assert.equal(parsedOrder.ok, true);
  assert.equal(parsedOrder.items.length, 2);
  assert.equal(parsedOrder.items[0].matched, true);
  assert.equal(parsedOrder.items[0].product_id, 1);
  assert.equal(parsedOrder.items[1].qty, 2);
});

test('normalizeWhatsAppPhone limpia formatos copiados, agrega +1 RD/EEUU, corrige +33 Francia y reporta errores claros', () => {
  // Copiado de WhatsApp con caracteres Unicode invisibles, +, parentesis y guiones
  const copiedRd = normalizeWhatsAppPhone('\u200E+1 (829) 994-8290');
  assert.equal(copiedRd.ok, true);
  assert.equal(copiedRd.digits, '18299948290');
  assert.equal(copiedRd.formatted, '+1 829-994-8290');
  assert.equal(copiedRd.countryLabel, 'Rep. Dom. (+1)');

  // RD escrito sin 1 (10 digitos)
  const localRd = normalizeWhatsAppPhone('809 555-1234');
  assert.equal(localRd.ok, true);
  assert.equal(localRd.digits, '18095551234');
  assert.equal(localRd.autoCorrected, true);

  // EEUU 10 digitos sin 1
  const localUs = normalizeWhatsAppPhone('(305) 555-1234');
  assert.equal(localUs.ok, true);
  assert.equal(localUs.digits, '13055551234');
  assert.equal(localUs.countryLabel, 'EE. UU. / Canadá (+1)');
  assert.equal(localUs.autoCorrected, true);

  // Francia con +, con 00 y con el (0) intermedio tipico
  const frPlus = normalizeWhatsAppPhone('+33 6 12 34 56 78');
  assert.equal(frPlus.ok, true);
  assert.equal(frPlus.digits, '33612345678');
  assert.equal(frPlus.countryLabel, 'Francia (+33)');

  const frTrunkZero = normalizeWhatsAppPhone('+33 (0)6 12 34 56 78');
  assert.equal(frTrunkZero.ok, true);
  assert.equal(frTrunkZero.digits, '33612345678');
  assert.equal(frTrunkZero.autoCorrected, true);

  const fr00 = normalizeWhatsAppPhone('0033 6 12 34 56 78');
  assert.equal(fr00.ok, true);
  assert.equal(fr00.digits, '33612345678');

  // Enlace wa.me pegado directo
  const waLink = normalizeWhatsAppPhone('https://wa.me/18492816515');
  assert.equal(waLink.ok, true);
  assert.equal(waLink.digits, '18492816515');

  // Errores tipograficos con diagnostico claro
  const missingOne = normalizeWhatsAppPhone('1829994829');
  assert.equal(missingOne.ok, false);
  assert.match(missingOne.error, /Falta 1 dígito/i);

  const extraOne = normalizeWhatsAppPhone('182999482901');
  assert.equal(extraOne.ok, false);
  assert.match(extraOne.error, /Sobra 1 dígito/i);
});
