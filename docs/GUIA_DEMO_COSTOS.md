# Guía de demostración de costos de producción

Abre `http://localhost:5173/#/admin/costos` e inicia sesión. El selector indica **Con ficha** para productos que ya tienen una versión guardada y **Sin ficha** para los que puedes configurar desde cero.

Las fichas iniciales corresponden a Quesadillas, Burrito Loco, Nachos Pacha, El Originario, Guacamole y Crema Agria. Cada una representa una tanda de 30 porciones. Pico de gallo queda como referencia en el libro privado.

Si los servidores están apagados, abre dos terminales en el repositorio. Ejecuta `pnpm --dir backend dev` en una y `pnpm --dir frontend dev` en la otra. Si el panel ya responde, úsalo directamente.

## Cómo llenar una ficha

| Campo | Qué escribir | Ejemplo |
| --- | --- | --- |
| Nombre de ficha | El nombre con el que reconoces la receta. | Quesadilla de práctica |
| Código | Una referencia corta para identificarla. | PRAC-01 |
| Porciones | Cuántas unidades de venta rinde la tanda completa. | 10 |
| Ingrediente | El nombre del insumo. | Queso |
| Cantidad | Lo que usas en toda la tanda. | 0.5 |
| Unidad | La misma unidad que usaste para la cantidad y el costo unitario. | kg |
| Costo unitario | El precio por una unidad del insumo. | 40 Bs por kg |
| Rendimiento | El porcentaje aprovechable. Si compras 1 kg y aprovechas 800 g, escribe 80. | 100 |
| Modo | **Calculado** usa cantidad, costo unitario y rendimiento. **Manual** usa el importe fijo de la fila. | Calculado |
| Costo manual | El costo completo de esa fila para la tanda. Este campo se habilita al elegir **Manual**. | 2 Bs |
| Incluir | Marca la casilla para sumar la fila a materia prima. | Sí |

### Ejemplo ficticio de una tanda de 10 porciones

| Ingrediente | Cantidad | Unidad | Costo unitario (Bs) | Rendimiento (%) | Modo | Costo manual (Bs) | Incluir |
| --- | ---: | --- | ---: | ---: | --- | ---: | --- |
| Tortilla | 10 | und | 1.20 | 100 | Calculado | — | Sí |
| Queso | 0.5 | kg | 40 | 100 | Calculado | — | Sí |
| Aceite | 0.05 | L | 30 | 100 | Manual | 2.00 | Sí |
| Caja | 10 | und | 0.50 | 100 | Calculado | — | No |

El aceite aporta Bs 2 a la tanda porque su modo es **Manual**. La caja muestra Bs 5 en su fila y queda fuera de la suma de materia prima porque su casilla está desmarcada.

| Parámetro | Escribe | Para qué se usa |
| --- | ---: | --- |
| Margen de variación | 10 | Agrega un margen sobre materia prima. |
| Proporción base de costo variable | 35 | Sirve como referencia para mano de obra, gastos generales y el precio sugerido por costo variable. |
| Proporción de mano de obra | 30 | Calcula el costo de trabajo de preparación. |
| Proporción CIS | 20 | Calcula los gastos generales de la tanda. |
| Proporción de costo total óptimo | 85 | Calcula el precio sugerido a partir del costo total por porción. |
| Factor de precio con IVA | 1.1494 | Multiplica el precio potencial sin IVA según el ejercicio. |
| Factor de venta neta | 87 | Calcula la venta neta a partir del precio facturado. |
| Proporción de IVA cobrado | 13 | Calcula el IVA por ración a partir del precio de carta. |
| Precio facturado | 14 | Monto manual que se usa para la venta neta del ejercicio. |
| Precio de carta | 14 | Monto manual que se usa para el IVA por ración del ejercicio. |
| Precio final de venta | 14 | Monto final que decides registrar en la ficha. |

En un campo con `%`, escribe `35` para representar 35 %. El campo **Factor de precio con IVA** recibe el multiplicador completo. Los precios de la ficha pertenecen al ejercicio de costos. El precio público que aparece arriba corresponde al catálogo.

### Resultados para comprobar en vivo

| Resultado | Qué esperar en el ejemplo |
| --- | ---: |
| Materia prima | Bs 34.00 |
| Margen de variación | Bs 3.40 |
| Costo de preparación | Bs 37.40 |
| Costo total | Bs 90.83 |
| Costo variable por porción | Bs 3.74 |
| Costo total por porción | Bs 9.08 |

Prueba cambiar **Porciones** de 10 a 20. El costo de la tanda sigue en Bs 90.83 y el costo total por porción pasa a Bs 4.54. Si quieres modelar una tanda con más ingredientes, modifica también las cantidades de cada fila.

## Guion de tres minutos para la licenciada

1. **Abrir una receta.** Selecciona **Quesadillas** y señala las porciones, el precio público y los ingredientes de la ficha original.
2. **Mostrar el recálculo.** Cambia las porciones de 30 a 60 y compara el costo total por porción. Vuelve a 30 o recarga la página para recuperar los valores guardados.
3. **Explicar una excepción del Excel.** Abre **Burrito Loco** y muestra la fila de choclo con **Incluir** desmarcado. En **Quesadillas**, muestra el aceite en modo **Manual**.
4. **Mostrar la evidencia.** Abre **Historial de versiones** y señala la fecha y el administrador de la primera versión. Pulsa **Descargar Excel guardado** y abre el archivo. Para mostrar dos versiones, usa una base de demostración donde puedas guardar una edición de práctica.
5. **Cerrar con pedidos.** En **Pedidos → Consultar costos estimados**, muestra que un pedido nuevo conserva los costos vigentes al registrarse. Un pedido previo a la carga puede aparecer sin estimación. Si solo algunas líneas tienen ficha, aparece un subtotal parcial.

Frase para explicar el alcance

> La ficha calcula el costo estimado de producir una tanda y su costo por porción. Cada pedido nuevo referencia la versión que estaba vigente al registrarse, así podemos consultar la estimación histórica después de editar la receta.
