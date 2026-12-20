// Ganancia = 30% de las ventas (19/12/2026, pedido explicito): los productos de Cruji todavia no
// tienen costo cargado. Las ventas ya vienen sin el envio, que es plata del repartidor.
export const PROFIT_RATE = 0.3;
export const profitOf = (sales: number) => Math.round(sales * PROFIT_RATE);
