import {
  COLOR_PALETTES,
  HEX_COLOR_REGEX,
  formatOptionsTextarea,
  formatPrice as formatCents,
  normalizeWhatsAppPhone,
  parseOptionsTextarea,
  parsePesosToCents,
  resolveAccentTheme
} from '/assets/js/shared.js';

const MAX_IMAGE_BYTES = 240 * 1024;
const PALETTES = COLOR_PALETTES;

const state = {
  stores: [],
  activeView: 'store',
  activeTab: 'products',
  activeSlug: '',
  activeCatalog: null,
  activeRev: '',
  needsBuild: false,
  isDirty: false,
  storeSearch: '',
  productSearch: '',
  productStatusFilter: 'all',
  editingProductIndex: -1,
  uploadedProductImageUrl: '',
  analyticsWeek: '',
  analyticsStoreFilter: 'all',
  analyticsReport: null,
  parsedWhatsApp: null,
  slugManuallyEdited: false
};

const els = {
  storeSearch: document.getElementById('store-search'),
  storeList: document.getElementById('store-list'),
  btnNavAnalytics: document.getElementById('btn-nav-analytics'),
  btnNewStore: document.getElementById('btn-new-store'),
  toastBanner: document.getElementById('toast-banner'),
  storeView: document.getElementById('store-view'),
  analyticsView: document.getElementById('analytics-view'),
  activeStoreName: document.getElementById('active-store-name'),
  activeStoreMeta: document.getElementById('active-store-meta'),
  dirtyBadge: document.getElementById('dirty-badge'),
  buildPendingBadge: document.getElementById('build-pending-badge'),
  btnPreviewStore: document.getElementById('btn-preview-store'),
  btnBuild: document.getElementById('btn-build'),
  btnSaveStore: document.getElementById('btn-save-store'),
  buildOutput: document.getElementById('build-output'),
  buildOutputTitle: document.getElementById('build-output-title'),
  buildOutputLog: document.getElementById('build-output-log'),
  tabProducts: document.getElementById('tab-products'),
  tabSettings: document.getElementById('tab-settings'),
  panelProducts: document.getElementById('panel-products'),
  panelSettings: document.getElementById('panel-settings'),
  productSearch: document.getElementById('product-search'),
  productStatusFilter: document.getElementById('product-status-filter'),
  btnNewProduct: document.getElementById('btn-new-product'),
  productsList: document.getElementById('products-list'),
  bizName: document.getElementById('biz-name'),
  bizPhone: document.getElementById('biz-phone'),
  bizPhoneHint: document.getElementById('biz-phone-hint'),
  bizCurrency: document.getElementById('biz-currency'),
  bizLocation: document.getElementById('biz-location'),
  bizHours: document.getElementById('biz-hours'),
  bizDescription: document.getElementById('biz-description'),
  bizPalettes: document.getElementById('biz-palettes'),
  bizAccentPicker: document.getElementById('biz-accent-picker'),
  bizAccentHex: document.getElementById('biz-accent-hex'),
  bizContrastNote: document.getElementById('biz-contrast-note'),
  bizLogoPreview: document.getElementById('biz-logo-preview'),
  bizLogoFile: document.getElementById('biz-logo-file'),
  btnClearLogo: document.getElementById('btn-clear-logo'),
  btnCleanupImages: document.getElementById('btn-cleanup-images'),
  newCategoryName: document.getElementById('new-category-name'),
  btnAddCategory: document.getElementById('btn-add-category'),
  categoriesList: document.getElementById('categories-list'),
  analyticsWeek: document.getElementById('analytics-week'),
  analyticsStore: document.getElementById('analytics-store'),
  analyticsExportCsv: document.getElementById('analytics-export-csv'),
  kpiRequests: document.getElementById('kpi-requests'),
  kpiUnits: document.getElementById('kpi-units'),
  kpiTopProduct: document.getElementById('kpi-top-product'),
  kpiTopStore: document.getElementById('kpi-top-store'),
  analyticsRanking: document.getElementById('analytics-ranking'),
  analyticsByStore: document.getElementById('analytics-by-store'),
  analyticsDaily: document.getElementById('analytics-daily'),
  analyticsRecent: document.getElementById('analytics-recent'),
  tabLogWhatsapp: document.getElementById('tab-log-whatsapp'),
  tabLogManual: document.getElementById('tab-log-manual'),
  panelLogWhatsapp: document.getElementById('panel-log-whatsapp'),
  panelLogManual: document.getElementById('panel-log-manual'),
  waPasteInput: document.getElementById('wa-paste-input'),
  btnParseWhatsapp: document.getElementById('btn-parse-whatsapp'),
  waParsePreview: document.getElementById('wa-parse-preview'),
  waParseWarning: document.getElementById('wa-parse-warning'),
  waParseStore: document.getElementById('wa-parse-store'),
  waParseItems: document.getElementById('wa-parse-items'),
  btnCommitWhatsapp: document.getElementById('btn-commit-whatsapp'),
  manualStoreSelect: document.getElementById('manual-store-select'),
  manualProductSelect: document.getElementById('manual-product-select'),
  manualQtyInput: document.getElementById('manual-qty-input'),
  btnCommitManual: document.getElementById('btn-commit-manual'),
  newStoreDialog: document.getElementById('new-store-dialog'),
  newStoreForm: document.getElementById('new-store-form'),
  newStoreClose: document.getElementById('new-store-close'),
  nsName: document.getElementById('ns-name'),
  nsSlug: document.getElementById('ns-slug'),
  nsPhone: document.getElementById('ns-phone'),
  nsPhoneHint: document.getElementById('ns-phone-hint'),
  nsCurrency: document.getElementById('ns-currency'),
  nsLocation: document.getElementById('ns-location'),
  nsHours: document.getElementById('ns-hours'),
  nsAccent: document.getElementById('ns-accent'),
  nsError: document.getElementById('ns-error'),
  nsCancel: document.getElementById('ns-cancel'),
  productDialog: document.getElementById('product-dialog'),
  productForm: document.getElementById('product-form'),
  prodDialogTitle: document.getElementById('prod-dialog-title'),
  prodClose: document.getElementById('prod-close'),
  pfName: document.getElementById('pf-name'),
  pfCategory: document.getElementById('pf-category'),
  pfSku: document.getElementById('pf-sku'),
  pfPrice: document.getElementById('pf-price'),
  pfCompare: document.getElementById('pf-compare'),
  pfStatus: document.getElementById('pf-status'),
  pfFeatured: document.getElementById('pf-featured'),
  pfDescription: document.getElementById('pf-description'),
  pfOptions: document.getElementById('pf-options'),
  pfImagePreview: document.getElementById('pf-image-preview'),
  pfImageFile: document.getElementById('pf-image-file'),
  pfImageUrlLabel: document.getElementById('pf-image-url-label'),
  pfError: document.getElementById('pf-error'),
  pfCancel: document.getElementById('pf-cancel')
};

