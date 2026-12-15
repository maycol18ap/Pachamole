# Registro de decisiones (ADR ligero)

| ID | Decisión | Estado | Motivo |
|---|---|---|---|
| ADR-001 | Un repositorio con `frontend/`, `backend/`, `ml/` | Acordado | Coordinación simple |
| ADR-002 | pnpm workspace con lockfile único en raíz | Objetivo; **verificar estado actual** | Instalación reproducible |
| ADR-003 | React + Vite + JavaScript/JSX | Acordado | Adaptar entregables HTML/CSS/JS |
| ADR-004 | Conservar CSS original; Tailwind opcional/diferido | Acordado | Evitar reescritura de Diseño |
| ADR-005 | Node.js + Express + JavaScript | Acordado | Requisito de la materia |
| ADR-006 | PostgreSQL alojado en Supabase + Prisma | Propuesta técnica, por implementar | Pedidos con relaciones/consistencia |
| ADR-007 | API REST JSON entre React y Express | Acordado a nivel conceptual | Separar presentación y reglas |
| ADR-008 | Solo QR, verificación bancaria humana | Acordado | No integrar pasarela en MVP |
| ADR-009 | Token privado de seguimiento | Acordado | Seguimiento sin cuenta |
| ADR-010 | Datos sintéticos y modelo experimental Python | Acordado como exigencia académica | Dataset real aún no existe |
| ADR-011 | GitHub Projects para tareas + Issues y PR | Acordado como proceso | Evidencias verificables |
| ADR-012 | Codex implementa Issues pequeños, humano revisa | Nuevo plan | Evitar cambios gigantes no revisados |
| ADR-013 | Límite JSON de 100 KiB y errores con código y mensaje público | Propuesto en el PR del issue #17 (2026-11-25) | Mantener explícito el límite del parser y enviar errores JSON con formato estable. Se consideró usar el manejo predeterminado de Express, que da menos control sobre la respuesta. Los clientes pueden distinguir los errores de lectura, tamaño y validación. |
| ADR-014 | Sesión administrativa opaca y límites compartidos en PostgreSQL | Implementado en #42 (2026-12-01) | PostgreSQL permite revocar la sesión, aplicar vencimientos y compartir contadores entre instancias de Express. Se consideraron JWT y contadores en memoria. La migración aditiva conserva los IDs de administración que usa la auditoría. |
| ADR-015 | Transacciones serializables para cambios administrativos de pago y cancelación | Implementado en #46 y #47 (2026-12-01) | Ambas acciones leen el pedido y su pago con Prisma. Se consideraron bloqueos explícitos de filas. El aislamiento serializable permite revalidar ambos estados al reintentar y confirmar cada cambio con su auditoría. La restricción única existente reserva la referencia incluso durante la gestión del reembolso. |
| ADR-016 | Programación, preparación y despacho mediante acciones administrativas | Implementado en #52 (2026-12-03) | Se evaluó activar la preparación al llegar a la fecha solicitada y se acordó el inicio manual con pago verificado. La fecha futura se exige al programar. Se reutiliza la transacción de ADR-015 para validar cada paso y guardar la auditoría. El despacho requiere una entrega ya registrada. |
| ADR-017 | Franjas de Bolivia con cupo confirmado al registrar | Implementado en #53 (2026-12-03) | La consulta pública y el registro comparten horario, intervalo y anticipación. Se evaluó guardar un contador por franja. Contar los pedidos en la transacción serializable existente permite aprovechar los pedidos previos y libera cupo a partir del estado de cancelación. Un índice por fecha solicitada apoya la consulta por rango. |
| ADR-018 | Fichas editables y WebP del catálogo en PostgreSQL | Implementado para revisión (2026-12-07) | Una tabla de fotos separa los bytes del listado paginado y permite actualizar la ficha y su imagen en la misma transacción. El catálogo inicial se importa desde Diseño. Express publica una URL versionada para cada WebP y protege la edición con la sesión administrativa existente. |
| ADR-019 | Publicidad de Inicio administrada en Express | Implementado para revisión (2026-12-08) | Una tabla aditiva vincula cada banner a una ficha del catálogo. Se reutilizan PostgreSQL, la sesión de administración y la conversión de imágenes a WebP. Se evaluó empaquetar los banners con React. Guardarlos en la base permite editar destino, arte, orden y publicación sin recompilar. El precio impreso opcional condiciona la publicación y el catálogo conserva el precio de compra. |

