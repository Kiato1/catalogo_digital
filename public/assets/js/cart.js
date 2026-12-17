import { fetchCatalog } from './api.js';
import {
  SLUG_REGEX,
  buildCartItemKey,
  buildCartWhatsAppUrl,
  computeCartTotals,
  formatCartTotalSummary,
  formatPrice,
  formatVariantText,
  validateVariantSelection
} from './shared.js';

const FALLBACK_IMAGE = '/assets/img/placeholder.svg';
const CATALOG_PATH_REGEX = /^\/c\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;
const MAX_QTY = 99;
const MAX_WHATSAPP_URL_LENGTH = 2000;
const SVG_NS = 'http://www.w3.org/2000/svg';

const memoryStorageFallback = new Map();

const cartState = {
  slug: '',
  catalog: null,
  availableById: new Map(),
  items: [],
  lastTriggerEl: null,
  confirmClear: false,
  confirmTimerId: null,
  booted: false
};

const dom = {
  liveRegion: null,
  headerBtn: null,
  headerBadge: null,
  floatingBar: null,
  floatingCount: null,
  floatingTotal: null,
  floatingCta: null,
  dialog: null,
  dialogMeta: null,
  dialogClose: null,
  dialogBody: null,
  emptyState: null,
  emptyContinueBtn: null,
  itemsList: null,
  dialogFooter: null,
  totalValue: null,
  totalNote: null,
  clearBtn: null,
  whatsappLink: null,
  modalActionsContainer: null,
  modalAddBtn: null,
  modalViewCartBtn: null
};

function resolveSlug() {
  const rawPath = window.location.pathname;
  const trimmedPath = rawPath.replace(/\/+$/, '') || '/';

  if (trimmedPath === '/' || trimmedPath === '/index.html') {
    const fallbackSlug = document.documentElement.dataset.businessSlug || '';
    return SLUG_REGEX.test(fallbackSlug)
      ? { slug: fallbackSlug, invalidRoute: false }
      : { slug: '', invalidRoute: true };
  }

  const lowerMatch = trimmedPath.toLowerCase().match(CATALOG_PATH_REGEX);
  if (!lowerMatch) {
    return { slug: '', invalidRoute: true };
  }

  return { slug: lowerMatch[1], invalidRoute: false };
}

function createSvgIcon(width, height, drawFn) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  drawFn(svg);
  return svg;
}

function createCartIcon() {
  return createSvgIcon(20, 20, (svg) => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute(
      'd',
      'M2.5 3.5h2.2l1.7 8.4a1.2 1.2 0 0 0 1.18.96h7.2a1.2 1.2 0 0 0 1.16-.9l1.36-5.2H6.1'
    );
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.6');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);

    const w1 = document.createElementNS(SVG_NS, 'circle');
    w1.setAttribute('cx', '8');
    w1.setAttribute('cy', '16.5');
    w1.setAttribute('r', '1.25');
    w1.setAttribute('fill', 'currentColor');
    svg.appendChild(w1);

    const w2 = document.createElementNS(SVG_NS, 'circle');
    w2.setAttribute('cx', '14.5');
    w2.setAttribute('cy', '16.5');
    w2.setAttribute('r', '1.25');
    w2.setAttribute('fill', 'currentColor');
    svg.appendChild(w2);
  });
}

function createCloseIcon() {
  return createSvgIcon(18, 18, (svg) => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M4 4l10 10M14 4L4 14');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.75');
    path.setAttribute('stroke-linecap', 'round');
    svg.appendChild(path);
  });
}

function getStorageKey(slug) {
  return `catalogo_cart_v1:${slug}`;
}

function readStoredCart(slug) {
  const key = getStorageKey(slug);
  let raw = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    raw = memoryStorageFallback.get(key) || null;
  }

  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredCart(slug, items) {
  const key = getStorageKey(slug);
  const serialized = JSON.stringify(items);
  memoryStorageFallback.set(key, serialized);
  try {
    window.localStorage.setItem(key, serialized);
  } catch {
    // Degradar silenciosamente a memoria si localStorage está bloqueado
  }
}

