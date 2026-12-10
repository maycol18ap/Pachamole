# QR de cobro en Seguimiento

- Mostrar el QR estático de monto abierto que Pachamole entregó para los pedidos registrados con el pago pendiente. El cliente introduce en su banco el total de productos devuelto por Express.
- El seguimiento ya autoriza por token y entrega el total y los estados. El archivo original está en el directorio privado local del backend. Express debe reconocer el contenido JPEG o PNG y servir una copia PNG desde la ruta del pedido.
- Agregar una indicación opcional de disponibilidad al GET de seguimiento y una ruta de imagen con la misma autorización. Documentar la variable de ruta privada. El importe, la carga de comprobantes y la verificación manual conservan sus contratos.
- Verificar en Express la imagen válida, los tokens inválidos, el archivo ausente y el estado en revisión. Comprobar en el navegador el total al lado del QR y su desaparición después de adjuntar un comprobante.
- Para retirar el QR, elimina la configuración del servidor y reinícialo. El seguimiento volverá a mostrar el aviso de QR pendiente y conservará los pedidos y comprobantes.
