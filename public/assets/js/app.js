import { fetchCatalog } from './api.js';
import {
  SLUG_REGEX,
  formatPrice,
  formatVariantText,
  getDefaultVariantSelection,
  normalizeText
} from './shared.js';

export { formatPrice };

const FALLBACK_IMAGE = '/assets/img/placeholder.svg';
const CATALOG_PATH_REGEX = /^\/c\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;
let modalEventsInitialized = false;

const state = {
  catalog: null,
  selectedCategoryId: 'all',
  searchQuery: '',
  categoryNames: new Map()
};

const els = {
  logo: document.getElementById('business-logo'),
  initials: document.getElementById('business-initials'),
  name: document.getElementById('business-name'),
  storeBar: document.getElementById('store-bar'),
  inventoryCount: document.getElementById('inventory-count'),
  description: document.getElementById('business-description'),
  meta: document.getElementById('business-meta'),
  businessWhatsapp: document.getElementById('business-whatsapp'),
  featuredDrop: document.getElementById('featured-drop'),
  featuredImage: document.getElementById('featured-image'),
  featuredBadge: document.getElementById('featured-badge'),
  featuredTitle: document.getElementById('featured-title'),
  featuredSpecs: document.getElementById('featured-specs'),
  featuredDescription: document.getElementById('featured-description'),
  featuredPrice: document.getElementById('featured-price'),
  featuredComparePrice: document.getElementById('featured-compare-price'),
  featuredSavings: document.getElementById('featured-savings'),
  featuredVariants: document.getElementById('featured-variants'),
  featuredCta: document.getElementById('featured-cta'),
  featuredInspect: document.getElementById('featured-inspect'),
  controlsSection: document.getElementById('controls-section'),
  searchInput: document.getElementById('search-input'),
  categoryFilters: document.getElementById('category-filters'),
  resultsCount: document.getElementById('results-count'),
  statusPanel: document.getElementById('status-panel'),
  statusTitle: document.getElementById('status-title'),
  statusMessage: document.getElementById('status-message'),
  statusAction: document.getElementById('status-action'),
  catalogSection: document.getElementById('catalog-section'),
  productGrid: document.getElementById('product-grid'),
  modal: document.getElementById('product-modal'),
  modalImage: document.getElementById('modal-image'),
  modalClose: document.getElementById('modal-close'),
  modalTitle: document.getElementById('modal-title'),
  modalSpecs: document.getElementById('modal-specs'),
  modalDescription: document.getElementById('modal-description'),
  modalPrice: document.getElementById('modal-price'),
  modalComparePrice: document.getElementById('modal-compare-price'),
  modalSavings: document.getElementById('modal-savings'),
  modalVariants: document.getElementById('modal-variants'),
  modalCta: document.getElementById('modal-cta'),
  footerName: document.getElementById('footer-name'),
  footerMeta: document.getElementById('footer-meta'),
  footerText: document.getElementById('footer-text'),
  footerWhatsapp: document.getElementById('footer-whatsapp')
};

function getInitials(name) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'TD';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function buildWhatsAppHref(phone, rawMessage) {
  if (!phone) return '';
  return `https://wa.me/${phone}?text=${encodeURIComponent(rawMessage.slice(0, 500))}`;
}

function buildProductWhatsAppMessage(product, formattedPrice, variant = null) {
  const parts = [`Hola, me interesa: ${product.name}`];
  const variantText = formatVariantText(variant, product.options);
  if (variantText) {
    parts.push(`Opciones: ${variantText}`);
  }
  if (product.sku) {
    parts.push(`SKU: ${product.sku}`);
  }
  parts.push(`Precio: ${formattedPrice}`);
  parts.push(`Catálogo: ${window.location.href}`);
  return parts.join(' | ');
}

function setDatasetVariant(containerEl, variant) {
  if (!containerEl) return;
  if (variant && Object.keys(variant).length > 0) {
    containerEl.dataset.selectedVariant = JSON.stringify(variant);
  } else {
    delete containerEl.dataset.selectedVariant;
  }
}