| ADR-020 | Copia verificada de imágenes de catálogo a Supabase Storage | Preparada para revisión (2026-12-09) | Se conserva el BYTEA y se incorpora una ruta versionada tras verificar el SHA-256 de la copia. Administración solo sustituye los bytes y su referencia después de verificar el archivo nuevo. Si la subida falla, se conserva la versión vigente. Las fotos usan `media-publica` y los banners `media-privada` para mantener los controles de publicación de Express. |
| ADR-021 | Cierre a las 19:00 en Bolivia | Implementado para revisión (#66) | La apertura de referencia sigue a las 11:00. Express limita el cierre a las 19:00 en la consulta y el registro. Se evaluó cambiar solo el valor predeterminado. Limitar también los valores configurados evita ofrecer franjas posteriores cuando una instancia todavía tiene un cierre más tarde. |
| ADR-022 | QR de cobro de monto abierto en Seguimiento | Implementado para revisión (#66) | Express carga la imagen privada configurada y la entrega por el mismo token a pedidos pendientes de pago. Se evaluó empaquetar la imagen en React. Servirla desde Express permite retirarla o cambiarla sin recompilar el frontend y limita el acceso a pedidos que admiten el cobro. |
| ADR-023 | Analítica administrativa de ventas con pago verificado | Implementado en #71 (2026-12-07) | Se evaluó mantener una tabla de resúmenes. Agrupar y paginar en PostgreSQL con Prisma permite reflejar el estado actual del pago y usar los montos históricos de pedidos e ítems con el esquema existente. La respuesta contiene agregados y usa la sesión administrativa del MVP. |
| ADR-024 | Resumen de ventas por fecha de verificación en Bolivia | Implementado para revisión (2026-12-11) | Una ruta administrativa propia compara intervalos calendario equivalentes usando `payments.verified_at`. Prisma lee las ventas en lotes desde una sola instantánea de PostgreSQL y Express reúne las métricas. El resumen procede de todos los pedidos del intervalo y el listado histórico mantiene el contrato paginado del #71. |
| ADR-025 | Visibilidad del aviso de exámenes de Inicio | Implementado para revisión (2026-12-14) | Una fila en PostgreSQL guarda el booleano que comparten los visitantes. Se consideró usar un anuncio del carrusel, cuya publicación depende del catálogo y del precio impreso. El aviso tiene su propia ruta y React conserva su contenido. La escritura reutiliza la sesión y la validación de origen administrativas. |
| ADR-026 | Reseñas de pedidos entregados con aprobación administrativa | Implementado para revisión (2026-12-15) | El token privado permite enviar una reseña por pedido entregado. PostgreSQL conserva el primer envío y Express publica la calificación y el comentario solo después de la aprobación de administración. La publicación inmediata se descartó para poder revisar comentarios que contengan datos personales. |

### Estado real del repositorio conocido (último árbol compartido)
- `frontend/`: plantilla React/Vite con `App.jsx`, CSS, `package.json`.
- `backend/`: Express inicial con `src/index.js`, `package.json`.
- `pnpm-workspace.yaml` y lockfile raíz; en el árbol también se veían lockfiles secundarios en frontend/backend.
- `ml/`, `docs/`, `design-source/` creados; no se verificaron contenidos actuales.
- Se desconoce si AGENTS/skills anteriores ya fueron integrados o qué ramas/PR existen. **Codex debe inspeccionar antes de modificar.**

### Procedimiento de cambios
Añadir nueva entrada ADR si cambia pago, horario, estados, base de datos, API o seguridad. Registrar decisión, fecha, razón, alternativas e impacto; no modificar unilateralmente el MVP desde un chat especializado.