function reconcileCartItems(rawEntries) {
  const deduped = new Map();
  for (const entry of rawEntries) {
    if (!entry || typeof entry !== 'object') continue;
    const idKey = String(entry.id || '');
    const product = cartState.availableById.get(idKey);
    if (!idKey || !product) continue;

    const validation = validateVariantSelection(product, entry.variant);
    if (!validation.ok) continue;

    const rawQty = Number(entry.qty);
    if (!Number.isFinite(rawQty) || rawQty < 1) continue;
    const clampedQty = Math.min(MAX_QTY, Math.floor(rawQty));

    const itemKey = buildCartItemKey(idKey, validation.variant, product.options);
    const existing = deduped.get(itemKey);
    if (existing) {
      existing.qty = Math.min(MAX_QTY, existing.qty + clampedQty);
    } else {
      deduped.set(itemKey, {
        id: idKey,
        qty: clampedQty,
        ...(validation.variant ? { variant: validation.variant } : {})
      });
    }
  }

  return Array.from(deduped.values());
}

function buildProductIndex(catalog) {
  cartState.availableById.clear();
  for (const prod of catalog.products || []) {
    if (!prod || prod.status !== 'available') continue;
    cartState.availableById.set(String(prod.id), prod);
  }
}

function getProductByDatasetId(el) {
  const idKey = el?.dataset?.productId;
  if (!idKey) return null;
  return cartState.availableById.get(idKey) || null;
}

function readSelectedVariant(containerEl, product) {
  if (!product?.options?.length) return null;
  const raw = containerEl?.dataset?.selectedVariant;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const validation = validateVariantSelection(product, parsed);
    return validation.ok ? validation.variant : null;
  } catch {
    return null;
  }
}

function getEntryItemKey(entry) {
  const product = cartState.availableById.get(String(entry.id));
  return buildCartItemKey(entry.id, entry.variant || null, product?.options);
}

function getCartQtyForProduct(productId) {
  const idKey = String(productId);
  let total = 0;
  for (const item of cartState.items) {
    if (item.id === idKey) total += item.qty;
  }
  return total;
}

function getCartQtyForKey(itemKey) {
  const found = cartState.items.find((item) => getEntryItemKey(item) === itemKey);
  return found ? found.qty : 0;
}

function getCartTotals() {
  return computeCartTotals(cartState.items, cartState.availableById);
}

function announce(message) {
  if (!dom.liveRegion) return;
  dom.liveRegion.textContent = '';
  window.requestAnimationFrame(() => {
    dom.liveRegion.textContent = message;
  });
}

function resetConfirmClear() {
  cartState.confirmClear = false;
  if (cartState.confirmTimerId) {
    window.clearTimeout(cartState.confirmTimerId);
    cartState.confirmTimerId = null;
  }
  if (dom.clearBtn) {
    dom.clearBtn.textContent = 'Vaciar';
    dom.clearBtn.classList.remove('is-confirming');
  }
}

function addItemToCart(product, rawVariant = null) {
  const idKey = String(product.id);
  const validation = validateVariantSelection(product, rawVariant);
  if (!validation.ok) {
    announce(`Selecciona ${validation.missingLabel} para ${product.name}.`);
    return;
  }

  const itemKey = buildCartItemKey(idKey, validation.variant, product.options);
  const variantText = formatVariantText(validation.variant, product.options);
  const existing = cartState.items.find((entry) => getEntryItemKey(entry) === itemKey);
  if (existing) {
    if (existing.qty >= MAX_QTY) {
      announce(`Alcanzaste el máximo de ${MAX_QTY} unidades para ${product.name}.`);
      return;
    }
    existing.qty += 1;
  } else {
    cartState.items.push({
      id: idKey,
      qty: 1,
      ...(validation.variant ? { variant: validation.variant } : {})
    });
  }

  resetConfirmClear();
  writeStoredCart(cartState.slug, cartState.items);
  updateAllCartUI();

  const { totalItems } = getCartTotals();
  const label = variantText ? `${product.name} (${variantText})` : product.name;
  announce(
    `${label} agregado al carrito. ${totalItems} ${totalItems === 1 ? 'artículo' : 'artículos'} en total.`
  );
}