function renderVariantSelectors(container, product, initialVariant, onChange) {
  if (!container) return;
  container.replaceChildren();

  const options = Array.isArray(product?.options) ? product.options : [];
  if (options.length === 0) {
    container.hidden = true;
    return;
  }

  const currentSelection = { ...(initialVariant || {}) };

  for (const group of options) {
    const groupEl = document.createElement('div');
    groupEl.className = 'variant-group';

    const labelEl = document.createElement('p');
    labelEl.className = 'variant-label';
    labelEl.textContent = group.label;
    groupEl.appendChild(labelEl);

    const pillsEl = document.createElement('div');
    pillsEl.className = 'variant-pills';
    pillsEl.setAttribute('role', 'group');
    pillsEl.setAttribute('aria-label', `Seleccionar ${group.label}`);

    for (const value of group.values) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'variant-pill';
      btn.textContent = value;
      btn.setAttribute('aria-pressed', String(currentSelection[group.label] === value));
      btn.addEventListener('click', () => {
        currentSelection[group.label] = value;
        for (const sibling of pillsEl.querySelectorAll('.variant-pill')) {
          sibling.setAttribute('aria-pressed', String(sibling === btn));
        }
        onChange({ ...currentSelection });
      });
      pillsEl.appendChild(btn);
    }

    groupEl.appendChild(pillsEl);
    container.appendChild(groupEl);
  }

  container.hidden = false;
}

function getDiscountPercent(priceCents, compareAtCents) {
  if (!compareAtCents || compareAtCents <= priceCents || priceCents <= 0) {
    return 0;
  }
  return Math.round((1 - priceCents / compareAtCents) * 100);
}

function showStatus({ title, message, actionLabel, onAction }) {
  els.statusTitle.textContent = title;
  els.statusMessage.textContent = message;

  if (actionLabel && typeof onAction === 'function') {
    els.statusAction.textContent = actionLabel;
    els.statusAction.onclick = onAction;
    els.statusAction.hidden = false;
  } else {
    els.statusAction.onclick = null;
    els.statusAction.hidden = true;
  }

  els.statusPanel.hidden = false;
}

function hideStatus() {
  els.statusPanel.hidden = true;
  els.statusAction.onclick = null;
}

function resolveSlug() {
  const rawPath = window.location.pathname;
  const trimmedPath = rawPath.replace(/\/+$/, '') || '/';

  if (trimmedPath === '/' || trimmedPath === '/index.html') {
    const fallbackSlug = document.documentElement.dataset.businessSlug || '';
    return SLUG_REGEX.test(fallbackSlug) ? { slug: fallbackSlug, invalidRoute: false } : { slug: '', invalidRoute: true };
  }

  const lowerMatch = trimmedPath.toLowerCase().match(CATALOG_PATH_REGEX);
  if (!lowerMatch) {
    return { slug: '', invalidRoute: true };
  }

  if (trimmedPath !== trimmedPath.toLowerCase()) {
    window.history.replaceState(null, '', `/c/${lowerMatch[1]}${window.location.search}`);
  }

  return { slug: lowerMatch[1], invalidRoute: false };
}

