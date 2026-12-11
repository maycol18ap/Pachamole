# Inventario de Diseño para el menú de Pachamole

Preparado para el [#65](https://github.com/maycol18ap/Pachamole/issues/65) y el primer cambio del [#66](https://github.com/maycol18ap/Pachamole/issues/66).

## Origen y autoría

- La [copia ligera de referencia](ai-studio-2026-12-02/) proviene de la entrega aprobada en `~/Documentos/Pachamole/tesVale/pachamole-bolivia-2-dic-2026-2-01-05-a-m`. Sus archivos coinciden byte por byte con la carpeta original y el ZIP ajustado. [Proyecto original en Google AI Studio](https://ai.studio/apps/dd58f803-b688-4fe0-ae83-8e18751a39f0).
- El `index.html` acredita a **Pachamole-Bolivia** y los cuatro PDF de referencia indican **Figma** en el campo `Creator`. La autoría individual y la licencia del código entregado, las fotos, el logotipo, el fondo, las ilustraciones y los gráficos de marca quedan por confirmar. El historial registra a `maycolAp` como autor del commit que incorporó los WebP al repositorio. [Historial de los WebP](https://github.com/maycol18ap/Pachamole/commit/d1253594d937788658e728774f9694280e5df4c3).
- Truculenta y Nunito Sans se cargan desde Google Fonts y usan SIL Open Font License 1.1. Los manifiestos de las dependencias utilizadas por el menú declaran MIT para React, React DOM, Motion y Tailwind CSS, e ISC para `lucide-react`. [Licencia de Truculenta](https://github.com/google/fonts/blob/main/ofl/truculenta/OFL.txt) · [Licencia de Nunito Sans](https://github.com/google/fonts/blob/main/ofl/nunitosans/OFL.txt).
- La copia conserva `src/`, `index.html`, el README y la configuración recibida, incluido `package-lock.json` y `.env.example` con valores de muestra. Los 85 archivos de `public/` se recuperan del respaldo. Las dependencias instaladas, las salidas de compilación, los archivos temporales de `.aistudio/`, los secretos y la configuración local de pnpm quedan fuera de la copia ligera.

## Archivos necesarios para adaptar el menú

| Archivo de la entrega | Uso comprobado |
| --- | --- |
| [`src/components/MenuPage.tsx`](ai-studio-2026-12-02/src/components/MenuPage.tsx) | Renderiza las categorías, tarjetas, búsqueda, estado sin coincidencias y alta rápida. Las tarjetas están en el mismo archivo. Importa `useState`, `Check` y `SearchX` de Lucide, `motion.article` desde `motion/react`, `PRODUCTS` y los tipos `Product` y `ProductCategory`. La búsqueda filtra nombre, descripción y categoría. El salto de categoría usa `getElementById` y `scrollIntoView`. La confirmación «¡Añadido!» se controla con estado local. |
| [`src/components/ProductModal.tsx`](ai-studio-2026-12-02/src/components/ProductModal.tsx) | Recibe el producto por props. Importa `useState`, `Minus`, `Plus` y `X` de Lucide, `motion.div` y el tipo `Product`. Muestra la misma imagen de la tarjeta, descripción, disponibilidad y subtotal para la cantidad seleccionada. Cierra con el botón o al pulsar el fondo. |
| [`src/data/pachamoleData.ts`](ai-studio-2026-12-02/src/data/pachamoleData.ts) y [`src/types.ts`](ai-studio-2026-12-02/src/types.ts) | `PRODUCTS` contiene los 12 artículos estáticos. `Product` describe `id`, `name`, `description`, `price`, `category`, `image`, `alt` y los campos opcionales. Menú y modal usan `image` y `alt`. Los tipos sirven como referencia para interpretar las props al adaptarlas a JSX. |
| [`src/App.tsx`](ai-studio-2026-12-02/src/App.tsx) y [`src/components/Header.tsx`](ai-studio-2026-12-02/src/components/Header.tsx) | El encabezado actualiza `searchQuery` y navega a `#/menu`. `App.tsx` da al menú las acciones para limpiar la búsqueda, abrir el detalle y agregar una unidad. `inspectedProduct` controla el montaje del modal bajo `AnimatePresence`. `App.tsx` cierra el detalle con Escape y bloquea el scroll de la página mientras hay una ventana superpuesta. |
| [`index.html`](ai-studio-2026-12-02/index.html), [`src/main.tsx`](ai-studio-2026-12-02/src/main.tsx), [`src/index.css`](ai-studio-2026-12-02/src/index.css) y [`vite.config.ts`](ai-studio-2026-12-02/vite.config.ts) | `index.html` carga las fuentes, define `#root` e inicia `main.tsx`. `main.tsx` monta `App` e importa el CSS global. La hoja define el tema, las fuentes, las sombras de las tarjetas, el fondo general y las reglas para movimiento reducido. Vite integra Tailwind con `@tailwindcss/vite`. |

El prototipo depende de **Tailwind CSS 4** (`^4.3.3` en los manifiestos). `vite.config.ts` llama a `tailwindcss()` y `src/index.css` lo carga mediante `@import "tailwindcss"`. Las utilidades de distribución, tamaños, colores, tipografía, estados y variantes `sm:` y `md:` se declaran en `className` y se compilan con Vite. El enlace externo de `index.html` carga únicamente las dos fuentes. `@theme` asigna Truculenta a `font-display` y Nunito Sans al texto base. El menú también usa `pacha-card-shadow` y `pacha-card-shadow-hover`. El modal combina `font-display` con utilidades de Tailwind. El fondo con ilustración (`pacha-canvas-bg`) se aplica desde el contenedor en `App.tsx`.

En el prototipo, la foto y el nombre abren el detalle mediante `onInspectProduct(product)`. La tarjeta llama a `onAddToCart(product)` para una unidad y el modal llama a `onAddToCart(product, quantity, promoPrice)` antes de cerrar. Ambos terminan en `handleAddToCart` del `App.tsx` de la demo, que actualiza un carrito local persistido en `localStorage`. El `promoPrice` opcional llega desde Inicio y es comportamiento de la demo.

El resto de la entrega queda como referencia. Inicio (`HomePage` y `HeroCarousel`) usa `PRODUCTS`, `HERO_SLIDES` y `hero-wood-bg`. Entregas (`EntregasPage`) usa `DELIVERY_POINTS` y `apple-glass-card`. Nosotros (`NosotrosPage`) usa `STORY_BLOCKS`. `EmptyCartPage` y `NotFoundPage` cubren carrito vacío y ruta desconocida. `CartModal` usa `apple-glass-backdrop` y `apple-glass-modal`. `CheckoutModal` y `ReviewModal` operan con formularios locales. Todas estas vistas comparten la misma hoja global.

## Catálogo y carrito del frontend actual

- [`frontend/src/App.jsx`](../frontend/src/App.jsx#L81) carga el catálogo en un efecto mediante [`fetchProducts(requestedOffset, signal)`](../frontend/src/services/products.js). El servicio pide `GET /api/products?limit=6&offset=…` a Express. `App` acumula las páginas por `productId`, ofrece «Cargar más» y gestiona carga, vacío y reintento. [Contrato del catálogo](../docs/architecture/API_CONTRATO.md#get-apiproducts).
- El botón «Agregar» ejecuta [`updateCart({ type: 'add', product })`](../frontend/src/App.jsx#L272). `updateCart` hace `dispatch` y reinicia la revisión del pedido. El [`cartReducer`](../frontend/src/cart.js) comprueba `available` e incrementa en **una** unidad la entrada del `Map` por `productId`. Esa acción es el punto de conexión para el alta rápida. La confirmación de varias unidades del modal requiere una adaptación en el #66.
- Para el #66, los datos comerciales provienen de Express (`productId` UUID, `name`, `category.slug`, `category.name`, `priceMinor` en centavos y `available`). El endpoint actual carece de descripción, imagen y texto alternativo. La siguiente tabla ofrece correspondencias visuales por producto. El mapa de identidades del catálogo oficial está en [`backend/prisma/catalog-data.js`](../backend/prisma/catalog-data.js). Para agrupar las tarjetas se puede usar `category.slug`. La descripción, las fotos y el texto alternativo requieren datos de presentación, con una salida prevista para productos administrativos sin foto. Por ejemplo, la disponibilidad de Horchata en `PRODUCTS` difiere de la del JSON de Diseño. La disponibilidad vigente llega de Express.

## Imágenes de producto con WebP existente

Las rutas del prototipo son relativas a `public/assets/` dentro del respaldo. Los WebP ya están versionados en [`catalogo/imagenes/`](catalogo/imagenes/) y se cotejaron con [`catalogo-propuesto.json`](catalogo/catalogo-propuesto.json).

| Producto (`id` en la demo) | Recurso de menú y detalle | WebP del catálogo |
| --- | --- | --- |
| El Originario (`el-originario`) | `products/el_originario.png` | `el_originario.webp` |
| Quesadillas (`quesadillas`) | `products/quesadillas.png` | `quesadillas.webp` |
| Nachos Pacha (`nachos-pacha`) | `products/nachos_pacha.png` | `nachos_pachas.webp` |
| Burrito Loco (`burrito-loco`) | `products/burrito_loco.png` | `burrito_loco.webp` |
| Pacha al Paso (`pacha-al-paso`) | `products/combo_pacha_al_paso_nobg.png` | `combo_pacha_al_paso.webp` |
| Burrito al Paso (`burrito-al-paso`) | `products/combo_burrito_al_paso_nobg.png` | `combo_burrito_al_paso.webp` |
| Limonada (`limonada`) | `aistudio/limonada_30023e63.svg` | `limonada.webp` |
| Mocochinchi (`mocochinchi`) | `aistudio/mocochinchi_82bcb04f.svg` | `mocochinchi.webp` |
| Horchata (`horchata`) | `aistudio/horchata_acd40826.svg` | `horchata.webp` |
| Guacamole (`guacamole`) | `products/salsa_guacamole.svg` | `salsa_guacamole.webp` |
| Crema Agria (`crema-agria`) | `products/salsa_crema_agria.svg` | `salsa_crema_agria.webp` |
| Ají Pacha (`aji-pacha`) | `products/salsa_de_aji.svg` | `salsa_de_aji.webp` |

Los dos combos tienen WebP con canal alfa. Las cuatro fotos de snacks tienen un encuadre más amplio en los WebP que en los PNG de la demo. Para la adaptación se deben revisar ambos recortes, `object-cover` en la tarjeta y `object-contain` en el modal. El respaldo también conserva las variantes `products/el_originario_nobg.png` y `products/nachos_pacha_nobg.png`, declaradas en `heroImage` sin una vista que las lea, y los PNG de ambos combos con fondo.

## Recursos de la demo sin WebP en el catálogo

Estas rutas se recuperan bajo `public/assets/` del ZIP ajustado. El logo, el fondo y los iconos exportados quedan en el respaldo mientras se confirma el permiso para compartirlos en GitHub. Los iconos de búsqueda, confirmación, cierre y cantidad provienen de Lucide y se generan desde sus componentes.

| Vista o uso | Rutas en el respaldo |
| --- | --- |
| Fondo general `pacha-canvas-bg` visible en el menú | `aistudio/fondo_pachamole_104029e6.svg` |
| Favicon, encabezado, pie y botón de carrito | `aistudio/logo_94e8e260.svg`, `aistudio/icono_compra_0e49ad4f.svg` |
| Redes del pie y botón flotante | `aistudio/instagram_99bf4281.svg`, `aistudio/tik_tok_3fbbc4e0.svg`, `products/whatsapp_clean.svg` |
| Carrusel de Inicio | `products/hero_slide_1.png`, `products/hero_slide_2.png`, `products/pill_35bs.png`, `products/wood_texture.png` |
| Entregas | `products/mapa_clean_right.png`, `aistudio/gps-01_b38c9050.svg` |
| Carrito y checkout | `aistudio/basurero_0ac9f2fe.svg`, `aistudio/usuario_formulario-04_5feb4b86.svg`, `aistudio/forma_de_pago-03_5ad38980.svg` |
| Ilustraciones en Inicio, Entregas, Nosotros, carrito vacío, checkout y 404 | `aistudio/pacha_pensando_1d7986a7.svg`, `aistudio/pacha_cancelado_9fe8f238.svg`, `aistudio/pacha_rider_531ca503.svg`, `aistudio/pacha_con_sarten_3a42e357.svg`, `aistudio/pacha_animado_con_maracas_13303180.svg`, `aistudio/pacha_error404_2f2baa15.svg`, `products/pacha_encuesta_nobg.png` |

`index.html`, `src/index.css` y `src/` declaran 36 rutas de imágenes. Hay 34 que las vistas pueden cargar y dos usadas solo como valores de `heroImage`. Los 49 archivos restantes de `public/` carecen de referencias desde esas vistas. Entre ellos están las 30 capturas `public/assets/aistudio/Captura_de_pantalla_*.png`, los cuatro `image_*.png`, las variantes de producto y los cuatro PDF de Figma (`Men__a46a1258.pdf`, `Inicio__1__ef6ded95.pdf`, `Mask_group_6dc11b36.pdf` y `Frame_46_2_47a2ae28.pdf`). El PDF `Men__a46a1258.pdf` es la referencia visual del menú completo.

## Adaptación de Entregas en el #66

- [`EntregasPage.jsx`](../frontend/src/public-deliveries/EntregasPage.jsx) traduce las tarjetas de `EntregasPage.tsx` a artículos JSX y usa CSS del frontend para la disposición. La ruta `#/entregas` reutiliza el encabezado, el pie, el fondo y las fuentes de Inicio y Menú.
- Las tarjetas usan las imágenes aportadas de las fachadas de UDI, Univalle y UCEBOL junto con el pin de Diseño. Cada tarjeta conserva su enlace a Google Maps. El aviso de coordinación usa `pacha_cancelado.svg`.
- La pantalla informa sobre cobertura, coordinación manual y el costo estimado de envío por separado. El checkout conserva la validación de disponibilidad del pedido.

## Adaptación de Nosotros en el #66

- [`NosotrosPage.jsx`](../frontend/src/public-about/NosotrosPage.jsx) conserva los cinco bloques de Diseño y sus textos en el frontend. El CSS coloca las ilustraciones junto al texto en escritorio y encima en móvil. Se reutilizan el logo del sitio y el repartidor de Inicio. Las ilustraciones de Pacha pensando, la encuesta y Pacha con sartén se recuperaron del respaldo.
- Antes de publicar, confirmar el origen del proyecto en semestres anteriores, la realización de la encuesta y el uso de sus resultados, y el significado de «Pacha» y «mole». El bloque final nombra los tres destinos admitidos.

## Adaptación del carrito en el #66

- [`CartPage.jsx`](../frontend/src/public-cart/CartPage.jsx) lleva las filas, los controles y el resumen de `CartModal.tsx` a un panel en `#/carrito`. El encabezado y el pie públicos enmarcan la página. El CSS conserva el divisor verde, las tarjetas, los controles rojos y el botón verde de Diseño.
- `EmptyCartPage.tsx` se adapta como una tarjeta vacía en la misma ruta. Comparte la ilustración de Pacha con Nosotros. El enlace «Explorar el Menú» abre `#/menu` y el basurero se recuperó del respaldo ajustado.
- Las filas usan la foto del catálogo, `summarizeCart` y las acciones del carrito de React. La cantidad mínima es una unidad y el botón del basurero quita la línea. «Finalizar pedido» lleva al checkout existente.

## Adaptación de Datos de entrega en el #66

- [`Checkout.jsx`](../frontend/src/Checkout.jsx) lleva el encabezado del panel, las tarjetas de universidad, el resumen, los iconos y las acciones de `CheckoutModal.tsx` a `#/checkout`. El CSS conserva las fuentes y el fondo públicos y apila los campos en móvil. El pago por QR se muestra como información.
- Los campos usan el borrador de React y los servicios de universidades y franjas de Express. «Revisar pedido» conserva la separación entre Datos de entrega, revisión y registro. El resumen usa el cálculo del carrito y el aviso de envío separado.

## Adaptación de Revisar pedido en el #66

- [`OrderReview.jsx`](../frontend/src/OrderReview.jsx) reúne Productos, Datos de entrega y Resumen. Reutiliza el panel, las acciones y la tarjeta de resumen de Datos de entrega, las fotos del catálogo y los importes del carrito.
- «Confirmar pedido» invoca el registro existente con su clave de idempotencia. «Volver a editar» recupera el borrador. Si el resultado del registro es incierto, «Reintentar registro» conserva el intento original.

## Adaptación de Seguimiento en el #66

- [`OrderTracking.jsx`](../frontend/src/OrderTracking.jsx) usa el panel y los controles públicos de Revisar pedido. La cabecera del seguimiento da prioridad al ID público y al total. Dos tarjetas muestran el estado del pedido y el del pago.
- El enlace privado, la actualización, el comprobante y WhatsApp conservan sus acciones. Express sirve el QR de monto abierto para pedidos pendientes cuando está configurado. El comprobante pasa el pago a revisión y oculta el QR.

## Adaptación de rutas desconocidas en el #66

- [`NotFoundPage.jsx`](../frontend/src/public-home/NotFoundPage.jsx) reutiliza la ilustración de `NotFoundPage.tsx` para mostrar «Error 404» ante un hash público desconocido. «Volver al inicio» mantiene la navegación y el carrito en memoria.

## Recuperar la versión ejecutable

Los respaldos están en `~/Documentos/Pachamole/tesVale/`. Se conservan la carpeta original, el ZIP original `pachamole-bolivia-2-dic-2026-2-01-05-a-m.zip` y el ZIP de la entrega ajustada `pachamole-bolivia-2-dic-2026-2-01-05-a-m ajustadp.zip`. El ZIP ajustado corresponde a esta copia; contiene `public/assets/` con las rutas anteriores y el lockfile de npm. Si no tienes los ZIP, puedes pedir la entrega ajustada al equipo de Diseño.

La copia ligera compila con Vite, pero las imágenes, los iconos del export y los fondos faltan al abrirla. Vite avisa que deja las dos URLs de fondo para resolverlas en el navegador. Para ver la demo completa, abre la carpeta original que ya funciona o extrae el ZIP ajustado en un directorio nuevo, fuera del repositorio. Este comando restaura el código y todos los recursos de `public/`. Después, con Node.js 22, instala las dependencias y abre la URL local que indique Vite.

```bash
base="$HOME/Documentos/Pachamole/tesVale"
entrega=pachamole-bolivia-2-dic-2026-2-01-05-a-m
destino=$(mktemp -d)
unzip -q "$base/$entrega ajustadp.zip" \
  "$entrega/index.html" "$entrega/package.json" "$entrega/package-lock.json" \
  "$entrega/tsconfig.json" "$entrega/vite.config.ts" \
  "$entrega/src/*" "$entrega/public/*" -d "$destino"
cd "$destino/$entrega"
npm ci
npm run dev
```

## Verificación

- Los 28 archivos conservados y los 85 recursos omitidos se compararon byte por byte con la carpeta original y el ZIP ajustado. Se cotejaron las 12 correspondencias del menú con los WebP del catálogo.
- `npm run build` terminó en la copia ligera y en la restaurada desde el ZIP, con las dependencias locales de la entrega. La restaurada contiene las 36 rutas declaradas. El aviso de `__dirname` que consta en el README aparece en ambas compilaciones.
