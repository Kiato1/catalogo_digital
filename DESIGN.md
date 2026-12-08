---
name: Catálogo Digital — Vitrina Lookbook Urbano
description: Sistema editorial sobre papel alabastro mate diseñado para catálogos comerciales móviles con conversión directa por WhatsApp.
colors:
  whatsapp-emerald: "#0E6B47"
  whatsapp-emerald-hover: "#0A5337"
  vermilion-drop: "#D9381E"
  vermilion-ink: "#B32812"
  espresso-ink: "#171614"
  espresso-hover: "#2B2926"
  stone-muted: "#57534E"
  alabaster-ground: "#F3F2EE"
  mineral-surface: "#E7E4DC"
  paper-elevated: "#FAF9F6"
  studio-cyclorama: "#ECE9E1"
  footer-muted: "#CFCAC0"
  pure-white: "#FFFFFF"
typography:
  display:
    fontFamily: "Bricolage Grotesque, system-ui, -apple-system, sans-serif"
    fontSize: "3.25rem"
    fontWeight: 800
    lineHeight: 1.03
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Bricolage Grotesque, system-ui, -apple-system, sans-serif"
    fontSize: "1.45rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Bricolage Grotesque, system-ui, -apple-system, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  body:
    fontFamily: "Manrope, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  label:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.78rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.05em"
rounded:
  sm: "4px"
  md: "8px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "18px"
  lg: "28px"
  xl: "36px"
components:
  button-whatsapp:
    backgroundColor: "{colors.whatsapp-emerald}"
    textColor: "{colors.pure-white}"
    rounded: "{rounded.sm}"
    padding: "10px 18px"
    height: "44px"
  button-whatsapp-hover:
    backgroundColor: "{colors.whatsapp-emerald-hover}"
    textColor: "{colors.pure-white}"
  button-ink:
    backgroundColor: "{colors.espresso-ink}"
    textColor: "{colors.alabaster-ground}"
    rounded: "{rounded.sm}"
    padding: "10px 14px"
    height: "44px"
  button-ink-hover:
    backgroundColor: "{colors.espresso-hover}"
    textColor: "{colors.alabaster-ground}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.espresso-ink}"
    rounded: "{rounded.sm}"
    padding: "10px 14px"
    height: "44px"
  card-product:
    backgroundColor: "{colors.paper-elevated}"
    textColor: "{colors.espresso-ink}"
    rounded: "{rounded.sm}"
  input-search:
    backgroundColor: "{colors.paper-elevated}"
    textColor: "{colors.espresso-ink}"
    rounded: "{rounded.sm}"
    padding: "10px 14px 10px 38px"
    height: "44px"
---

# Design System: Catálogo Digital — Vitrina Lookbook Urbano

## Overview

**Creative North Star: "Vitrina Lookbook Urbano"**

Este sistema trata cada catálogo local como un lookbook editorial impreso sobre papel alabastro mate, donde la fotografía de producto, la tipografía arquitectónica y la claridad del precio justifican valor comercial desde el primer segundo. La densidad es equilibrada: abre con una pieza protagonista asimétrica que permite inspeccionar y pedir por WhatsApp sin desplazarse, seguida de un índice adhesivo de categorías y una cuadrícula uniforme de fichas técnicas.

El sistema rechaza tarjetas genéricas blancas sobre fondo gris frío, degradados decorativos, sombras de bloque sin desenfoque y tipografías del sistema para títulos. Toda superficie mantiene contraste legible para uso móvil diurno en República Dominicana y adapta el color de acento de cada comercio cliente mediante cálculo automático de contraste WCAG.

**Key Characteristics:**
- Papel alabastro mate y líneas divisorias arquitectónicas de `1px` en lugar de cajas flotantes con sombras pesadas.
- Fotografía cuadrada sobre ciclorama piedra cálido homogéneo para mantener continuidad visual entre productos dispares.
- Numerales tabulares monoespaciados en precios, SKUs y conteos de inventario para lectura financiera exacta.
- Acción primaria de WhatsApp en verde esmeralda reservada exclusivamente para conversión y contacto comercial.

## Colors

Una paleta mineral neutra de alto contraste donde solo el verde esmeralda de conversión y el bermellón de oferta rompen la tinta y el papel.

### Primary
- **WhatsApp Emerald** (`#0E6B47`, hover `#0A5337`): Reservado para botones principales de pedido y contacto por WhatsApp sobre texto claro (`#FFFFFF`).
- **Espresso Ink** (`#171614`, hover `#2B2926`): Tinta principal de texto, monograma por defecto, banda de pie de página y respaldo del acento dinámico (`--accent`).

### Secondary
- **Vermilion Drop** (`#D9381E`): Usado exclusivamente como fondo sólido de sellos de oferta (`OFERTA · -17%`) con texto blanco (`#FFFFFF`, contraste `4.63:1`).
- **Vermilion Ink** (`#B32812`): Variante oscurecida para texto de ahorro (`Ahorras RD$ 700`) sobre papel claro (`>= 5.8:1` de contraste).