function formatCentsForInput(cents) {
  if (cents === null || cents === undefined) return '';
  const whole = Math.floor(cents / 100);
  const rem = cents % 100;
  return rem === 0 ? String(whole) : `${whole}.${String(rem).padStart(2, '0')}`;
}

function showToast(message, isError = false) {
  els.toastBanner.textContent = message;
  els.toastBanner.classList.toggle('is-error', isError);
  els.toastBanner.hidden = false;
}

function hideToast() {
  els.toastBanner.hidden = true;
}

async function apiRequest(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Admin-Request', '1');
  }
  const resp = await fetch(url, { ...options, method, headers });
  const data = await resp.json().catch(() => ({ ok: false, error: 'Respuesta inválida del servidor.' }));
  if (!resp.ok || data.ok === false) {
    const err = new Error(data.error || `Error HTTP ${resp.status}`);
    err.data = data;
    err.status = resp.status;
    throw err;
  }
  return data;
}

function slugifyName(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function updateContrastIndicator(hex) {
  if (!HEX_COLOR_REGEX.test(hex)) {
    els.bizContrastNote.textContent = 'Formato #RRGGBB inválido';
    return;
  }
  const theme = resolveAccentTheme(hex);
  els.bizContrastNote.textContent = theme.uiSafeOnLight
    ? `Contraste ${theme.contrastGround}:1 (óptimo · borde ${theme.lineColor})`
    : `Contraste ${theme.contrastGround}:1 (claro · borde automático ${theme.lineColor})`;
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function prepareImageForUpload(file, kind) {
  if (!file) throw new Error('No se seleccionó archivo.');

  const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
  if (isSvg) {
    if (kind !== 'logo') {
      throw new Error('Las fotos de producto deben ser JPG, PNG o WebP (no SVG).');
    }
    if (file.size > 250 * 1024) {
      throw new Error('El SVG supera 250 KB.');
    }
    return { blob: file, filename: file.name };
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('No se pudo decodificar la imagen seleccionada.');
  }

  try {
    const origW = bitmap.width;
    const origH = bitmap.height;

    if (kind === 'logo' && file.type === 'image/png' && file.size <= MAX_IMAGE_BYTES && origW <= 800 && origH <= 800) {
      return { blob: file, filename: file.name };
    }

    const sizes = [800, 640, 512];
    const qualities = [0.85, 0.75, 0.65, 0.55];

    for (const maxDim of sizes) {
      const scale = Math.min(maxDim / origW, maxDim / origH, 1);
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ECE9E1';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);

      for (const q of qualities) {
        const blob = await canvasToBlob(canvas, 'image/jpeg', q);
        if (blob && blob.size <= MAX_IMAGE_BYTES) {
          const base = file.name.replace(/\.[^.]+$/, '') || 'imagen';
          return { blob, filename: `${base}.jpg` };
        }
      }
    }

    throw new Error('No se pudo reducir la imagen por debajo de 240 KB.');
  } finally {
    bitmap.close();
  }
}

async function uploadStoreImage(slug, file, kind) {
  const prepared = await prepareImageForUpload(file, kind);
  const resp = await fetch(`/api/stores/${encodeURIComponent(slug)}/images?kind=${encodeURIComponent(kind)}`, {
    method: 'POST',
    headers: {
      'X-Admin-Request': '1',
      'X-Filename': encodeURIComponent(prepared.filename),
      'Content-Type': 'application/octet-stream'
    },
    body: prepared.blob
  });
  const data = await resp.json().catch(() => ({ ok: false, error: 'Error subiendo imagen.' }));
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'No se pudo guardar la imagen.');
  }
  return data;
}

function setDirty(dirty) {
  state.isDirty = dirty;
  els.dirtyBadge.hidden = !dirty;
}

function confirmDiscardIfDirty() {
  if (!state.isDirty) return true;
  return window.confirm('Tienes cambios sin guardar en esta tienda. ¿Deseas salir sin guardar?');
}

function renderSidebar() {
  els.storeList.replaceChildren();
  const q = state.storeSearch.trim().toLowerCase();
  const filtered = state.stores.filter(
    (s) => s.name.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q)
  );

  els.btnNavAnalytics.classList.toggle('btn-ink', state.activeView === 'analytics');
  els.btnNavAnalytics.classList.toggle('btn-ghost', state.activeView !== 'analytics');

  for (const store of filtered) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'store-nav-btn';
    if (state.activeView === 'store' && state.activeSlug === store.slug) {
      btn.classList.add('is-active');
    }

    const top = document.createElement('span');
    top.className = 'store-nav-top';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = store.name;
    top.appendChild(nameSpan);

    if (store.error) {
      const errBadge = document.createElement('span');
      errBadge.className = 'status-tag status-warn';
      errBadge.textContent = 'Error';
      top.appendChild(errBadge);
    } else if (store.needsBuild) {
      const buildBadge = document.createElement('span');
      buildBadge.className = 'status-tag status-info';
      buildBadge.textContent = 'Sin compilar';
      top.appendChild(buildBadge);
    }

    const meta = document.createElement('span');
    meta.className = 'store-nav-meta';
    meta.textContent = store.error
      ? store.error
      : `/${store.slug} · ${store.counts.available} disp. / ${store.counts.total} total`;

    btn.appendChild(top);
    btn.appendChild(meta);
    btn.addEventListener('click', () => {
      if (state.activeView === 'store' && state.activeSlug === store.slug) return;
      if (!confirmDiscardIfDirty()) return;
      openStoreView(store.slug);
    });

    li.appendChild(btn);
    els.storeList.appendChild(li);
  }
}

