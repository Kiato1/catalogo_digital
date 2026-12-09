import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import {
  buildCartWhatsAppUrl,
  computeCartTotals,
  formatCartTotalSummary,
  formatPrice,
  isValidSlug,
  parsePesosToCents,
  resolveAccentTheme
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
