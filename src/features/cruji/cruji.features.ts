// Interruptores de funciones (19/11/2026).
// Cuenta corriente: OCULTA por ahora a pedido del cliente (no la usan). No se
// borro nada: la pestaña, el pago "Cta. corriente" y el backend siguen en el
// codigo. Para volver a mostrarla, poner true.
export const ACCOUNTS_ENABLED = true; // Cruji: cuenta corriente / crédito activa (10/12/2026)

// Impresion (11/12/2026): OCULTA por ahora; Cruji se muestra al cliente sin impresora,
// "Guardar" solo guarda el pedido. No se borro nada: el codigo de QZ/tickets sigue.
// Para volver a mostrarla, poner true.
export const PRINTING_ENABLED = true; // 17/12/2026: se vuelve a activar (Ingresar pedido imprime ticket + comanda)

// Modo simple (17/12/2026): para mostrarle Cruji al cliente. Solo 2 pestañas (Nuevo pedido y
// Pedidos); en Pedidos cada pedido tiene un boton de estado (En preparacion > Enviado > Entregado)
// y no hay repartidores, caja ni panel. No se borro nada: para volver a lo completo, poner false.
export const SIMPLE_MODE = true;

// Delivery (18/12/2026): se activa de a poco sobre el modo simple. Pestañas Deliveries y Mes, elegir
// repartidor al mandar un pedido (Pedidos) y cierre de caja con el detalle por repartidor.
// Para volver al modo simple puro, poner false.
export const DELIVERY_ENABLED = true;

// Costo adicional (18/12/2026, pedido explicito): OCULTO. El boton "+ Costo adicional" del pedido no se
// muestra. No se borro nada: para volver a mostrarlo, poner true.
export const EXTRA_COST_ENABLED = false;

// Candado de la ganancia (19/12/2026, pedido explicito): APAGADO, la ganancia se ve directo en Pedidos.
// Para volver a pedir doble clic y clave, poner true.
export const PROFIT_LOCK_ENABLED = false;