function setItemQty(itemKey, delta, focusKey) {
  const keyStr = String(itemKey);
  const idx = cartState.items.findIndex((entry) => getEntryItemKey(entry) === keyStr);
  if (idx === -1) return;

  const product = cartState.availableById.get(cartState.items[idx].id);
  const nextQty = cartState.items[idx].qty + delta;

  let nextFocusTarget = focusKey;
  if (nextQty < 1) {
    const neighbor = cartState.items[idx + 1] || cartState.items[idx - 1];
    nextFocusTarget = neighbor ? `remove:${getEntryItemKey(neighbor)}` : 'close';
    cartState.items.splice(idx, 1);
  } else {
    cartState.items[idx].qty = Math.min(MAX_QTY, nextQty);
  }

  resetConfirmClear();
  writeStoredCart(cartState.slug, cartState.items);
  updateAllCartUI(nextFocusTarget);

  if (product) {
    if (nextQty < 1) {
      announce(`${product.name} quitado del carrito.`);
    } else {
      announce(`Cantidad de ${product.name}: ${cartState.items[idx].qty}.`);
    }
  }
}

function removeItem(itemKey) {
  const keyStr = String(itemKey);
  const idx = cartState.items.findIndex((entry) => getEntryItemKey(entry) === keyStr);
  if (idx === -1) return;

  const product = cartState.availableById.get(cartState.items[idx].id);
  const neighbor = cartState.items[idx + 1] || cartState.items[idx - 1];
  const nextFocusTarget = neighbor ? `remove:${getEntryItemKey(neighbor)}` : 'close';

  cartState.items.splice(idx, 1);
  resetConfirmClear();
  writeStoredCart(cartState.slug, cartState.items);
  updateAllCartUI(nextFocusTarget);

  if (product) {
    announce(`${product.name} quitado del carrito.`);
  }
}

function handleClearClick() {
  if (!cartState.confirmClear) {
    cartState.confirmClear = true;
    dom.clearBtn.textContent = '¿Confirmar vaciar?';
    dom.clearBtn.classList.add('is-confirming');
    cartState.confirmTimerId = window.setTimeout(() => {
      resetConfirmClear();
    }, 4000);
    return;
  }

  cartState.items = [];
  resetConfirmClear();
  writeStoredCart(cartState.slug, cartState.items);
  updateAllCartUI('close');
  announce('Carrito vaciado.');
}

function updateButtonState(btn, product, { itemKey = null, cardPicker = false } = {}) {
  const qty = cardPicker
    ? getCartQtyForProduct(product.id)
    : getCartQtyForKey(itemKey || String(product.id));
  const nextLabel = cardPicker
    ? qty > 0
      ? `En carrito (${qty}) · Elegir`
      : 'Elegir talla / color'
    : qty > 0
      ? `En carrito (${qty}) · +1`
      : 'Agregar al carrito';
  const nextAria = cardPicker
    ? `Elegir opciones para agregar ${product.name} al carrito`
    : `Agregar ${product.name} al carrito`;
  if (btn.textContent !== nextLabel) {
    btn.textContent = nextLabel;
  }
  btn.classList.toggle('is-in-cart', qty > 0);
  if (btn.getAttribute('aria-label') !== nextAria) {
    btn.setAttribute('aria-label', nextAria);
  }
}

function createCartActionButton(product, { card = null, variantContainer = null } = {}) {
  const cardPicker = Boolean(card && product.options?.length > 0);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-ghost btn-compact cart-add-btn';
  btn.dataset.cartProductId = String(product.id);
  btn.dataset.cardPicker = cardPicker ? '1' : '0';

  const getKey = () => {
    if (cardPicker || !variantContainer) return String(product.id);
    const variant = readSelectedVariant(variantContainer, product);
    return buildCartItemKey(product.id, variant, product.options);
  };

  updateButtonState(btn, product, { itemKey: getKey(), cardPicker });
  btn.addEventListener('click', () => {
    if (cardPicker) {
      const inspectBtn = card.querySelector('.product-actions button');
      if (inspectBtn) inspectBtn.click();
      return;
    }
    const variant = variantContainer ? readSelectedVariant(variantContainer, product) : null;
    addItemToCart(product, variant);
  });
  return btn;
}

