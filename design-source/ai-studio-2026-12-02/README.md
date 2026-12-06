# Pachamole Bolivia · Guía rápida para Diseño Gráfico

## Abrir el sitio en tu computadora

1. Instala **Node.js 22 LTS** (22.12 o superior), que trae npm. [Descarga oficial de Node.js](https://nodejs.org/en/download/)
2. Si recibiste un ZIP, descomprímelo. Abre en VS Code la carpeta que contiene `package.json` e `index.html`. En el menú **Terminal → Nueva terminal**, ejecuta:

   ```bash
   npm install
   npm run dev
   ```

3. Abre en tu navegador [http://localhost:3000](http://localhost:3000). Si la terminal muestra otra dirección, abre la que aparece junto a **Local**. Deja la terminal abierta mientras revisas el sitio. Para detenerlo, pulsa **Ctrl+C**.

`npm install` se ejecuta al preparar la carpeta por primera vez o cuando cambian las dependencias. Después basta con `npm run dev`. Vite prepara el código de React para el navegador, así que usa el enlace **Local** para abrir el sitio. Puedes revisar esta demo sin configurar una clave de Gemini ni una base de datos.

## Pasar el HTML por el validador

1. Abre el `index.html` de la carpeta principal. Súbelo o pega todo su contenido en el validador que indique la docente. Si el validador ofrece revisar por URL, usa la opción de archivo o de pegar código para la revisión local.
2. Si la docente pide el **HTML compilado**, ejecuta `npm run build` y sube `dist/index.html`. React genera el menú y el resto de las vistas en el navegador. Para revisar esos elementos, abre la vista correspondiente y usa **clic derecho → Inspeccionar**.

Los 18 avisos del informe correspondían a dos reglas de estilo. `doctype-style` pide escribir `<!DOCTYPE html>` en mayúsculas. `void-style` pide terminar las etiquetas vacías `<meta>` y `<link>` con `>` en vez de `/>`. Ambas formas originales eran interpretadas por el navegador. Los avisos se corrigen en el HTML y pueden aparecer de nuevo si se vuelve a pegar la versión anterior. [Regla doctype-style](https://html-validate.org/rules/doctype-style.html) · [Regla void-style](https://html-validate.org/rules/void-style.html)

Si Vite muestra un aviso sobre `__dirname` y `configLoader: 'native'`, se refiere a una futura versión de Vite. Puedes abrir el sitio si la terminal muestra la dirección **Local**.

[Proyecto original en Google AI Studio](https://ai.studio/apps/dd58f803-b688-4fe0-ae83-8e18751a39f0)
