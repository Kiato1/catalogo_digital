# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Compradores finales en República Dominicana:** reciben un enlace del catálogo por WhatsApp o Instagram en su teléfono móvil y necesitan ver productos, confirmar precios reales en pesos dominicanos (DOP) y disponibilidad, y pedir un artículo concreto en un toque por WhatsApp.
- **Dueños de pequeños comercios locales:** evalúan este catálogo demo para contratar el servicio de catálogo digital (RD$6,500 instalación + RD$500/mes mantenimiento) en lugar de enviar fotos sueltas por chat.

## Product Purpose

Reemplazar el envío manual de fotos por chat por una vitrina web propia, rápida y ordenada bajo `/c/<slug>` que convierte visitas móviles en mensajes de pedido prellenados hacia el WhatsApp del negocio. El éxito tiene doble cara: que el comprador decida y pida en segundos sin fricción, y que un comerciante que vea la demo sienta que vale los RD$6,500.

## Positioning

Plantilla estática multi-negocio desplegada en Cloudflare Workers Static Assets sin backend ni comisiones por venta, optimizada para abrir al instante desde enlaces compartidos en WhatsApp e Instagram y cerrar el pedido directamente en el WhatsApp del comercio.

## Operating Context

- Uso predominante desde teléfonos móviles (navegadores integrados de WhatsApp/Instagram, Chrome y Safari móvil) en República Dominicana.
- En v1, el creador administra cada tienda editando `public/data/<slug>.json` y sus imágenes locales, validando y generando páginas estáticas por cliente con `npm run build` antes de desplegar con Wrangler.
- Moneda principal: DOP (`RD$`), con soporte opcional para USD (`US$`).

## Capabilities and Constraints

- Stack fijo: HTML5, CSS3, JavaScript vanilla (ES Modules), JSON estático (`public/data/<slug>.json`), generador SSG (`scripts/build.mjs` + `templates/catalog.html`) y Cloudflare Workers Static Assets (`wrangler.jsonc`).
- Precios almacenados como enteros en centavos (`price_cents`), soporte de oferta (`compare_at_price_cents > price_cents`), estados `available`, `out_of_stock` y `hidden`.
- Búsqueda sin tildes (nombre, SKU, descripción) combinada con filtros por categoría (`AND`) y botón para limpiar filtros.
- Reglas de seguridad obligatorias: todas las imágenes deben servirse localmente desde `/assets/img/...` (CSP `img-src 'self'`), todo dato del JSON se renderiza con `textContent` (sin `innerHTML`), enlaces de WhatsApp codificados con `encodeURIComponent` y atributos `target="_blank" rel="noopener noreferrer"`.
- Fuera de alcance en v1: dashboard web con login, base de datos, pagos en línea y cuentas por cliente.

## Evidence on Hand

- Negocio demo confirmado: **Mi Tienda** (`slug: "mi-tienda"`, Santo Domingo Este, Rep. Dom., horario `Lun–Sáb 9:00 a.m. – 6:00 p.m.`, WhatsApp de prueba `18492816515`).
- Inventario real definido por el usuario en `public/data/mi-tienda.json`:
  1. **Tenis High-Top Rojo Blanco** (`TEN-013`, categoría Tenis, `RD$ 3,500`, antes `RD$ 4,200`, disponible tallas 38 al 43, destacado).
  2. **Fragancia Amaderada 100 ml** (`PER-033`, categoría Perfumes, `RD$ 9,575`, pocas unidades).
  3. **Bicicleta Aro 26** (`BIC-026`, categoría Bicicletas, `RD$ 15,000`, pocas unidades).
- Ausencias que no se deben fabricar: no existen reseñas verificadas, conteos reales de clientes ni fotografías originales del comercio (se autorizan fotografías de demostración generadas para los 3 productos).

## Product Principles

- **Claridad comercial inmediata:** foto, nombre, precio real, disponibilidad y acción de pedido por WhatsApp sin ruido ni pasos intermedios.
- **Velocidad en móvil real:** carga instantánea y sin saltos de diseño en pantallas pequeñas y redes móviles.
- **Honestidad de datos:** nunca inventar reseñas, cifras de ventas ni ofertas ficticias; reflejar fielmente el inventario real.
- **Plantilla replicable:** la misma arquitectura debe lucir profesional al cambiar de tienda, logo o color de acento en el JSON.

## Accessibility & Inclusion

- Interfaz en español, objetivos táctiles cómodos para pulgar (`>= 44px`), contraste de texto calculado automáticamente según el color de acento del negocio y `alt` descriptivo en cada imagen.