function syncProductCards() {
  const grid = document.getElementById('product-grid');
  if (!grid) return;

  const cards = grid.querySelectorAll('.product-card');
  for (const card of cards) {
    const actions = card.querySelector('.product-actions');
    if (!actions) continue;

    const existingBtn = actions.querySelector('.cart-add-btn');
    const product = card.classList.contains('is-out-of-stock') ? null : getProductByDatasetId(card);
    if (!product) {
      if (existingBtn) existingBtn.remove();
      continue;
    }

    const cardPicker = Boolean(product.options?.length > 0);
    if (existingBtn) {
      if (
        existingBtn.dataset.cartProductId !== String(product.id) ||
        existingBtn.dataset.cardPicker !== (cardPicker ? '1' : '0')
      ) {
        existingBtn.replaceWith(createCartActionButton(product, { card }));
      } else {
        updateButtonState(existingBtn, product, { cardPicker });
      }
      continue;
    }

    actions.appendChild(createCartActionButton(product, { card }));
  }
}

function syncFeaturedDrop() {
  const featuredSection = document.getElementById('featured-drop');
  const featuredActions = featuredSection ? featuredSection.querySelector('.featured-actions') : null;
  if (!featuredSection || !featuredActions) return;

  const existingBtn = featuredActions.querySelector('.cart-add-btn');
  if (featuredSection.hidden) return;

  const featured = getProductByDatasetId(featuredSection);
  if (!featured) {
    if (existingBtn) existingBtn.remove();
    return;
  }

  const selectedVariant = readSelectedVariant(featuredSection, featured);
  const itemKey = buildCartItemKey(featured.id, selectedVariant, featured.options);

  if (existingBtn) {
    if (existingBtn.dataset.cartProductId !== String(featured.id)) {
      existingBtn.replaceWith(createCartActionButton(featured, { variantContainer: featuredSection }));
    } else {
      updateButtonState(existingBtn, featured, { itemKey });
    }
    return;
  }

  featuredActions.appendChild(createCartActionButton(featured, { variantContainer: featuredSection }));
}

function syncProductModal() {
  const modal = document.getElementById('product-modal');
  const modalBody = modal ? modal.querySelector('.modal-body') : null;
  if (!modal || !modalBody) return;

  if (!dom.modalActionsContainer) {
    const container = document.createElement('div');
    container.className = 'modal-cart-actions';
    container.hidden = true;

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-ghost btn-compact cart-add-btn';

    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'btn btn-ink btn-compact cart-view-inline-btn';
    viewBtn.hidden = true;
    viewBtn.addEventListener('click', () => {
      openCartDialog(viewBtn);
    });

    container.appendChild(addBtn);
    container.appendChild(viewBtn);
    modalBody.appendChild(container);

    dom.modalActionsContainer = container;
    dom.modalAddBtn = addBtn;
    dom.modalViewCartBtn = viewBtn;
  }

  if (!modal.open) {
    return;
  }

  const product = getProductByDatasetId(modal);
  if (!product) {
    dom.modalActionsContainer.hidden = true;
    dom.modalAddBtn.onclick = null;
    return;
  }

  const selectedVariant = readSelectedVariant(modal, product);
  const itemKey = buildCartItemKey(product.id, selectedVariant, product.options);

  dom.modalActionsContainer.hidden = false;
  dom.modalAddBtn.dataset.cartProductId = String(product.id);
  updateButtonState(dom.modalAddBtn, product, { itemKey });
  dom.modalAddBtn.onclick = () => addItemToCart(product, readSelectedVariant(modal, product));

  const { totalItems } = getCartTotals();
  if (totalItems > 0) {
    dom.modalViewCartBtn.textContent = `Ver carrito (${totalItems})`;
    dom.modalViewCartBtn.hidden = false;
  } else {
    dom.modalViewCartBtn.hidden = true;
  }
}

