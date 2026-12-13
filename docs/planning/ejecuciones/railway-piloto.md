# Piloto de Pachamole en Railway

- Objetivo. Servir React y `/api` desde un solo servicio Node en la rama `deploy/railway-piloto`, con el Supabase existente como destino previsto.
- Punto de partida. El workspace ya usa pnpm, Vite y Prisma. Express valida `PORT`, el backend tiene su propio script de arranque y React resuelve la navegación mediante `#`.
- Cambios. Montar el build en Express después del 404 de `/api`. Usar rutas relativas para la API en el build de producción, con la URL de desarrollo de Vite como fallback en su modo dev. Añadir scripts raíz de build y arranque. Conservar los contratos de la API y la configuración de permisos.
- Verificación. Compilar desde una copia limpia y arrancar con un `PORT` alternativo. Comprobar Inicio, assets, `/#/admin/pedidos`, `/api/health` y un 404 JSON desde el mismo origen. Ejecutar las suites afectadas y `git diff --check`.
- Riesgos. El artefacto requiere el cliente Prisma generado. La escucha pública se configura con el puerto de Railway y la autenticación administrativa requiere el `ADMIN_ORIGIN` HTTPS exacto. Usar datos descartables para cualquier consulta en el ensayo.
- Reversión. Revertir el commit de este ajuste. El build y el arranque no incluyen migraciones ni cargas de datos. Conectar Supabase, publicar y limpiar datos son pasos posteriores.
