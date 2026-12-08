import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const TEMPLATE_PATH = path.join(ROOT_DIR, 'templates', 'catalog.html');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const PUBLIC_DATA_DIR = path.join(ROOT_DIR, 'public', 'data');
const PUBLIC_INDEX_PATH = path.join(ROOT_DIR, 'public', 'index.html');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'c');

/**
 * Escapa caracteres especiales HTML para evitar inyecciones al generar metadatos.
 * @param {string} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getRelativeLuminance(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getContrastRatio(l1, l2) {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function resolveAccentTheme(hex) {
  const cleanHex = /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex : '#171614';
  const accentLum = getRelativeLuminance(cleanHex);
  const darkHex = '#171614';
  const lightHex = '#F3F2EE';
  const contrastWithDark = getContrastRatio(accentLum, getRelativeLuminance(darkHex));
  const contrastWithLight = getContrastRatio(accentLum, getRelativeLuminance(lightHex));
  const textColor = contrastWithDark >= contrastWithLight ? darkHex : lightHex;
  // Indicadores y bordes sobre el fondo claro necesitan al menos 3:1 (WCAG 1.4.11).
  const lineColor = contrastWithLight >= 3 ? cleanHex : darkHex;
  return { cleanHex, textColor, lineColor };
}

const PUBLIC_BUSINESS_FIELDS = [
  'slug',
  'name',
  'description',
  'whatsapp_phone',
  'currency_code',
  'logo_url',
  'accent_color',
  'location_text',
  'hours_text'
];
const PUBLIC_CATEGORY_FIELDS = ['id', 'name'];
const PUBLIC_PRODUCT_FIELDS = [
  'id',
  'category_id',
  'name',
  'sku',
  'description',
  'price_cents',
  'compare_at_price_cents',
  'image_url',
  'status',
  'is_featured'
];

/**
 * Copia solo los campos permitidos para que ningún dato interno llegue al JSON público.
 * @param {object} source
 * @param {string[]} fields
 * @returns {object}
 */
function pickFields(source, fields) {
  const result = {};
  for (const field of fields) {
    if (source && Object.hasOwn(source, field)) {
      result[field] = source[field];
    }
  }
  return result;
}

/**
 * Lee y valida SITE_URL. Al desplegar (--require-site-url) es obligatoria para que
 * las vistas previas de WhatsApp e Instagram reciban URLs absolutas.
 * @returns {string}
 */
function resolveSiteUrl() {
  const siteUrl = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  const required = process.argv.includes('--require-site-url');

  if (!siteUrl) {
    if (required) {
      console.error(
        'Falta SITE_URL. Defínela antes de desplegar, por ejemplo en PowerShell:\n' +
          '  $env:SITE_URL = "https://catalogo-digital.TU-SUBDOMINIO.workers.dev"; npm run deploy'
      );
      process.exit(1);
    }
    return '';
  }

  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(siteUrl)) {
    console.error(`SITE_URL ("${siteUrl}") debe ser un origen https sin ruta, por ejemplo https://mitienda.com`);
    process.exit(1);
  }
  return siteUrl;
}

function isRasterImage(url) {
  return typeof url === 'string' && url.length > 0 && !url.toLowerCase().endsWith('.svg');
}

function resolveOgImage(catalog) {
  const visible = (catalog.products || []).filter(
    (p) => p && p.status !== 'hidden' && isRasterImage(p.image_url)
  );
  const featured = visible.find((p) => p.is_featured && p.status !== 'out_of_stock');
  if (featured) {
    return featured.image_url;
  }
  if (visible.length > 0) {
    return visible[0].image_url;
  }
  if (isRasterImage(catalog.business.logo_url)) {
    return catalog.business.logo_url;
  }
  return '/assets/img/placeholder.svg';
}