### Neutral
- **Alabaster Ground** (`#F3F2EE`): Lienzo base de la página, cabecera y barra adhesiva de filtros.
- **Paper Elevated** (`#FAF9F6`): Superficie de tarjetas de producto, campo de búsqueda y diálogo de inspección rápida.
- **Mineral Surface** (`#E7E4DC`): Superficie secundaria en estados hover suaves, botones deshabilitados y pistas de scroll.
- **Studio Cyclorama** (`#ECE9E1`): Fondo de marcos fotográficos de producto mientras cargan las imágenes.
- **Stone Muted** (`#57534E`): Descripciones, etiquetas de categorías, precios tachados y especificaciones en mono sobre fondos claros.
- **Footer Muted** (`#CFCAC0`): Metadatos y nota legal sobre la banda oscura `#171614` del pie de página.

### Named Rules
**The Two-Signal Rule.** El verde esmeralda (`#0E6B47`) señala únicamente salida a WhatsApp y el bermellón (`#D9381E` / `#B32812`) señala únicamente rebajas reales; ningún elemento decorativo usa esos dos tonos.
**The WCAG Accent Rule.** Cuando un negocio define `accent_color` en su JSON, el texto encima (`--accent-text`) se resuelve comparando contraste real WCAG entre `#171614` y `#F3F2EE` en lugar de usar un umbral fijo.

## Typography

**Display Font:** `Bricolage Grotesque` (weights 600–800, variable WOFF2 local)
**Body Font:** `Manrope` (weights 400–700, variable WOFF2 local)
**Label/Mono Font:** `JetBrains Mono` (weights 500–600, variable WOFF2 local)

**Character:** Un emparejamiento compacto y seguro que combina la personalidad geométrica expresiva de `Bricolage Grotesque` en nombres de producto con la legibilidad directa de `Manrope` en descripciones y el rigor técnico tabular de `JetBrains Mono` en SKUs y precios tachados. Todas las fuentes se sirven localmente desde `/assets/fonts/` bajo CSP `'self'`.

### Hierarchy
- **Display** (`800`, `clamp(1.75rem, 4.2vw, 3.25rem)`, `line-height: 1.03`, `letter-spacing: -0.03em`): Título de la pieza protagonista en `#featured-drop`.
- **Headline** (`700`, `1.45rem`, `line-height: 1.2`, `letter-spacing: -0.02em`): Encabezados de sección (`Catálogo completo`) y títulos de diálogo (`1.55rem`).
- **Title** (`700`, `1.2rem`, `line-height: 1.2`, `letter-spacing: -0.015em`): Nombres de producto en tarjetas y marca en cabecera (`1.25rem`).
- **Body** (`400`, `0.9rem–1rem`, `line-height: 1.55`, medida máxima `48ch–62ch`): Descripciones de negocio y producto.
- **Label** (`600`, `0.70rem–0.78rem`, `letter-spacing: 0.04em–0.06em`, `uppercase`): SKUs, categorías, conteos de piezas y sellos de estado con `tabular-nums`.

### Named Rules
**The Zero-Kicker Rule.** Ningún encabezado (`h1`, `h2`, `h3`) lleva etiquetas o kickers encima; los metadatos técnicos (categoría, SKU, disponibilidad) siempre aparecen debajo del título.

## Layout

Contenedor centrado de ancho máximo `1200px` con `20px` de relleno horizontal. La cabecera se divide en dos niveles limpios: una barra principal de una sola línea (`12px` vertical) con el logotipo geométrico (`44px x 44px`, radio `8px`), nombre del comercio y botón de WhatsApp directo, y una franja secundaria sobre `#FAF9F6` (`8px` vertical) con ubicación, horario e indicador de piezas disponibles; la descripción del negocio se ubica debajo de `Catálogo completo`. El primer pantallazo presenta la pieza destacada en una rejilla asimétrica de dos columnas desde `720px` (`1.12fr 1fr`, `36px` de separación) y apilada en móvil con proporción `5 / 4` en la imagen para garantizar que foto, título, precio y el botón principal quepan completos en `390x844`.

Debajo se ancla una barra adhesiva (`position: sticky; top: 0`) con pestañas de categoría a la izquierda y buscador más contador en vivo a la derecha. La cuadrícula de productos escala de `1` columna en móvil a `2` columnas desde `720px` (`24px` de separación) y `3` columnas desde `1024px`, cerrando con una banda oscura de pie de página.

## Elevation & Depth

El sistema es plano por defecto y construye jerarquía mediante contraste tonal entre papel alabastro (`#F3F2EE`), papel elevado (`#FAF9F6`) y reglas divisorias de `1px` (`rgba(23, 22, 20, 0.14)`). Las sombras aparecen únicamente en estados elevados reales (hover de tarjeta y diálogo modal abierto).