function renderBusinessHeader(business, availableCount) {
  document.title = `${business.name} — Catálogo Digital`;

  els.name.textContent = business.name;
  els.initials.textContent = getInitials(business.name);
  els.inventoryCount.textContent =
    availableCount === 1 ? '01 pieza disponible' : `${String(availableCount).padStart(2, '0')} piezas disponibles`;
  els.inventoryCount.hidden = false;

  if (business.logo_url) {
    els.logo.alt = `Logo de ${business.name}`;
    els.logo.onerror = () => {
      els.logo.onerror = null;
      els.logo.hidden = true;
      els.initials.hidden = false;
    };
    els.logo.onload = () => {
      els.logo.hidden = false;
      els.initials.hidden = true;
    };
    els.logo.src = business.logo_url;
    if (els.logo.complete && els.logo.naturalWidth > 0) {
      els.logo.hidden = false;
      els.initials.hidden = true;
    }
  } else {
    els.logo.hidden = true;
    els.initials.hidden = false;
  }

  if (business.description) {
    els.description.textContent = business.description;
    els.description.hidden = false;
  } else {
    els.description.textContent = '';
    els.description.hidden = true;
  }

  const metaParts = [business.location_text, business.hours_text].filter(Boolean);
  const metaJoined = metaParts.join(' · ');
  if (metaJoined) {
    els.meta.textContent = metaJoined;
    els.meta.hidden = false;
  } else {
    els.meta.textContent = '';
    els.meta.hidden = true;
  }

  if (els.storeBar) {
    els.storeBar.hidden = !metaJoined && availableCount === 0;
  }

  if (business.whatsapp_phone) {
    const generalMsg = `Hola ${business.name}, vi su catálogo en línea: ${window.location.href}`;
    const generalHref = buildWhatsAppHref(business.whatsapp_phone, generalMsg);
    els.businessWhatsapp.href = generalHref;
    els.businessWhatsapp.hidden = false;
    els.footerWhatsapp.href = generalHref;
    els.footerWhatsapp.hidden = false;
  } else {
    els.businessWhatsapp.removeAttribute('href');
    els.businessWhatsapp.hidden = true;
    els.footerWhatsapp.removeAttribute('href');
    els.footerWhatsapp.hidden = true;
  }

  els.footerName.textContent = business.name;
  els.footerMeta.textContent = metaJoined;
  els.footerText.textContent = `© 2026 ${business.name} · Catálogo digital con pedidos directos por WhatsApp`;
}

function getVisibleProducts() {
  if (!state.catalog) return [];

  const visible = state.catalog.products
    .map((product, index) => ({ product, index }))
    .filter(({ product }) => product.status !== 'hidden');

  visible.sort((a, b) => {
    if (a.product.is_featured !== b.product.is_featured) {
      return a.product.is_featured ? -1 : 1;
    }
    const aAvail = a.product.status === 'available' ? 0 : 1;
    const bAvail = b.product.status === 'available' ? 0 : 1;
    if (aAvail !== bAvail) {
      return aAvail - bAvail;
    }
    return a.index - b.index;
  });

  return visible.map(({ product }) => product);
}