function renderCartDialogContent(totals, focusKey) {
  dom.itemsList.replaceChildren();

  const business = cartState.catalog.business;
  const countLabel =
    totals.totalItems === 1 ? '01 artículo' : `${String(totals.totalItems).padStart(2, '0')} artículos`;
  dom.dialogMeta.textContent =
    totals.totalItems > 0 ? `${business.name} · ${countLabel}` : business.name;

  if (totals.resolved.length === 0) {
    dom.emptyState.hidden = false;
    dom.itemsList.hidden = true;
    dom.dialogFooter.hidden = true;
    dom.whatsappLink.removeAttribute('href');
  } else {
    dom.emptyState.hidden = true;
    dom.itemsList.hidden = false;
    dom.dialogFooter.hidden = false;

    const currency = business.currency_code;
    const fragment = document.createDocumentFragment();

    for (const { key: itemKey, product, qty, variant } of totals.resolved) {
      const variantText = formatVariantText(variant, product.options);
      const li = document.createElement('li');
      li.className = 'cart-item';

      const img = document.createElement('img');
      img.className = 'cart-item-thumb';
      img.src = product.image_url;
      img.alt = product.name;
      img.width = 64;
      img.height = 64;
      img.onerror = () => {
        img.onerror = null;
        img.src = FALLBACK_IMAGE;
      };
      li.appendChild(img);

      const info = document.createElement('div');
      info.className = 'cart-item-info';

      const title = document.createElement('p');
      title.className = 'cart-item-name';
      title.textContent = product.name;
      info.appendChild(title);

      if (variantText) {
        const variantEl = document.createElement('p');
        variantEl.className = 'cart-item-variant';
        variantEl.textContent = variantText;
        info.appendChild(variantEl);
      }

      const unitText = formatPrice(product.price_cents, currency);
      const unitLabel = product.price_cents === 0 ? unitText : `${unitText} c/u`;
      const meta = document.createElement('p');
      meta.className = 'cart-item-meta';
      meta.textContent = product.sku ? `SKU ${product.sku} · ${unitLabel}` : unitLabel;
      info.appendChild(meta);

      const controls = document.createElement('div');
      controls.className = 'cart-item-controls';

      const qtyGroup = document.createElement('div');
      qtyGroup.className = 'cart-qty-group';

      const minusBtn = document.createElement('button');
      minusBtn.type = 'button';
      minusBtn.className = 'cart-qty-btn';
      minusBtn.textContent = '-';
      minusBtn.dataset.focusKey = `dec:${itemKey}`;
      minusBtn.setAttribute('aria-label', `Disminuir cantidad de ${product.name}`);
      minusBtn.addEventListener('click', () => setItemQty(itemKey, -1, `dec:${itemKey}`));

      const qtyVal = document.createElement('span');
      qtyVal.className = 'cart-qty-value';
      qtyVal.textContent = String(qty);
      qtyVal.setAttribute('aria-label', `Cantidad de ${product.name}: ${qty}`);

      const plusBtn = document.createElement('button');
      plusBtn.type = 'button';
      plusBtn.className = 'cart-qty-btn';
      plusBtn.textContent = '+';
      plusBtn.disabled = qty >= MAX_QTY;
      plusBtn.dataset.focusKey = `inc:${itemKey}`;
      plusBtn.setAttribute('aria-label', `Aumentar cantidad de ${product.name}`);
      plusBtn.addEventListener('click', () => setItemQty(itemKey, 1, `inc:${itemKey}`));

      qtyGroup.appendChild(minusBtn);
      qtyGroup.appendChild(qtyVal);
      qtyGroup.appendChild(plusBtn);
      controls.appendChild(qtyGroup);

      const subtotalGroup = document.createElement('div');
      subtotalGroup.className = 'cart-item-subtotal-group';

      const subtotalEl = document.createElement('span');
      subtotalEl.className = 'cart-item-subtotal';
      subtotalEl.textContent =
        product.price_cents === 0
          ? 'Consultar'
          : formatPrice(product.price_cents * qty, currency);
      subtotalGroup.appendChild(subtotalEl);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'cart-remove-btn';
      removeBtn.textContent = 'Quitar';
      removeBtn.dataset.focusKey = `remove:${itemKey}`;
      removeBtn.setAttribute('aria-label', `Quitar ${product.name} del carrito`);
      removeBtn.addEventListener('click', () => removeItem(itemKey));
      subtotalGroup.appendChild(removeBtn);

      controls.appendChild(subtotalGroup);
      info.appendChild(controls);
      li.appendChild(info);
      fragment.appendChild(li);
    }

    dom.itemsList.appendChild(fragment);

    const { main, note } = formatCartTotalSummary(totals, currency);
    dom.totalValue.textContent = main;
    if (note) {
      dom.totalNote.textContent = note;
      dom.totalNote.hidden = false;
    } else {
      dom.totalNote.textContent = '';
      dom.totalNote.hidden = true;
    }

    const waHref = buildCartWhatsAppUrl({
      business,
      totals,
      pageUrl: window.location.href,
      maxUrlLength: MAX_WHATSAPP_URL_LENGTH
    });
    if (waHref) {
      dom.whatsappLink.href = waHref;
      dom.whatsappLink.hidden = false;
    } else {
      dom.whatsappLink.removeAttribute('href');
      dom.whatsappLink.hidden = true;
    }
  }

  if (focusKey && dom.dialog.open) {
    if (focusKey === 'close') {
      dom.dialogClose.focus();
    } else {
      const target = dom.itemsList.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);
      if (target && !target.disabled) {
        target.focus();
      } else if (focusKey.startsWith('inc:')) {
        const decFallback = dom.itemsList.querySelector(
          `[data-focus-key="${CSS.escape(`dec:${focusKey.slice(4)}`)}"]`
        );
        (decFallback || dom.dialogClose).focus();
      } else {
        dom.dialogClose.focus();
      }
    }
  }
}

