import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const TEMPLATE_PATH = path.join(ROOT_DIR, 'templates', 'catalog.html');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');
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
  const siteUrl = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  const jsonFiles = fs
    .readdirSync(DATA_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort();

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const parsedCatalogs = [];

  for (const fileName of jsonFiles) {
    const raw = fs.readFileSync(path.join(DATA_DIR, fileName), 'utf8');
    const catalog = JSON.parse(raw);
    parsedCatalogs.push(catalog);
    const slug = catalog.business.slug;

    const rendered = renderCatalogHtml(template, catalog, siteUrl, false);
    const targetDir = path.join(OUT_DIR, slug);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, 'index.html'), rendered, 'utf8');
  }

  const defaultCatalog =
    parsedCatalogs.find((c) => c.business.slug === 'mi-tienda') || parsedCatalogs[0];
  if (defaultCatalog) {
    const rootHtml = renderCatalogHtml(template, defaultCatalog, siteUrl, true);
    fs.writeFileSync(PUBLIC_INDEX_PATH, rootHtml, 'utf8');
  }

  console.log(`Build completado: ${jsonFiles.length} página(s) generada(s) en public/c/ y public/index.html.`);
}

main();
