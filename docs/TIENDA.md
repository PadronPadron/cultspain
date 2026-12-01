# Tienda CULT SPAIN

La tienda pública está en `/tienda` y su administración en `/admin-shop`. Salón y tienda comparten el directorio de proveedores, pero mantienen clientes, pedidos, ingresos y gastos separados. Beauty LAB conserva su base y acceso independientes.

El pago online está desactivado. La web recibe solicitudes de productos, con recogida o envío a España. El precio de venta puede quedar pendiente de confirmar; el coste de compra nunca se incluye en la API pública. Las fotos subidas se guardan en R2. Las fotografías del catálogo son locales y no enlazan al distribuidor.

## Uso

- **Productos:** editar datos, proveedor, fotos y publicación. Doble clic en el precio de venta para modificarlo; en pantallas táctiles, un toque. El coste de compra se cambia desde una entrada con referencia de factura.
- **Almacén:** filas compactas; al pulsar una se muestran referencias, stock, coste de compra, precio de venta y movimientos. `+ Entrada` suma unidades y guarda la factura o su número. `Inventario` establece un saldo contado, siempre con motivo e historial.
- **Pedidos:** solicitudes de la web y ventas manuales en el salón. Registrar un cobro descuenta unidades y genera un único ingreso en Finanzas de tienda, en una operación atómica. Sin stock confirmado suficiente no se puede registrar una venta. Cambiar el estado de entrega no crea otro ingreso ni otra salida. Una devolución física se registra mediante el inventario con su motivo; cancelar un pedido no afirma por sí solo que la mercancía haya vuelto.
- **Clientes:** tabla con ficha e historial de compras; los pedidos sin cobrar se distinguen de las compras pagadas.
- **Proveedores:** los mismos contactos y datos fiscales que en el salón. Cambiar su ficha se refleja en ambas áreas.
- **Pedido al proveedor:** seleccionar proveedor y sus productos, cantidades y observaciones. Los borradores quedan en `Pedidos a proveedores`, dentro de Almacén. Se pueden copiar como texto o imprimir/guardar en PDF. No se envían automáticamente y no son facturas fiscales. Prepararlos no modifica stock ni finanzas.

`Trasladar materiales` mueve los productos seleccionados al catálogo de tienda y archiva las entradas de materiales, conservando referencias anteriores de gastos. Los importes de materiales se interpretan como costes de compra privados. No se inventan precios de venta ni cantidades. El inventario de prueba de una unidad por producto se registra solo por instrucción de la propietaria.

## Datos y despliegue

Las tablas de tienda se crean mediante migraciones aditivas 0007–0009 y 0011. El inicializador runtime comprueba las tablas y la columna opcional de proveedor, por lo que no requiere ampliar las credenciales de despliegue. Los controles de revisión impiden escrituras desactualizadas y ventas duplicadas; el libro de movimientos conserva fecha, unidades, saldo, actor, pedido y justificante.

El catálogo del salón se guarda en `salon_services` (0010), con archivo recuperable. Las reservas admiten varios identificadores unidos por `|`; las reservas antiguas de un servicio conservan su formato. La duración pública es la suma actual del catálogo; la propietaria puede fijar cualquier duración entera positiva. Editar el catálogo no cambia la duración acordada de citas anteriores. Las citas completadas se pueden mover y cambiar de estado sin alterar ingresos ya registrados.