function updateHeaderAndBar(totals) {
  const { totalItems } = totals;
  document.body.classList.toggle('has-cart-items', totalItems > 0);

  if (dom.headerBtn && dom.headerBadge) {
    if (totalItems > 0) {
      dom.headerBadge.textContent = totalItems > 99 ? '99+' : String(totalItems);
      dom.headerBadge.hidden = false;
      dom.headerBtn.setAttribute(
        'aria-label',
        `Abrir carrito (${totalItems} ${totalItems === 1 ? 'artículo' : 'artículos'})`
      );
    } else {
      dom.headerBadge.textContent = '0';
      dom.headerBadge.hidden = true;
      dom.headerBtn.setAttribute('aria-label', 'Abrir carrito de compras');
    }
  }

  if (dom.floatingBar) {
    if (totalItems > 0) {
      const { main, note } = formatCartTotalSummary(
        totals,
        cartState.catalog.business.currency_code
      );
      dom.floatingCount.textContent =
        totalItems === 1 ? '1 artículo en tu pedido' : `${totalItems} artículos en tu pedido`;
      dom.floatingTotal.textContent = note ? `${main} · ${note}` : main;
      dom.floatingBar.hidden = false;
    } else {
      dom.floatingBar.hidden = true;
    }
  }
}

function updateAllCartUI(focusKey = null) {
  if (!cartState.catalog) return;
  const totals = getCartTotals();
  updateHeaderAndBar(totals);
  syncProductCards();
  syncFeaturedDrop();
  syncProductModal();
  renderCartDialogContent(totals, focusKey);
}

function openCartDialog(triggerEl) {
  if (!dom.dialog) return;
  cartState.lastTriggerEl = triggerEl || document.activeElement;

  const productModal = document.getElementById('product-modal');
  if (productModal && productModal.open) {
    productModal.close();
  }

  resetConfirmClear();
  updateAllCartUI();

  if (typeof dom.dialog.showModal === 'function' && !dom.dialog.open) {
    dom.dialog.showModal();
  }
}