function renderCatalogHtml(template, catalog, siteUrl, isRoot = false) {
  const { business } = catalog;
  const slug = business.slug;
  const titleText = `${business.name} — Catálogo Digital`;
  const descriptionText =
    business.description && business.description.trim()
      ? business.description.trim()
      : `Explora el catálogo digital de ${business.name} y haz tu pedido por WhatsApp.`;
  const relativeImage = resolveOgImage(catalog);
  const ogImage = siteUrl ? `${siteUrl}${relativeImage}` : relativeImage;
  const ogUrl = isRoot
    ? siteUrl
      ? `${siteUrl}/`
      : '/'
    : siteUrl
      ? `${siteUrl}/c/${slug}/`
      : `/c/${slug}/`;

  const rendered = template
    .replaceAll('{{SLUG}}', escapeHtml(slug))
    .replaceAll('{{TITLE}}', escapeHtml(titleText))
    .replaceAll('{{OG_TITLE}}', escapeHtml(titleText))
    .replaceAll('{{OG_DESCRIPTION}}', escapeHtml(descriptionText))
    .replaceAll('{{FEATURED_IMAGE}}', escapeHtml(relativeImage))
    .replaceAll('{{OG_IMAGE}}', escapeHtml(ogImage))
    .replaceAll('{{OG_URL}}', escapeHtml(ogUrl));

  if (/\{\{[A-Z0-9_]+\}\}/.test(rendered)) {
    console.error(`Quedaron tokens sin reemplazar al generar HTML para ${slug}`);
    process.exit(1);
  }

  return rendered;
}

function main() {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    console.error(`No existe la plantilla: ${TEMPLATE_PATH}`);
    process.exit(1);
  }

  const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');
  const siteUrl = resolveSiteUrl();
  const jsonFiles = fs
    .readdirSync(DATA_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort();

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.rmSync(PUBLIC_DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(PUBLIC_DATA_DIR, { recursive: true });

  const parsedCatalogs = [];

  for (const fileName of jsonFiles) {
    const raw = fs.readFileSync(path.join(DATA_DIR, fileName), 'utf8');
    const catalog = JSON.parse(raw);
    const publicCatalog = {
      schema_version: catalog.schema_version,
      business: pickFields(catalog.business, PUBLIC_BUSINESS_FIELDS),
      categories: (catalog.categories || []).map((c) => pickFields(c, PUBLIC_CATEGORY_FIELDS)),
      products: (catalog.products || [])
        .filter((p) => p && p.status !== 'hidden')
        .map((p) => pickFields(p, PUBLIC_PRODUCT_FIELDS))
    };

    parsedCatalogs.push(publicCatalog);
    const slug = publicCatalog.business.slug;

    fs.writeFileSync(
      path.join(PUBLIC_DATA_DIR, `${slug}.json`),
      `${JSON.stringify(publicCatalog, null, 2)}\n`,
      'utf8'
    );

    const rendered = renderCatalogHtml(template, publicCatalog, siteUrl, false);
    const targetDir = path.join(OUT_DIR, slug);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, 'index.html'), rendered, 'utf8');

    const { cleanHex, textColor, lineColor } = resolveAccentTheme(publicCatalog.business.accent_color);
    const themeCss = `:root {\n  --accent: ${cleanHex};\n  --accent-text: ${textColor};\n  --accent-line: ${lineColor};\n}\n`;
    fs.writeFileSync(path.join(targetDir, 'theme.css'), themeCss, 'utf8');
  }

  const defaultCatalog =
    parsedCatalogs.find((c) => c.business.slug === 'mi-tienda') || parsedCatalogs[0];
  if (defaultCatalog) {
    const rootHtml = renderCatalogHtml(template, defaultCatalog, siteUrl, true);
    fs.writeFileSync(PUBLIC_INDEX_PATH, rootHtml, 'utf8');
  }

  console.log(
    `Build completado: ${jsonFiles.length} catálogo(s) generado(s) en public/c/, public/data/ (sin hidden) y public/index.html.`
  );
}

main();
