import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const TEMPLATE_PATH = path.join(ROOT_DIR, 'templates', 'catalog.html');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');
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

function resolveOgImage(catalog) {
  if (catalog.business.logo_url) {
    return catalog.business.logo_url;
  }
  const firstVisible = (catalog.products || []).find(
    (p) => p && p.status !== 'hidden' && typeof p.image_url === 'string' && p.image_url
  );
  return firstVisible ? firstVisible.image_url : '/assets/img/placeholder.svg';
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

  for (const fileName of jsonFiles) {
    const raw = fs.readFileSync(path.join(DATA_DIR, fileName), 'utf8');
    const catalog = JSON.parse(raw);
    const { business } = catalog;
    const slug = business.slug;

    const titleText = `${business.name} — Catálogo Digital`;
    const descriptionText =
      business.description && business.description.trim()
        ? business.description.trim()
        : `Explora el catálogo digital de ${business.name} y haz tu pedido por WhatsApp.`;
    const relativeImage = resolveOgImage(catalog);
    const ogImage = siteUrl ? `${siteUrl}${relativeImage}` : relativeImage;
    const ogUrl = siteUrl ? `${siteUrl}/c/${slug}/` : `/c/${slug}/`;

    const rendered = template
      .replaceAll('{{SLUG}}', escapeHtml(slug))
      .replaceAll('{{TITLE}}', escapeHtml(titleText))
      .replaceAll('{{OG_TITLE}}', escapeHtml(titleText))
      .replaceAll('{{OG_DESCRIPTION}}', escapeHtml(descriptionText))
      .replaceAll('{{OG_IMAGE}}', escapeHtml(ogImage))
      .replaceAll('{{OG_URL}}', escapeHtml(ogUrl));

    if (/\{\{[A-Z0-9_]+\}\}/.test(rendered)) {
      console.error(`Quedaron tokens sin reemplazar al generar public/c/${slug}/index.html`);
      process.exit(1);
    }

    const targetDir = path.join(OUT_DIR, slug);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, 'index.html'), rendered, 'utf8');
  }

  console.log(`Build completado: ${jsonFiles.length} página(s) generada(s) en public/c/.`);
}

main();