function renderStoreHeader() {
  const b = state.activeCatalog.business;
  const products = state.activeCatalog.products || [];
  const avail = products.filter((p) => p.status === 'available').length;
  const out = products.filter((p) => p.status === 'out_of_stock').length;
  const hidden = products.filter((p) => p.status === 'hidden').length;

  els.activeStoreName.textContent = b.name;
  els.activeStoreMeta.textContent = `/c/${b.slug}/ · WhatsApp ${b.whatsapp_phone} · ${avail} disponibles · ${out} agotados · ${hidden} ocultos`;
  els.btnPreviewStore.href = `/c/${b.slug}/`;
  els.buildPendingBadge.hidden = !state.needsBuild;
  els.dirtyBadge.hidden = !state.isDirty;
}

function renderProductsTab() {
  els.productsList.replaceChildren();
  const catalog = state.activeCatalog;
  const catMap = new Map(catalog.categories.map((c) => [c.id, c.name]));
  const currency = catalog.business.currency_code;
  const q = state.productSearch.trim().toLowerCase();

  const items = catalog.products
    .map((product, index) => ({ product, index }))
    .filter(({ product }) => {
      if (state.productStatusFilter !== 'all' && product.status !== state.productStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        String(product.sku || '').toLowerCase().includes(q)
      );
    });

  if (items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-note';
    empty.textContent = 'No hay productos en esta vista.';
    els.productsList.appendChild(empty);
    return;
  }

  for (const { product, index } of items) {
    const row = document.createElement('article');
    row.className = 'product-row-card';

    const img = document.createElement('img');
    img.className = 'product-row-thumb';
    img.src = product.image_url || '/assets/img/placeholder.svg';
    img.alt = product.name;
    img.width = 72;
    img.height = 72;
    row.appendChild(img);

    const copy = document.createElement('div');
    const titleLine = document.createElement('div');
    titleLine.className = 'product-row-title-line';

    const title = document.createElement('h3');
    title.className = 'product-row-title';
    title.textContent = product.name;
    titleLine.appendChild(title);

    if (product.is_featured) {
      const feat = document.createElement('span');
      feat.className = 'status-tag status-info';
      feat.textContent = 'Destacado';
      titleLine.appendChild(feat);
    }
    if (product.compare_at_price_cents && product.compare_at_price_cents > product.price_cents && product.price_cents > 0) {
      const pct = Math.round((1 - product.price_cents / product.compare_at_price_cents) * 100);
      const sale = document.createElement('span');
      sale.className = 'status-tag status-warn';
      sale.textContent = `-${pct}%`;
      titleLine.appendChild(sale);
    }
    copy.appendChild(titleLine);

    const catName = product.category_id !== null && product.category_id !== undefined
      ? catMap.get(product.category_id) || 'Sin categoría'
      : 'Sin categoría';
    const meta = document.createElement('p');
    meta.className = 'product-row-meta';
    meta.textContent = product.sku ? `${catName} · SKU ${product.sku}` : catName;
    copy.appendChild(meta);

    const price = document.createElement('p');
    price.className = 'product-row-price';
    price.textContent = formatCents(product.price_cents, currency);
    copy.appendChild(price);
    row.appendChild(copy);

    const controls = document.createElement('div');
    controls.className = 'product-row-controls';

    const statusSelect = document.createElement('select');
    statusSelect.className = 'field-select';
    statusSelect.setAttribute('aria-label', `Estado de ${product.name}`);
    for (const [val, label] of [
      ['available', 'Disponible'],
      ['out_of_stock', 'Agotado'],
      ['hidden', 'Oculto']
    ]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      statusSelect.appendChild(opt);
    }
    statusSelect.value = product.status;
    statusSelect.addEventListener('change', () => {
      product.status = statusSelect.value;
      setDirty(true);
      renderStoreHeader();
    });
    controls.appendChild(statusSelect);

    const featBtn = document.createElement('button');
    featBtn.type = 'button';
    featBtn.className = 'btn btn-ghost btn-compact';
    featBtn.textContent = product.is_featured ? 'Quitar destaque' : 'Destacar';
    featBtn.addEventListener('click', () => {
      const next = !product.is_featured;
      if (next) {
        for (const p of catalog.products) p.is_featured = false;
      }
      product.is_featured = next;
      setDirty(true);
      renderProductsTab();
    });
    controls.appendChild(featBtn);

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-ghost btn-compact';
    editBtn.textContent = 'Editar';
    editBtn.addEventListener('click', () => openProductDialog(index));
    controls.appendChild(editBtn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-ghost btn-compact';
    delBtn.textContent = 'Eliminar';
    delBtn.addEventListener('click', () => {
      if (!window.confirm(`¿Eliminar "${product.name}" de este catálogo?`)) return;
      catalog.products.splice(index, 1);
      setDirty(true);
      renderStoreHeader();
      renderProductsTab();
    });
    controls.appendChild(delBtn);

    row.appendChild(controls);
    els.productsList.appendChild(row);
  }
}

function renderPaletteButtons() {
  els.bizPalettes.replaceChildren();
  const currentHex = (state.activeCatalog.business.accent_color || '').toUpperCase();

  for (const palette of PALETTES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'palette-btn';
    if (currentHex === palette.hex.toUpperCase()) {
      btn.classList.add('is-active');
    }

    const swatch = document.createElement('span');
    swatch.className = `palette-swatch swatch-${palette.id}`;
    swatch.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.textContent = `${palette.name} (${palette.hex})`;

    btn.appendChild(swatch);
    btn.appendChild(label);
    btn.addEventListener('click', () => {
      state.activeCatalog.business.accent_color = palette.hex;
      els.bizAccentHex.value = palette.hex;
      els.bizAccentPicker.value = palette.hex;
      updateContrastIndicator(palette.hex);
      setDirty(true);
      renderPaletteButtons();
    });
    els.bizPalettes.appendChild(btn);
  }
}

function renderCategoriesList() {
  els.categoriesList.replaceChildren();
  const catalog = state.activeCatalog;

  for (const cat of catalog.categories) {
    const li = document.createElement('li');
    li.className = 'category-row';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'field-input';
    input.maxLength = 60;
    input.value = cat.name;
    input.setAttribute('aria-label', `Nombre de categoría ${cat.name}`);
    input.addEventListener('input', () => {
      cat.name = input.value;
      setDirty(true);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-ghost btn-compact';
    delBtn.textContent = 'Quitar';
    delBtn.addEventListener('click', () => {
      const inUseCount = catalog.products.filter((p) => p.category_id === cat.id).length;
      if (inUseCount > 0) {
        showToast(
          `No puedes eliminar "${cat.name}" porque ${inUseCount} producto(s) (incluyendo ocultos o agotados) la usan.`,
          true
        );
        return;
      }
      catalog.categories = catalog.categories.filter((c) => c.id !== cat.id);
      setDirty(true);
      renderCategoriesList();
    });

    li.appendChild(input);
    li.appendChild(delBtn);
    els.categoriesList.appendChild(li);
  }
}

function updatePhoneHint(inputEl, hintEl) {
  if (!inputEl || !hintEl) return null;
  const raw = inputEl.value.trim();
  if (!raw) {
    hintEl.textContent = '';
    hintEl.classList.remove('is-error', 'is-valid');
    hintEl.hidden = true;
    return null;
  }

  const parsed = normalizeWhatsAppPhone(raw);
  hintEl.hidden = false;
  if (parsed.ok) {
    const suffix = parsed.note ? ` · ${parsed.note}` : '';
    hintEl.textContent = `✓ ${parsed.formatted} · ${parsed.countryLabel}${suffix} (WhatsApp: ${parsed.digits})`;
    hintEl.classList.remove('is-error');
    hintEl.classList.add('is-valid');
  } else {
    hintEl.textContent = parsed.error;
    hintEl.classList.remove('is-valid');
    hintEl.classList.add('is-error');
  }
  return parsed;
}

function renderSettingsTab() {
  const b = state.activeCatalog.business;
  const parsedPhone = normalizeWhatsAppPhone(b.whatsapp_phone || '');
  els.bizName.value = b.name || '';
  els.bizPhone.value = parsedPhone.ok ? parsedPhone.formatted : b.whatsapp_phone || '';
  updatePhoneHint(els.bizPhone, els.bizPhoneHint);
  els.bizCurrency.value = b.currency_code || 'DOP';
  els.bizLocation.value = b.location_text || '';
  els.bizHours.value = b.hours_text || '';
  els.bizDescription.value = b.description || '';
  els.bizAccentHex.value = b.accent_color || '#171614';
  els.bizAccentPicker.value = HEX_COLOR_REGEX.test(b.accent_color || '') ? b.accent_color : '#171614';
  els.bizLogoPreview.src = b.logo_url || '/assets/img/placeholder.svg';
  updateContrastIndicator(els.bizAccentHex.value);
  renderPaletteButtons();
  renderCategoriesList();
}

function setStoreTab(tabName) {
  state.activeTab = tabName;
  const isProducts = tabName === 'products';
  els.tabProducts.setAttribute('aria-selected', String(isProducts));
  els.tabSettings.setAttribute('aria-selected', String(!isProducts));
  els.panelProducts.hidden = !isProducts;
  els.panelSettings.hidden = isProducts;
}

async function openStoreView(slug) {
  hideToast();
  els.buildOutput.hidden = true;
  try {
    const data = await apiRequest(`/api/stores/${encodeURIComponent(slug)}`);
    state.activeView = 'store';
    state.activeSlug = slug;
    state.activeCatalog = data.catalog;
    state.activeRev = data.rev;
    state.needsBuild = data.needsBuild;
    setDirty(false);

    els.storeView.hidden = false;
    els.analyticsView.hidden = true;
    renderSidebar();
    renderStoreHeader();
    setStoreTab(state.activeTab);
    renderProductsTab();
    renderSettingsTab();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function saveActiveStore() {
  hideToast();
  if (!state.activeCatalog) return;
  const phoneParsed = normalizeWhatsAppPhone(els.bizPhone.value);
  if (!phoneParsed.ok) {
    updatePhoneHint(els.bizPhone, els.bizPhoneHint);
    showToast(phoneParsed.error, true);
    els.bizPhone.focus();
    return;
  }

  const b = state.activeCatalog.business;
  b.name = els.bizName.value.trim();
  b.whatsapp_phone = phoneParsed.digits;
  els.bizPhone.value = phoneParsed.formatted;
  updatePhoneHint(els.bizPhone, els.bizPhoneHint);
  b.currency_code = els.bizCurrency.value;
  b.location_text = els.bizLocation.value.trim();
  b.hours_text = els.bizHours.value.trim();
  b.description = els.bizDescription.value.trim();
  b.accent_color = els.bizAccentHex.value.trim();

  for (const cat of state.activeCatalog.categories) {
    cat.name = String(cat.name || '').trim();
  }

  try {
    const res = await apiRequest(`/api/stores/${encodeURIComponent(state.activeSlug)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev: state.activeRev, catalog: state.activeCatalog })
    });
    state.activeCatalog = res.catalog;
    state.activeRev = res.rev;
    state.needsBuild = res.needsBuild;
    setDirty(false);
    await refreshStoresList();
    renderStoreHeader();
    renderProductsTab();
    renderSettingsTab();
    showToast('Cambios guardados en data/. Pulsa "Compilar sitio" para actualizar la vista pública.');
  } catch (err) {
    showToast(err.message, true);
  }
}

async function runSiteBuild() {
  hideToast();
  if (state.isDirty) {
    const ok = window.confirm('Tienes cambios sin guardar. ¿Deseas guardar primero antes de compilar?');
    if (ok) {
      await saveActiveStore();
      if (state.isDirty) return;
    }
  }

  els.btnBuild.disabled = true;
  els.btnBuild.textContent = 'Compilando...';
  try {
    const res = await apiRequest('/api/build', { method: 'POST' });
    els.buildOutput.hidden = false;
    els.buildOutputTitle.textContent = 'Compilación completada correctamente';
    els.buildOutputLog.textContent = res.stdout || 'OK';
    await refreshStoresList();
    if (state.activeSlug) {
      const refreshed = await apiRequest(`/api/stores/${encodeURIComponent(state.activeSlug)}`);
      state.needsBuild = refreshed.needsBuild;
      state.activeRev = refreshed.rev;
      renderStoreHeader();
    }
    showToast('Sitio validado y compilado en public/.');
  } catch (err) {
    els.buildOutput.hidden = false;
    els.buildOutputTitle.textContent = 'Error durante la compilación';
    els.buildOutputLog.textContent = [err.message, err.data?.stderr, err.data?.stdout].filter(Boolean).join('\n');
    showToast(err.message, true);
  } finally {
    els.btnBuild.disabled = false;
    els.btnBuild.textContent = 'Compilar sitio';
  }
}

function openProductDialog(productIndex = -1) {
  state.editingProductIndex = productIndex;
  const catalog = state.activeCatalog;
  els.pfError.hidden = true;
  els.pfCategory.replaceChildren();

  const noneOpt = document.createElement('option');
  noneOpt.value = '';
  noneOpt.textContent = 'Sin categoría';
  els.pfCategory.appendChild(noneOpt);

  for (const cat of catalog.categories) {
    const opt = document.createElement('option');
    opt.value = String(cat.id);
    opt.textContent = cat.name;
    els.pfCategory.appendChild(opt);
  }

  if (productIndex >= 0) {
    const p = catalog.products[productIndex];
    els.prodDialogTitle.textContent = 'Editar producto';
    els.pfName.value = p.name;
    els.pfCategory.value = p.category_id !== null && p.category_id !== undefined ? String(p.category_id) : '';
    els.pfSku.value = p.sku || '';
    els.pfPrice.value = formatCentsForInput(p.price_cents);
    els.pfCompare.value = formatCentsForInput(p.compare_at_price_cents);
    els.pfStatus.value = p.status;
    els.pfFeatured.checked = Boolean(p.is_featured);
    els.pfDescription.value = p.description || '';
    els.pfOptions.value = formatOptionsTextarea(p.options);
    state.uploadedProductImageUrl = p.image_url;
    els.pfImagePreview.src = p.image_url;
    els.pfImageUrlLabel.textContent = p.image_url;
  } else {
    els.prodDialogTitle.textContent = 'Nuevo producto';
    els.pfName.value = '';
    els.pfCategory.value = catalog.categories[0] ? String(catalog.categories[0].id) : '';
    els.pfSku.value = '';
    els.pfPrice.value = '';
    els.pfCompare.value = '';
    els.pfStatus.value = 'available';
    els.pfFeatured.checked = false;
    els.pfDescription.value = '';
    els.pfOptions.value = '';
    state.uploadedProductImageUrl = '';
    els.pfImagePreview.src = '/assets/img/placeholder.svg';
    els.pfImageUrlLabel.textContent = 'Sube una fotografía antes de guardar';
  }

  els.pfImageFile.value = '';
  els.productDialog.showModal();
}

function nextNumericId(items) {
  let maxId = 0;
  for (const item of items) {
    const num = Number(item.id);
    if (Number.isInteger(num) && num > maxId) {
      maxId = num;
    }
  }
  return maxId + 1;
}

function handleProductSubmit(event) {
  event.preventDefault();
  els.pfError.hidden = true;

  const name = els.pfName.value.trim();
  if (name.length < 2 || name.length > 120) {
    els.pfError.textContent = 'El nombre debe tener entre 2 y 120 caracteres.';
    els.pfError.hidden = false;
    return;
  }

  const priceParsed = parsePesosToCents(els.pfPrice.value, { allowEmpty: false });
  if (!priceParsed.ok) {
    els.pfError.textContent = priceParsed.error;
    els.pfError.hidden = false;
    return;
  }

  const compareParsed = parsePesosToCents(els.pfCompare.value, { allowEmpty: true });
  if (!compareParsed.ok) {
    els.pfError.textContent = `Precio anterior: ${compareParsed.error}`;
    els.pfError.hidden = false;
    return;
  }

  let compareCents = compareParsed.value;
  if (priceParsed.value === 0) {
    compareCents = null;
  } else if (compareCents !== null && compareCents <= priceParsed.value) {
    els.pfError.textContent = 'El precio anterior debe ser mayor que el precio actual.';
    els.pfError.hidden = false;
    return;
  }

  if (!state.uploadedProductImageUrl) {
    els.pfError.textContent = 'Debes subir una fotografía para el producto.';
    els.pfError.hidden = false;
    return;
  }

  const optionsParsed = parseOptionsTextarea(els.pfOptions.value);
  if (!optionsParsed.ok) {
    els.pfError.textContent = optionsParsed.error;
    els.pfError.hidden = false;
    return;
  }

  const catRaw = els.pfCategory.value;
  const matchedCat = state.activeCatalog.categories.find((c) => String(c.id) === catRaw);
  const typedCategoryId = matchedCat ? matchedCat.id : null;

  const isFeatured = els.pfFeatured.checked;
  if (isFeatured) {
    for (const p of state.activeCatalog.products) p.is_featured = false;
  }

  const payload = {
    id:
      state.editingProductIndex >= 0
        ? state.activeCatalog.products[state.editingProductIndex].id
        : nextNumericId(state.activeCatalog.products),
    category_id: typedCategoryId,
    name,
    sku: els.pfSku.value.trim(),
    description: els.pfDescription.value.trim(),
    price_cents: priceParsed.value,
    compare_at_price_cents: compareCents,
    image_url: state.uploadedProductImageUrl,
    status: els.pfStatus.value,
    is_featured: isFeatured,
    ...(optionsParsed.value.length > 0 ? { options: optionsParsed.value } : {})
  };

  if (state.editingProductIndex >= 0) {
    state.activeCatalog.products[state.editingProductIndex] = payload;
  } else {
    state.activeCatalog.products.push(payload);
  }

  setDirty(true);
  els.productDialog.close();
  renderStoreHeader();
  renderProductsTab();
  showToast('Producto aplicado. Recuerda pulsar "Guardar cambios" y luego "Compilar sitio".');
}

function populateStoreDropdowns() {
  const validStores = state.stores.filter((s) => !s.error);
  const targets = [
    { el: els.analyticsStore, includeAll: true },
    { el: els.waParseStore, includeAll: false },
    { el: els.manualStoreSelect, includeAll: false }
  ];

  for (const { el, includeAll } of targets) {
    const prev = el.value;
    el.replaceChildren();
    if (includeAll) {
      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'Todas las tiendas';
      el.appendChild(allOpt);
    }
    for (const st of validStores) {
      const opt = document.createElement('option');
      opt.value = st.slug;
      opt.textContent = st.name;
      el.appendChild(opt);
    }
    if (prev && Array.from(el.options).some((o) => o.value === prev)) {
      el.value = prev;
    }
  }
}

async function loadManualStoreProducts() {
  const slug = els.manualStoreSelect.value;
  els.manualProductSelect.replaceChildren();
  if (!slug) return;

  try {
    const data = await apiRequest(`/api/stores/${encodeURIComponent(slug)}`);
    const products = data.catalog.products || [];
    for (const p of products) {
      const opt = document.createElement('option');
      opt.value = String(p.id);
      opt.textContent = p.sku ? `${p.name} (${p.sku})` : p.name;
      els.manualProductSelect.appendChild(opt);
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderAnalyticsReport() {
  const report = state.analyticsReport;
  if (!report) return;

  els.analyticsWeek.replaceChildren();
  for (const w of report.available_weeks) {
    const opt = document.createElement('option');
    opt.value = w.week;
    opt.textContent = `${w.week} (${w.startDate} al ${w.endDate})`;
    els.analyticsWeek.appendChild(opt);
  }
  els.analyticsWeek.value = report.week.week;
  els.analyticsExportCsv.href = `/api/analytics/export.csv?week=${encodeURIComponent(
    report.week.week
  )}&store=${encodeURIComponent(report.store_filter)}`;

  els.kpiRequests.textContent = String(report.summary.total_requests);
  els.kpiUnits.textContent = String(report.summary.total_units);
  els.kpiTopProduct.textContent = report.summary.top_product
    ? `${report.summary.top_product.product_name} (${report.summary.top_product.total_qty})`
    : 'Sin registros aún';
  els.kpiTopStore.textContent = report.summary.top_store
    ? `${report.summary.top_store.store_name} (${report.summary.top_store.total_qty})`
    : 'Sin registros aún';

  els.analyticsRanking.replaceChildren();
  if (report.ranking.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = 'Aún no hay solicitudes registradas para esta semana.';
    els.analyticsRanking.appendChild(p);
  } else {
    const maxQty = Math.max(1, report.ranking[0].total_qty);
    report.ranking.forEach((item, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'ranking-item';

      const top = document.createElement('div');
      top.className = 'ranking-row-top';
      const name = document.createElement('span');
      name.className = 'ranking-name';
      name.textContent = `#${idx + 1} · ${item.product_name}`;
      const qty = document.createElement('span');
      qty.className = 'ranking-qty';
      qty.textContent = `${item.total_qty} und. (${item.requests_count} ped.)`;
      top.appendChild(name);
      top.appendChild(qty);

      const meta = document.createElement('span');
      meta.className = 'ranking-meta';
      meta.textContent = item.sku ? `${item.store_name} · SKU ${item.sku}` : item.store_name;

      const meter = document.createElement('progress');
      meter.className = 'demand-meter';
      meter.max = maxQty;
      meter.value = item.total_qty;

      wrap.appendChild(top);
      wrap.appendChild(meta);
      wrap.appendChild(meter);
      els.analyticsRanking.appendChild(wrap);
    });
  }

  els.analyticsByStore.replaceChildren();
  if (report.by_store.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty-note';
    li.textContent = 'Sin datos por tienda.';
    els.analyticsByStore.appendChild(li);
  } else {
    for (const s of report.by_store) {
      const li = document.createElement('li');
      li.className = 'simple-metric-item';
      const n = document.createElement('span');
      n.textContent = s.store_name;
      const v = document.createElement('strong');
      v.className = 'field-mono';
      v.textContent = `${s.total_qty} und.`;
      li.appendChild(n);
      li.appendChild(v);
      els.analyticsByStore.appendChild(li);
    }
  }

  const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  els.analyticsDaily.replaceChildren();
  report.daily.forEach((d, idx) => {
    const li = document.createElement('li');
    li.className = 'simple-metric-item';
    const label = document.createElement('span');
    label.textContent = `${dayNames[idx] || ''} ${d.date.slice(5)}`;
    const val = document.createElement('strong');
    val.className = 'field-mono';
    val.textContent = `${d.qty} und.`;
    li.appendChild(label);
    li.appendChild(val);
    els.analyticsDaily.appendChild(li);
  });

  els.analyticsRecent.replaceChildren();
  if (report.recent_events.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty-note';
    li.textContent = 'Todavía no registraste pedidos esta semana.';
    els.analyticsRecent.appendChild(li);
  } else {
    for (const ev of report.recent_events) {
      const li = document.createElement('li');
      li.className = 'recent-event-item';
      const info = document.createElement('span');
      info.textContent = `${ev.local_date} · ${ev.store_name} · ${ev.qty}x ${ev.product_name}`;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn btn-ghost btn-compact';
      del.textContent = 'Borrar';
      del.addEventListener('click', async () => {
        try {
          await apiRequest(`/api/analytics/events/${encodeURIComponent(ev.id)}`, { method: 'DELETE' });
          await loadAnalyticsReport();
        } catch (err) {
          showToast(err.message, true);
        }
      });
      li.appendChild(info);
      li.appendChild(del);
      els.analyticsRecent.appendChild(li);
    }
  }
}

async function loadAnalyticsReport() {
  const weekParam = state.analyticsWeek ? `week=${encodeURIComponent(state.analyticsWeek)}&` : '';
  const storeParam = `store=${encodeURIComponent(state.analyticsStoreFilter || 'all')}`;
  const res = await apiRequest(`/api/analytics/weekly?${weekParam}${storeParam}`);
  state.analyticsReport = res;
  state.analyticsWeek = res.week.week;
  renderAnalyticsReport();
}

async function openAnalyticsView() {
  if (!confirmDiscardIfDirty()) return;
  hideToast();
  state.activeView = 'analytics';
  els.storeView.hidden = true;
  els.analyticsView.hidden = false;
  renderSidebar();
  populateStoreDropdowns();
  await loadManualStoreProducts();
  await loadAnalyticsReport();
}

async function refreshStoresList() {
  const res = await apiRequest('/api/stores');
  state.stores = res.stores || [];
  renderSidebar();
  populateStoreDropdowns();
}

function setupEvents() {
  window.addEventListener('beforeunload', (event) => {
    if (state.isDirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  els.storeSearch.addEventListener('input', () => {
    state.storeSearch = els.storeSearch.value;
    renderSidebar();
  });

  els.btnNavAnalytics.addEventListener('click', openAnalyticsView);
  els.btnSaveStore.addEventListener('click', saveActiveStore);
  els.btnBuild.addEventListener('click', runSiteBuild);

  els.tabProducts.addEventListener('click', () => setStoreTab('products'));
  els.tabSettings.addEventListener('click', () => setStoreTab('settings'));

  els.productSearch.addEventListener('input', () => {
    state.productSearch = els.productSearch.value;
    renderProductsTab();
  });

  els.productStatusFilter.addEventListener('change', () => {
    state.productStatusFilter = els.productStatusFilter.value;
    renderProductsTab();
  });

  els.btnNewProduct.addEventListener('click', () => openProductDialog(-1));
  els.prodClose.addEventListener('click', () => els.productDialog.close());
  els.pfCancel.addEventListener('click', () => els.productDialog.close());
  els.productForm.addEventListener('submit', handleProductSubmit);

  els.pfImageFile.addEventListener('change', async () => {
    const file = els.pfImageFile.files[0];
    if (!file) return;
    els.pfError.hidden = true;
    els.pfImageUrlLabel.textContent = 'Optimizando y subiendo imagen...';
    try {
      const up = await uploadStoreImage(state.activeSlug, file, 'product');
      state.uploadedProductImageUrl = up.url;
      els.pfImagePreview.src = up.url;
      els.pfImageUrlLabel.textContent = `${up.url} (${Math.round(up.bytes / 1024)} KB)`;
    } catch (err) {
      els.pfError.textContent = err.message;
      els.pfError.hidden = false;
      els.pfImageUrlLabel.textContent = state.uploadedProductImageUrl || '';
    }
  });

  for (const input of [els.bizName, els.bizPhone, els.bizCurrency, els.bizLocation, els.bizHours, els.bizDescription]) {
    input.addEventListener('input', () => setDirty(true));
  }

  els.bizPhone.addEventListener('input', () => {
    updatePhoneHint(els.bizPhone, els.bizPhoneHint);
  });
  els.bizPhone.addEventListener('blur', () => {
    const parsed = updatePhoneHint(els.bizPhone, els.bizPhoneHint);
    if (parsed?.ok) {
      els.bizPhone.value = parsed.formatted;
    }
  });

  els.bizAccentPicker.addEventListener('input', () => {
    els.bizAccentHex.value = els.bizAccentPicker.value.toUpperCase();
    state.activeCatalog.business.accent_color = els.bizAccentHex.value;
    updateContrastIndicator(els.bizAccentHex.value);
    setDirty(true);
    renderPaletteButtons();
  });

  els.bizAccentHex.addEventListener('input', () => {
    const val = els.bizAccentHex.value.trim();
    updateContrastIndicator(val);
    if (HEX_COLOR_REGEX.test(val)) {
      els.bizAccentPicker.value = val;
      state.activeCatalog.business.accent_color = val;
      renderPaletteButtons();
    }
    setDirty(true);
  });

  els.bizLogoFile.addEventListener('change', async () => {
    const file = els.bizLogoFile.files[0];
    if (!file) return;
    try {
      const up = await uploadStoreImage(state.activeSlug, file, 'logo');
      state.activeCatalog.business.logo_url = up.url;
      els.bizLogoPreview.src = up.url;
      setDirty(true);
      showToast('Logo subido. Pulsa "Guardar cambios" para aplicarlo.');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      els.bizLogoFile.value = '';
    }
  });

  els.btnClearLogo.addEventListener('click', () => {
    state.activeCatalog.business.logo_url = '';
    els.bizLogoPreview.src = '/assets/img/placeholder.svg';
    setDirty(true);
  });

  els.btnCleanupImages.addEventListener('click', async () => {
    if (!state.activeSlug) return;
    if (state.isDirty) {
      showToast('Guarda los cambios de la tienda primero para no borrar fotos recién asignadas.', true);
      return;
    }
    try {
      const res = await apiRequest(
        `/api/stores/${encodeURIComponent(state.activeSlug)}/cleanup-images`,
        { method: 'POST' }
      );
      showToast(
        res.removed.length > 0
          ? `Se eliminaron ${res.removed.length} foto(s) huérfana(s).`
          : 'No hay fotos huérfanas sin usar en esta tienda.'
      );
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.btnAddCategory.addEventListener('click', () => {
    const name = els.newCategoryName.value.trim();
    if (!name) return;
    const dup = state.activeCatalog.categories.some((c) => c.name.toLowerCase() === name.toLowerCase());
    if (dup) {
      showToast('Ya existe una categoría con ese nombre.', true);
      return;
    }
    state.activeCatalog.categories.push({
      id: nextNumericId(state.activeCatalog.categories),
      name
    });
    els.newCategoryName.value = '';
    setDirty(true);
    renderCategoriesList();
  });

  // Modal nueva tienda
  els.btnNewStore.addEventListener('click', () => {
    if (!confirmDiscardIfDirty()) return;
    state.slugManuallyEdited = false;
    els.newStoreForm.reset();
    els.nsError.hidden = true;
    updatePhoneHint(els.nsPhone, els.nsPhoneHint);
    els.newStoreDialog.showModal();
  });
  els.newStoreClose.addEventListener('click', () => els.newStoreDialog.close());
  els.nsCancel.addEventListener('click', () => els.newStoreDialog.close());

  els.nsPhone.addEventListener('input', () => {
    updatePhoneHint(els.nsPhone, els.nsPhoneHint);
  });
  els.nsPhone.addEventListener('blur', () => {
    const parsed = updatePhoneHint(els.nsPhone, els.nsPhoneHint);
    if (parsed?.ok) {
      els.nsPhone.value = parsed.formatted;
    }
  });

  els.nsName.addEventListener('input', () => {
    if (!state.slugManuallyEdited) {
      els.nsSlug.value = slugifyName(els.nsName.value);
    }
  });
  els.nsSlug.addEventListener('input', () => {
    state.slugManuallyEdited = true;
  });

  els.newStoreForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    els.nsError.hidden = true;
    const phoneParsed = normalizeWhatsAppPhone(els.nsPhone.value);
    if (!phoneParsed.ok) {
      updatePhoneHint(els.nsPhone, els.nsPhoneHint);
      els.nsError.textContent = phoneParsed.error;
      els.nsError.hidden = false;
      els.nsPhone.focus();
      return;
    }
    els.nsPhone.value = phoneParsed.formatted;
    try {
      const res = await apiRequest('/api/stores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: els.nsName.value.trim(),
          slug: els.nsSlug.value.trim().toLowerCase(),
          whatsapp_phone: phoneParsed.digits,
          currency_code: els.nsCurrency.value,
          location_text: els.nsLocation.value.trim(),
          hours_text: els.nsHours.value.trim(),
          accent_color: els.nsAccent.value
        })
      });
      els.newStoreDialog.close();
      await refreshStoresList();
      await openStoreView(res.slug);
      showToast(`Tienda "${res.slug}" creada y compilada.`);
    } catch (err) {
      els.nsError.textContent = err.message;
      els.nsError.hidden = false;
    }
  });

  // Analítica
  els.analyticsWeek.addEventListener('change', () => {
    state.analyticsWeek = els.analyticsWeek.value;
    loadAnalyticsReport();
  });
  els.analyticsStore.addEventListener('change', () => {
    state.analyticsStoreFilter = els.analyticsStore.value;
    loadAnalyticsReport();
  });

  els.tabLogWhatsapp.addEventListener('click', () => {
    els.tabLogWhatsapp.setAttribute('aria-selected', 'true');
    els.tabLogManual.setAttribute('aria-selected', 'false');
    els.panelLogWhatsapp.hidden = false;
    els.panelLogManual.hidden = true;
  });

  els.tabLogManual.addEventListener('click', () => {
    els.tabLogWhatsapp.setAttribute('aria-selected', 'false');
    els.tabLogManual.setAttribute('aria-selected', 'true');
    els.panelLogWhatsapp.hidden = true;
    els.panelLogManual.hidden = false;
  });

  els.manualStoreSelect.addEventListener('change', loadManualStoreProducts);

  els.btnCommitManual.addEventListener('click', async () => {
    const slug = els.manualStoreSelect.value;
    const prodId = els.manualProductSelect.value;
    const opt = els.manualProductSelect.selectedOptions[0];
    const qty = Number(els.manualQtyInput.value);
    if (!slug || !opt) return;
    try {
      await apiRequest('/api/analytics/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          store_slug: slug,
          product_id: prodId,
          product_name: opt.textContent,
          qty,
          source: 'manual'
        })
      });
      await loadAnalyticsReport();
      showToast('Solicitud registrada en la analítica semanal.');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.btnParseWhatsapp.addEventListener('click', async () => {
    hideToast();
    try {
      const parsed = await apiRequest('/api/analytics/parse-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: els.waPasteInput.value })
      });
      state.parsedWhatsApp = parsed;
      els.waParsePreview.hidden = false;

      const warnings = [];
      if (parsed.duplicate_hash_exists) warnings.push('Aviso: este mismo mensaje ya fue registrado antes.');
      if (parsed.truncated_notice) {
        warnings.push(`Aviso: WhatsApp recortó ${parsed.truncated_count} artículo(s) extra por límite de URL.`);
      }
      if (parsed.ambiguous) warnings.push('Varios negocios coinciden con el nombre; selecciona la tienda exacta.');

      if (warnings.length > 0) {
        els.waParseWarning.textContent = warnings.join(' ');
        els.waParseWarning.hidden = false;
      } else {
        els.waParseWarning.hidden = true;
      }

      if (parsed.store_slug && Array.from(els.waParseStore.options).some((o) => o.value === parsed.store_slug)) {
        els.waParseStore.value = parsed.store_slug;
      }

      els.waParseItems.replaceChildren();
      if (parsed.items.length === 0) {
        const li = document.createElement('li');
        li.className = 'empty-note';
        li.textContent = 'No se detectaron productos en ese texto.';
        els.waParseItems.appendChild(li);
        els.btnCommitWhatsapp.hidden = true;
      } else {
        els.btnCommitWhatsapp.hidden = false;
        parsed.items.forEach((item, idx) => {
          const li = document.createElement('li');
          li.className = 'parse-item-row';
          const name = document.createElement('span');
          name.textContent = item.matched
            ? `${item.product_name}${item.sku ? ` (SKU ${item.sku})` : ''}`
            : `${item.product_name} (sin coincidencia exacta)`;
          const qtyInput = document.createElement('input');
          qtyInput.type = 'number';
          qtyInput.min = '1';
          qtyInput.max = '99';
          qtyInput.className = 'field-input field-mono';
          qtyInput.value = String(item.qty);
          qtyInput.addEventListener('input', () => {
            state.parsedWhatsApp.items[idx].qty = Math.min(99, Math.max(1, Number(qtyInput.value) || 1));
          });
          li.appendChild(name);
          li.appendChild(qtyInput);
          els.waParseItems.appendChild(li);
        });
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.btnCommitWhatsapp.addEventListener('click', async () => {
    if (!state.parsedWhatsApp || state.parsedWhatsApp.items.length === 0) return;
    const storeSlug = els.waParseStore.value;
    if (!storeSlug) {
      showToast('Selecciona una tienda para guardar el pedido.', true);
      return;
    }

    const itemsPayload = state.parsedWhatsApp.items.map((item) => ({
      store_slug: storeSlug,
      product_id: item.product_id,
      product_name: item.product_name,
      sku: item.sku,
      qty: item.qty,
      source: 'whatsapp_paste',
      message_hash: state.parsedWhatsApp.message_hash
    }));

    try {
      await apiRequest('/api/analytics/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: itemsPayload })
      });
      els.waPasteInput.value = '';
      els.waParsePreview.hidden = true;
      state.parsedWhatsApp = null;
      await loadAnalyticsReport();
      showToast('Pedido de WhatsApp registrado en tu analítica semanal.');
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

async function init() {
  setupEvents();
  try {
    await refreshStoresList();
    const firstValid = state.stores.find((s) => !s.error);
    if (firstValid) {
      await openStoreView(firstValid.slug);
    } else {
      await openAnalyticsView();
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

init();