function mountCartUI() {
  const live = document.createElement('div');
  live.id = 'cart-live';
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');
  document.body.appendChild(live);
  dom.liveRegion = live;

  const headerActions = document.querySelector('.header-actions');
  const headerWa = document.getElementById('business-whatsapp');
  if (headerActions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'cart-header-trigger';
    btn.className = 'cart-header-btn';
    btn.setAttribute('aria-label', 'Abrir carrito de compras');
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-controls', 'cart-dialog');
    btn.appendChild(createCartIcon());

    const badge = document.createElement('span');
    badge.className = 'cart-header-badge';
    badge.textContent = '0';
    badge.hidden = true;
    badge.setAttribute('aria-hidden', 'true');
    btn.appendChild(badge);

    btn.addEventListener('click', () => openCartDialog(btn));

    if (headerWa && headerWa.parentNode === headerActions) {
      headerActions.insertBefore(btn, headerWa);
    } else {
      headerActions.appendChild(btn);
    }

    dom.headerBtn = btn;
    dom.headerBadge = badge;
  }

  const bar = document.createElement('aside');
  bar.id = 'cart-floating-bar';
  bar.className = 'cart-floating-bar';
  bar.setAttribute('aria-label', 'Resumen del carrito');
  bar.hidden = true;

  const barInner = document.createElement('div');
  barInner.className = 'container cart-floating-inner';

  const summary = document.createElement('div');
  summary.className = 'cart-floating-summary';

  const barCount = document.createElement('span');
  barCount.className = 'cart-floating-count';
  summary.appendChild(barCount);

  const barTotal = document.createElement('span');
  barTotal.className = 'cart-floating-total';
  summary.appendChild(barTotal);

  const barCta = document.createElement('button');
  barCta.type = 'button';
  barCta.className = 'btn btn-compact cart-floating-cta';
  barCta.textContent = 'Ver carrito';
  barCta.addEventListener('click', () => openCartDialog(barCta));

  barInner.appendChild(summary);
  barInner.appendChild(barCta);
  bar.appendChild(barInner);
  document.body.appendChild(bar);

  dom.floatingBar = bar;
  dom.floatingCount = barCount;
  dom.floatingTotal = barTotal;
  dom.floatingCta = barCta;

  const dialog = document.createElement('dialog');
  dialog.id = 'cart-dialog';
  dialog.className = 'cart-dialog';
  dialog.setAttribute('aria-labelledby', 'cart-dialog-title');

  const dHeader = document.createElement('div');
  dHeader.className = 'cart-dialog-header';

  const dHeaderCopy = document.createElement('div');
  dHeaderCopy.className = 'cart-dialog-header-copy';

  const dTitle = document.createElement('h2');
  dTitle.id = 'cart-dialog-title';
  dTitle.className = 'cart-dialog-title';
  dTitle.textContent = 'Tu pedido';
  dHeaderCopy.appendChild(dTitle);

  const dMeta = document.createElement('p');
  dMeta.className = 'cart-dialog-meta';
  dHeaderCopy.appendChild(dMeta);

  const dClose = document.createElement('button');
  dClose.type = 'button';
  dClose.id = 'cart-close';
  dClose.className = 'cart-close-btn';
  dClose.setAttribute('aria-label', 'Cerrar carrito');
  dClose.appendChild(createCloseIcon());
  dClose.addEventListener('click', () => dialog.close());

  dHeader.appendChild(dHeaderCopy);
  dHeader.appendChild(dClose);
  dialog.appendChild(dHeader);

  const dBody = document.createElement('div');
  dBody.className = 'cart-dialog-body';

  const empty = document.createElement('div');
  empty.className = 'cart-empty';
  const emptyTitle = document.createElement('p');
  emptyTitle.className = 'cart-empty-title';
  emptyTitle.textContent = 'Tu carrito está vacío';
  const emptyText = document.createElement('p');
  emptyText.className = 'cart-empty-text';
  emptyText.textContent = 'Agrega productos del catálogo para armar un solo pedido por WhatsApp.';
  const emptyBtn = document.createElement('button');
  emptyBtn.type = 'button';
  emptyBtn.className = 'btn btn-ghost btn-compact';
  emptyBtn.textContent = 'Seguir viendo el catálogo';
  emptyBtn.addEventListener('click', () => dialog.close());

  empty.appendChild(emptyTitle);
  empty.appendChild(emptyText);
  empty.appendChild(emptyBtn);
  dBody.appendChild(empty);

  const itemsList = document.createElement('ul');
  itemsList.className = 'cart-items';
  dBody.appendChild(itemsList);
  dialog.appendChild(dBody);

  const dFooter = document.createElement('div');
  dFooter.className = 'cart-dialog-footer';

  const totalRow = document.createElement('div');
  totalRow.className = 'cart-total-row';
  const totalLabel = document.createElement('span');
  totalLabel.className = 'cart-total-label';
  totalLabel.textContent = 'Total estimado';
  const totalValue = document.createElement('span');
  totalValue.className = 'cart-total-value';
  totalRow.appendChild(totalLabel);
  totalRow.appendChild(totalValue);
  dFooter.appendChild(totalRow);

  const totalNote = document.createElement('p');
  totalNote.className = 'cart-total-note';
  totalNote.hidden = true;
  dFooter.appendChild(totalNote);

  const footerActions = document.createElement('div');
  footerActions.className = 'cart-footer-actions';

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'btn btn-ghost btn-compact cart-clear-btn';
  clearBtn.textContent = 'Vaciar';
  clearBtn.addEventListener('click', handleClearClick);

  const waLink = document.createElement('a');
  waLink.className = 'btn btn-whatsapp cart-whatsapp-btn';
  waLink.target = '_blank';
  waLink.rel = 'noopener noreferrer';
  waLink.textContent = 'Enviar pedido por WhatsApp';

  footerActions.appendChild(clearBtn);
  footerActions.appendChild(waLink);
  dFooter.appendChild(footerActions);
  dialog.appendChild(dFooter);

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });

  dialog.addEventListener('close', () => {
    resetConfirmClear();
    const opener = cartState.lastTriggerEl;
    cartState.lastTriggerEl = null;
    if (opener && opener.isConnected && !opener.hidden && opener.offsetParent !== null) {
      opener.focus();
    }
  });

  document.body.appendChild(dialog);

  dom.dialog = dialog;
  dom.dialogMeta = dMeta;
  dom.dialogClose = dClose;
  dom.dialogBody = dBody;
  dom.emptyState = empty;
  dom.emptyContinueBtn = emptyBtn;
  dom.itemsList = itemsList;
  dom.dialogFooter = dFooter;
  dom.totalValue = totalValue;
  dom.totalNote = totalNote;
  dom.clearBtn = clearBtn;
  dom.whatsappLink = waLink;
}