function openProductModal(product, business) {
  const isOut = product.status === 'out_of_stock';
  const formattedPrice = formatPrice(product.price_cents, business.currency_code);
  const discountPct = getDiscountPercent(product.price_cents, product.compare_at_price_cents);
  const categoryLabel = state.categoryNames.get(product.category_id) || 'Catálogo';

  els.modalImage.src = product.image_url;
  els.modalImage.alt = product.name;
  els.modalImage.onerror = () => {
    els.modalImage.onerror = null;
    els.modalImage.src = FALLBACK_IMAGE;
  };

  els.modalTitle.textContent = product.name;
  const specParts = [categoryLabel];
  if (product.sku) specParts.push(`SKU ${product.sku}`);
  specParts.push(isOut ? 'Agotado' : 'Disponible');
  els.modalSpecs.textContent = specParts.join(' · ');
  els.modalDescription.textContent = product.description || 'Consulta disponibilidad y entrega por WhatsApp.';

  els.modalPrice.textContent = formattedPrice;
  if (discountPct > 0) {
    const savingsCents = product.compare_at_price_cents - product.price_cents;
    els.modalComparePrice.textContent = formatPrice(product.compare_at_price_cents, business.currency_code);
    els.modalComparePrice.hidden = false;
    els.modalSavings.textContent = `Ahorras ${formatPrice(savingsCents, business.currency_code)} (-${discountPct}%)`;
    els.modalSavings.hidden = false;
  } else {
    els.modalComparePrice.hidden = true;
    els.modalSavings.hidden = true;
  }

  let selectedVariant = getDefaultVariantSelection(product);
  setDatasetVariant(els.modal, selectedVariant);

  const syncModalCta = () => {
    if (!isOut && business.whatsapp_phone) {
      els.modalCta.className = 'btn btn-whatsapp';
      els.modalCta.href = buildWhatsAppHref(
        business.whatsapp_phone,
        buildProductWhatsAppMessage(product, formattedPrice, selectedVariant)
      );
      els.modalCta.removeAttribute('aria-disabled');
      els.modalCta.textContent = 'Pedir por WhatsApp';
    } else {
      els.modalCta.className = 'btn btn-disabled';
      els.modalCta.removeAttribute('href');
      els.modalCta.setAttribute('aria-disabled', 'true');
      els.modalCta.textContent = isOut ? 'Agotado' : 'WhatsApp no disponible';
    }
  };

  renderVariantSelectors(els.modalVariants, product, selectedVariant, (nextVariant) => {
    selectedVariant = nextVariant;
    setDatasetVariant(els.modal, selectedVariant);
    syncModalCta();
    window.dispatchEvent(
      new CustomEvent('catalog:variant-changed', {
        detail: { surface: 'modal', productId: String(product.id) }
      })
    );
  });

  syncModalCta();

  if (els.modal) {
    els.modal.dataset.productId = String(product.id);
  }
  if (typeof els.modal.showModal === 'function') {
    els.modal.showModal();
  }
  window.dispatchEvent(
    new CustomEvent('catalog:modal-opened', { detail: { productId: String(product.id) } })
  );
}

function renderFeaturedDrop(visibleProducts) {
  const isFiltered = state.selectedCategoryId !== 'all' || normalizeText(state.searchQuery) !== '';
  const featured = visibleProducts.find((p) => p.is_featured && p.status !== 'out_of_stock') || visibleProducts[0];

  if (!featured || isFiltered) {
    els.featuredDrop.hidden = true;
    delete els.featuredDrop.dataset.productId;
    return;
  }

  els.featuredDrop.dataset.productId = String(featured.id);

  const business = state.catalog.business;
  const formattedPrice = formatPrice(featured.price_cents, business.currency_code);
  const discountPct = getDiscountPercent(featured.price_cents, featured.compare_at_price_cents);
  const categoryName = state.categoryNames.get(featured.category_id) || 'Selección';

  els.featuredImage.src = featured.image_url;
  els.featuredImage.alt = featured.name;
  els.featuredImage.onerror = () => {
    els.featuredImage.onerror = null;
    els.featuredImage.src = FALLBACK_IMAGE;
  };

  if (discountPct > 0) {
    els.featuredBadge.textContent = `Oferta · -${discountPct}%`;
    els.featuredBadge.hidden = false;
  } else if (featured.is_featured) {
    els.featuredBadge.textContent = 'Edición destacada';
    els.featuredBadge.hidden = false;
  } else {
    els.featuredBadge.hidden = true;
  }

  els.featuredTitle.textContent = featured.name;
  const availabilityLabel =
    featured.status === 'out_of_stock' ? 'Agotado temporalmente' : 'Disponible ahora';
  const specParts = [categoryName, featured.sku ? `SKU ${featured.sku}` : '', availabilityLabel].filter(Boolean);
  els.featuredSpecs.textContent = specParts.join(' · ');
  els.featuredDescription.textContent =
    featured.description || 'Producto seleccionado del catálogo, listo para pedido directo por WhatsApp.';

  els.featuredPrice.textContent = formattedPrice;
  if (discountPct > 0) {
    const savingsCents = featured.compare_at_price_cents - featured.price_cents;
    els.featuredComparePrice.textContent = formatPrice(featured.compare_at_price_cents, business.currency_code);
    els.featuredComparePrice.hidden = false;
    els.featuredSavings.textContent = `Ahorras ${formatPrice(savingsCents, business.currency_code)}`;
    els.featuredSavings.hidden = false;
  } else {
    els.featuredComparePrice.hidden = true;
    els.featuredSavings.hidden = true;
  }

  let selectedVariant = getDefaultVariantSelection(featured);
  setDatasetVariant(els.featuredDrop, selectedVariant);

  const syncFeaturedCta = () => {
    if (featured.status !== 'out_of_stock' && business.whatsapp_phone) {
      els.featuredCta.className = 'btn btn-whatsapp';
      els.featuredCta.href = buildWhatsAppHref(
        business.whatsapp_phone,
        buildProductWhatsAppMessage(featured, formattedPrice, selectedVariant)
      );
      els.featuredCta.removeAttribute('aria-disabled');
    } else {
      els.featuredCta.className = 'btn btn-disabled';
      els.featuredCta.removeAttribute('href');
      els.featuredCta.setAttribute('aria-disabled', 'true');
    }
  };

  renderVariantSelectors(els.featuredVariants, featured, selectedVariant, (nextVariant) => {
    selectedVariant = nextVariant;
    setDatasetVariant(els.featuredDrop, selectedVariant);
    syncFeaturedCta();
    window.dispatchEvent(
      new CustomEvent('catalog:variant-changed', {
        detail: { surface: 'featured', productId: String(featured.id) }
      })
    );
  });

  syncFeaturedCta();

  els.featuredInspect.onclick = () => openProductModal(featured, business);
  els.featuredDrop.hidden = false;
}

