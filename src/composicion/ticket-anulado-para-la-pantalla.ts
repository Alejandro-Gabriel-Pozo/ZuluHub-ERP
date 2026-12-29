/** Lo que la pantalla recibe al anular un ticket (`anularElTicket`, en `cobrar-web.ts`; en su archivo para que aquel no pase de 400 líneas). */
export type Importe = Readonly<{ moneda: string; monto: string }>;

export type TicketAnuladoParaLaPantalla = Readonly<{
  ticketId: string;
  numero: number;
  estado: "ANULADO";
  numeroDeCorreccion: number;
  /** Lo que el servidor devolvió en caja al anular un ticket cobrado (por medio); `null` si el ticket no estaba cobrado. */
  devolucion: Readonly<{
    devolucionId: string | null;
    total: Importe;
    lineas: readonly Readonly<{
      medioDePagoId: string;
      cuentaDeCobroId: string | null;
      importe: Importe;
    }>[];
  }> | null;
  yaExistia: boolean;
  /** Productos ocultos que recibieron el stock devuelto (DEC-STK-035); ausente si ninguno. */
  productosOcultos?: readonly string[] | undefined;
}>;