function setupCartEvents(slug) {
  window.addEventListener('catalog:rendered', () => {
    if (!cartState.booted) {
      bootCart(slug);
      return;
    }
    updateAllCartUI();
  });

  window.addEventListener('catalog:modal-opened', () => {
    syncProductModal();
  });

  window.addEventListener('catalog:variant-changed', (event) => {
    const surface = event?.detail?.surface;
    if (surface === 'featured') {
      syncFeaturedDrop();
    } else if (surface === 'modal') {
      syncProductModal();
    }
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== getStorageKey(cartState.slug)) return;
    if (!cartState.booted) return;
    cartState.items = reconcileCartItems(readStoredCart(cartState.slug));
    updateAllCartUI();
  });
}

async function bootCart(slug) {
  if (cartState.booted) return;
  const result = await fetchCatalog(slug);
  if (!result.ok || !result.data || !result.data.business.whatsapp_phone) {
    return;
  }

  if (cartState.booted) return;
  cartState.booted = true;
  cartState.slug = slug;
  cartState.catalog = result.data;
  buildProductIndex(result.data);

  const stored = readStoredCart(slug);
  cartState.items = reconcileCartItems(stored);
  if (JSON.stringify(stored) !== JSON.stringify(cartState.items)) {
    writeStoredCart(slug, cartState.items);
  }

  mountCartUI();
  updateAllCartUI();
}

function initCart() {
  const { slug, invalidRoute } = resolveSlug();
  if (invalidRoute || !slug) return;
  setupCartEvents(slug);
  bootCart(slug);
}

initCart();