function renderCategoryFilters(visibleProducts) {
  els.categoryFilters.replaceChildren();

  const usedCategoryIds = new Set(
    visibleProducts
      .map((p) => p.category_id)
      .filter((id) => id !== null && id !== undefined)
  );

  const visibleCategories = state.catalog.categories.filter((cat) => usedCategoryIds.has(cat.id));

  const createTab = (id, label) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-tab';
    btn.textContent = label;
    btn.setAttribute('aria-pressed', String(state.selectedCategoryId === id));
    btn.addEventListener('click', () => {
      state.selectedCategoryId = id;
      renderCategoryFilters(visibleProducts);
      renderFeaturedDrop(visibleProducts);
      renderProducts(visibleProducts);
    });
    return btn;
  };

  els.categoryFilters.appendChild(createTab('all', 'Todos'));
  for (const cat of visibleCategories) {
    els.categoryFilters.appendChild(createTab(cat.id, cat.name));
  }
}

function createProductCard(product, business, index) {
  const isOutOfStock = product.status === 'out_of_stock';
  const discountPct = getDiscountPercent(product.price_cents, product.compare_at_price_cents);
  const hasSale = discountPct > 0;
  const formattedPrice = formatPrice(product.price_cents, business.currency_code);

  const article = document.createElement('article');
  article.className = isOutOfStock ? 'product-card is-out-of-stock' : 'product-card';
  article.dataset.productId = String(product.id);

  const media = document.createElement('div');
  media.className = 'product-media';

  const img = document.createElement('img');
  img.className = 'product-image';
  img.src = product.image_url;
  img.alt = product.name;
  img.width = 400;
  img.height = 400;
  img.loading = index < 3 ? 'eager' : 'lazy';
  img.decoding = 'async';
  img.onerror = () => {
    img.onerror = null;
    img.src = FALLBACK_IMAGE;
  };
  media.appendChild(img);

  if (hasSale || isOutOfStock) {
    const badges = document.createElement('div');
    badges.className = 'product-badges';
    if (isOutOfStock) {
      const outBadge = document.createElement('span');
      outBadge.className = 'badge badge-out';
      outBadge.textContent = 'Agotado';
      badges.appendChild(outBadge);
    } else if (hasSale) {
      const saleBadge = document.createElement('span');
      saleBadge.className = 'badge badge-sale';
      saleBadge.textContent = `Oferta · -${discountPct}%`;
      badges.appendChild(saleBadge);
    }
    media.appendChild(badges);
  }

  const body = document.createElement('div');
  body.className = 'product-body';

  const title = document.createElement('h3');
  title.className = 'product-title';
  title.textContent = product.name;
  body.appendChild(title);

  const metaParts = [];
  const categoryName = state.categoryNames.get(product.category_id);
  if (categoryName) metaParts.push(categoryName);
  if (product.sku) metaParts.push(`SKU ${product.sku}`);
  if (metaParts.length > 0) {
    const metaLine = document.createElement('p');
    metaLine.className = 'product-meta-line';
    metaLine.textContent = metaParts.join(' · ');
    body.appendChild(metaLine);
  }

  if (product.description) {
    const desc = document.createElement('p');
    desc.className = 'product-description';
    desc.textContent = product.description;
    body.appendChild(desc);
  }

  const hasOptions = Array.isArray(product.options) && product.options.length > 0;
  if (hasOptions) {
    const hint = document.createElement('p');
    hint.className = 'product-options-hint';
    hint.textContent = `Opciones: ${product.options.map((g) => g.label).join(' · ')}`;
    body.appendChild(hint);
  }

  const pricing = document.createElement('div');
  pricing.className = 'product-pricing';

  const priceEl = document.createElement('span');
  priceEl.className = 'product-price';
  priceEl.textContent = formattedPrice;
  pricing.appendChild(priceEl);

  if (hasSale) {
    const compareEl = document.createElement('span');
    compareEl.className = 'product-compare-price';
    compareEl.textContent = formatPrice(product.compare_at_price_cents, business.currency_code);
    pricing.appendChild(compareEl);
  }
  body.appendChild(pricing);

  const actions = document.createElement('div');
  actions.className = 'product-actions';

  const inspectBtn = document.createElement('button');
  inspectBtn.type = 'button';
  inspectBtn.className = 'btn btn-ghost btn-compact';
  inspectBtn.textContent = 'Ver ficha';
  inspectBtn.setAttribute('aria-label', `Ver ficha de ${product.name}`);
  inspectBtn.addEventListener('click', () => openProductModal(product, business));
  actions.appendChild(inspectBtn);

  const canOrder = !isOutOfStock && Boolean(business.whatsapp_phone);
  if (canOrder && hasOptions) {
    const chooseBtn = document.createElement('button');
    chooseBtn.type = 'button';
    chooseBtn.className = 'btn btn-whatsapp btn-compact';
    chooseBtn.textContent = 'Elegir opciones';
    chooseBtn.setAttribute('aria-label', `Elegir opciones para ${product.name}`);
    chooseBtn.addEventListener('click', () => openProductModal(product, business));
    actions.appendChild(chooseBtn);
  } else if (canOrder) {
    const link = document.createElement('a');
    link.className = 'btn btn-whatsapp btn-compact';
    link.href = buildWhatsAppHref(business.whatsapp_phone, buildProductWhatsAppMessage(product, formattedPrice));
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Pedir por WhatsApp';
    link.setAttribute('aria-label', `Pedir ${product.name} por WhatsApp (se abre en una pestaña nueva)`);
    actions.appendChild(link);
  } else {
    const disabledBtn = document.createElement('span');
    disabledBtn.className = 'btn btn-disabled btn-compact';
    disabledBtn.setAttribute('aria-disabled', 'true');
    disabledBtn.textContent = isOutOfStock ? 'Agotado' : 'Sin WhatsApp';
    actions.appendChild(disabledBtn);
  }

  body.appendChild(actions);
  article.appendChild(media);
  article.appendChild(body);
  return article;
}