### Shadow Vocabulary
- **Card Hover** (`box-shadow: 0 12px 28px rgba(23, 22, 20, 0.08)`): Eleva discretamente la tarjeta de producto al pasar el puntero.
- **Modal Dialog** (`box-shadow: 0 24px 60px rgba(23, 22, 20, 0.28)`): Separa el diálogo nativo de inspección rápida sobre su telón espresso translúcido (`rgba(23, 22, 20, 0.62)`).

### Named Rules
**The Flat-By-Default Rule.** En reposo ninguna tarjeta ni barra proyecta sombra; las líneas finas de `1px` y los cambios de plano definen los límites.

## Shapes

Geometría arquitectónica nítida: radio uniforme pequeño de `4px` (`--radius-sm`) en botones, tarjetas, marcos de foto, sellos, campos de búsqueda y diálogo modal; la única excepción son bordes rectos inferiores en las pestañas activas de categoría. Nunca se usan píldoras completamente redondeadas (`999px`) ni recortes geométricos sobre fotografías.

## Components

### Buttons
- **Shape:** Rectángulo nítido (`4px` de radio), altura mínima táctil de `44px` en todas las variantes (`.btn` y `.btn-compact`).
- **Primary (WhatsApp):** Fondo verde esmeralda (`#0E6B47`), texto `#FFFFFF`, relleno `10px 18px` (`10px 14px` en variante compacta), hover `#0A5337` y micro-desplazamiento horizontal (`3px`) en flecha SVG.
- **Ink (Marca dinámica):** Fondo `--accent` inyectado desde `/c/<slug>/theme.css` (por defecto `#171614` `espresso-ink`), texto `--accent-text` (`#F3F2EE`), usado en `WhatsApp directo` de cabecera.
- **Ghost / Secondary:** Fondo transparente, borde `rgba(23, 22, 20, 0.28)`, relleno `10px 14px`, fondo `#E7E4DC` en hover; `:focus-visible` usa contorno de `2px` en `#171614` (`espresso-ink`) con `2px` de separación.

### Chips / Category Tabs
- **Style:** Pestañas editoriales sin fondo (`min-height: 44px`, relleno `10px 4px`), texto `#57534E` y borde inferior transparente de `2.5px`.
- **State:** En `aria-pressed="true"`, el texto cambia a `#171614` y el borde inferior toma el color `--accent` del negocio.

### Cards / Containers
- **Corner Style:** `4px` de radio en todo el perímetro.
- **Background:** `#FAF9F6` sobre fondo `#F3F2EE`, con marco de imagen cuadrado `1 / 1` en `#ECE9E1`.
- **Shadow Strategy:** Sin sombra en reposo; `0 12px 28px rgba(23, 22, 20, 0.08)` en hover.
- **Border:** `1px solid rgba(23, 22, 20, 0.14)` (`rgba(23, 22, 20, 0.28)` en hover).
- **Internal Padding:** `18px` en el cuerpo de ficha; separación interna de `8px`.

### Inputs / Fields
- **Style:** Rectángulo de `4px` de radio, altura `44px`, fondo `#FAF9F6`, borde `1px solid rgba(23, 22, 20, 0.28)`, relleno `10px 14px 10px 38px` para ícono SVG de lupa a la izquierda.
- **Focus:** Anillo `2px solid #171614` (`espresso-ink`) con `outline-offset: 2px` y cursor en `#171614`.

### Navigation
- **Style:** Banda adhesiva (`position: sticky; top: 0`) con fondo `rgba(243, 242, 238, 0.96)` y borde inferior `1px solid rgba(23, 22, 20, 0.14)` que agrupa pestañas de categoría, buscador y contador de resultados.

### Quick-Inspect Product Dialog
- **Description:** Elemento `<dialog>` nativo con relleno exterior de `16px` sobre `#FAF9F6`, fotografía `1 / 1`, fila de cabecera con título y botón cerrar (`44px x 44px`) alineados en fila, especificaciones en mono, ahorro calculado en `#B32812` y CTA directo a WhatsApp.

## Do's and Don'ts

### Do:
- **Do** mantener todos los objetivos táctiles interactivos (botones compactos, pestañas de categoría y cierre del diálogo) en `>= 44px` de alto y ancho.
- **Do** alojar todas las tipografías `.woff2` e imágenes de producto localmente bajo `/assets/` manteniendo la política CSP en `'self'`.
- **Do** formatear precios desde centavos enteros con `tabular-nums` y mostrar `·` como separador consistente en líneas de especificaciones (`TENIS · SKU J13-001 · DISPONIBLE AHORA`).

### Don't:
- **Don't** colocar etiquetas o kickers encima de `<h1>`, `<h2>` o `<h3>`.
- **Don't** usar `#D9381E` como color de texto pequeño sobre fondos claros (usar `#B32812` para texto y `#D9381E` solo como relleno con texto blanco).
- **Don't** usar sombras de bloque sin desenfoque ni bordes laterales de colores sobre cajas redondeadas.
