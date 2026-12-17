import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_STATUSES,
  HEX_COLOR_REGEX,
  MAX_IMAGE_BYTES,
  MAX_OPTION_GROUPS,
  MAX_OPTION_VALUES,
  PHONE_REGEX,
  isValidSlug,
  normalizeText
} from '../public/assets/js/shared.js';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');

function validateLocalImage(fileLabel, fieldName, rawUrl, { required, slug }) {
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

  const relativePath = value.slice(1).split('/').join(path.sep);
  const fullPath = path.join(PUBLIC_DIR, relativePath);
  const normalizedPublic = path.resolve(PUBLIC_DIR) + path.sep;
  if (!path.resolve(fullPath).startsWith(normalizedPublic)) {
    errors.push(`${fileLabel}: ${fieldName} apunta fuera de public/.`);
    return errors;
  }

  if (!fs.existsSync(fullPath)) {
    errors.push(`${fileLabel}: ${fieldName} no existe en disco (${fullPath}).`);
    return errors;
  }

  const stat = fs.statSync(fullPath);
  if (!stat.isFile()) {
    errors.push(`${fileLabel}: ${fieldName} no es un archivo válido (${fullPath}).`);
    return errors;
  }

  if (stat.size > MAX_IMAGE_BYTES) {
    errors.push(
      `${fileLabel}: ${fieldName} pesa ${stat.size} bytes y supera el límite de ${MAX_IMAGE_BYTES} bytes (250 KB).`
    );
  }

  return errors;
}

function validateCatalogFile(fileName) {
  const errors = [];
  const fullPath = path.join(DATA_DIR, fileName);
  const expectedSlug = path.basename(fileName, '.json');

  const rawBuffer = fs.readFileSync(fullPath);
  if (rawBuffer.length >= 3 && rawBuffer[0] === 0xef && rawBuffer[1] === 0xbb && rawBuffer[2] === 0xbf) {
    errors.push(`${fileName}: el archivo tiene BOM UTF-8. Guárdalo como UTF-8 sin BOM.`);
    return errors;
  }

  let data;
  try {
    data = JSON.parse(rawBuffer.toString('utf8'));
  } catch (err) {
    errors.push(`${fileName}: JSON inválido (${err.message}).`);
    return errors;
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    errors.push(`${fileName}: la raíz debe ser un objeto JSON.`);
    return errors;
  }

  if (data.schema_version !== 1) {
    errors.push(`${fileName}: schema_version debe ser 1.`);
  }

  const b = data.business;
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    errors.push(`${fileName}: falta el objeto business.`);
    return errors;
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

  errors.push(
    ...validateLocalImage(fileName, 'business.logo_url', b.logo_url, { required: false, slug: expectedSlug })
  );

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

    if (prod.options !== undefined && prod.options !== null) {
      if (!Array.isArray(prod.options)) {
        errors.push(`${label}: options debe ser un arreglo.`);
      } else if (prod.options.length > MAX_OPTION_GROUPS) {
        errors.push(`${label}: options supera el máximo de ${MAX_OPTION_GROUPS} grupos.`);
      } else {
        const seenLabels = new Set();
        prod.options.forEach((group, gIdx) => {
          const gLabel = `${label} options[${gIdx}]`;
          if (!group || typeof group !== 'object' || Array.isArray(group)) {
            errors.push(`${gLabel}: debe ser un objeto.`);
            return;
          }
          const optName = typeof group.label === 'string' ? group.label.trim() : '';
          if (!optName || optName.length > 30) {
            errors.push(`${gLabel}: label debe tener entre 1 y 30 caracteres.`);
          } else {
            const normLabel = normalizeText(optName);
            if (seenLabels.has(normLabel)) {
              errors.push(`${gLabel}: label duplicado ("${optName}").`);
            }
            seenLabels.add(normLabel);
          }

          if (!Array.isArray(group.values) || group.values.length === 0) {
            errors.push(`${gLabel}: values debe ser un arreglo no vacío.`);
          } else if (group.values.length > MAX_OPTION_VALUES) {
            errors.push(`${gLabel}: supera el máximo de ${MAX_OPTION_VALUES} valores.`);
          } else {
            const seenVals = new Set();
            group.values.forEach((rawVal, vIdx) => {
              const val = typeof rawVal === 'string' ? rawVal.trim() : '';
              if (!val || val.length > 40) {
                errors.push(`${gLabel}.values[${vIdx}]: debe tener entre 1 y 40 caracteres.`);
              } else {
                const normVal = normalizeText(val);
                if (seenVals.has(normVal)) {
                  errors.push(`${gLabel}.values[${vIdx}]: valor duplicado ("${val}").`);
                }
                seenVals.add(normVal);
              }
            });
          }
        });
      }
    }

    errors.push(...validateLocalImage(label, 'image_url', prod.image_url, { required: true, slug: expectedSlug }));
  });

  return errors;
}

function main() {
  if (!fs.existsSync(DATA_DIR)) {
    console.error(`No existe el directorio de datos: ${DATA_DIR}`);
    process.exit(1);
  }

  const jsonFiles = fs
    .readdirSync(DATA_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort();

  if (jsonFiles.length === 0) {
    console.error('No se encontró ningún archivo .json en data/.');
    process.exit(1);
  }

  const allErrors = [];
  for (const fileName of jsonFiles) {
    allErrors.push(...validateCatalogFile(fileName));
  }

  if (allErrors.length > 0) {
    console.error('Errores de validación encontrados:');
    for (const err of allErrors) {
      console.error(` - ${err}`);
    }
    process.exit(1);
  }

  console.log(`Validación exitosa: ${jsonFiles.length} catálogo(s) verificado(s) (${jsonFiles.join(', ')}).`);
}

main();