function renderProducts(visibleProducts) {
  els.productGrid.replaceChildren();

  if (visibleProducts.length === 0) {
    els.catalogSection.hidden = true;
    els.resultsCount.textContent = '0 piezas';
    showStatus({
      title: 'Catálogo vacío',
      message: 'Este negocio todavía no tiene productos publicados.'
    });
    return;
  }

  const query = normalizeText(state.searchQuery);
  const filtered = visibleProducts.filter((product) => {
    const matchesCategory =
      state.selectedCategoryId === 'all' || product.category_id === state.selectedCategoryId;
    if (!matchesCategory) return false;

    if (!query) return true;
    const categoryName = state.categoryNames.get(product.category_id) || '';
    const haystack = normalizeText(`${product.name} ${product.sku} ${product.description} ${categoryName}`);
    return haystack.includes(query);
  });

  els.resultsCount.textContent = `${filtered.length} de ${visibleProducts.length} piezas`;

  if (filtered.length === 0) {
    els.catalogSection.hidden = true;
    showStatus({
      title: 'Sin resultados',
      message: 'No encontramos productos que coincidan con tu búsqueda o categoría.',
      actionLabel: 'Limpiar filtros',
      onAction: () => {
        state.selectedCategoryId = 'all';
        state.searchQuery = '';
        els.searchInput.value = '';
        renderCategoryFilters(visibleProducts);
        renderFeaturedDrop(visibleProducts);
        renderProducts(visibleProducts);
      }
    });
    return;
  }

  hideStatus();
  els.catalogSection.hidden = false;
  const fragment = document.createDocumentFragment();
  filtered.forEach((product, idx) => {
    fragment.appendChild(createProductCard(product, state.catalog.business, idx));
  });
  els.productGrid.appendChild(fragment);
  window.dispatchEvent(
    new CustomEvent('catalog:rendered', { detail: { slug: state.catalog.business.slug } })
  );
}

function setupModalEvents() {
  if (!els.modal || modalEventsInitialized) return;
  modalEventsInitialized = true;
  els.modalClose.addEventListener('click', () => els.modal.close());
  els.modal.addEventListener('click', (event) => {
    if (event.target === els.modal) {
      els.modal.close();
    }
  });
}

async function init() {
  setupModalEvents();

  const { slug, invalidRoute } = resolveSlug();

  if (invalidRoute || !slug) {
    els.controlsSection.hidden = true;
    els.featuredDrop.hidden = true;
    els.catalogSection.hidden = true;
    els.name.textContent = 'Catálogo no encontrado';
    showStatus({
      title: 'Catálogo no encontrado',
      message: 'Verifica el enlace de la tienda que intentas abrir.'
    });
    return;
  }

  els.controlsSection.hidden = true;
  els.featuredDrop.hidden = true;
  els.catalogSection.hidden = true;
  showStatus({
    title: 'Cargando catálogo...',
    message: 'Preparando la vitrina del negocio.'
  });

  const result = await fetchCatalog(slug);

  if (!result.ok) {
    els.productGrid.replaceChildren();
    if (result.errorType === 'not_found') {
      els.name.textContent = 'Catálogo no encontrado';
      showStatus({
        title: 'Catálogo no encontrado',
        message: 'No existe ningún negocio publicado con ese enlace.'
      });
      return;
    }

    showStatus({
      title: 'No pudimos cargar el catálogo',
      message:
        result.errorType === 'invalid_data'
          ? 'Los datos de este catálogo tienen un formato inválido.'
          : 'Revisa tu conexión e inténtalo nuevamente.',
      actionLabel: 'Reintentar',
      onAction: () => init()
    });
    return;
  }

  state.catalog = result.data;
  state.categoryNames = new Map(state.catalog.categories.map((c) => [c.id, c.name]));

  const visibleProducts = getVisibleProducts();
  const availableCount = visibleProducts.filter((p) => p.status === 'available').length;

  renderBusinessHeader(state.catalog.business, availableCount);
  els.controlsSection.hidden = false;

  els.searchInput.oninput = (event) => {
    state.searchQuery = event.target.value;
    renderFeaturedDrop(visibleProducts);
    renderProducts(visibleProducts);
  };

  renderCategoryFilters(visibleProducts);
  renderFeaturedDrop(visibleProducts);
  renderProducts(visibleProducts);
}

init();
