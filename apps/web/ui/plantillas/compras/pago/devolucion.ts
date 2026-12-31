import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";

/** El rechazo de anular un pago; con `devolucion`, la hoja pide en qué caja abierta entra el efectivo (la caja de ese pago ya cerró). */
export type RechazoDeAnular = Readonly<{
  estado: "ERROR";
  error: ErrorPublico;
  devolucion?: Readonly<{
    efectivo: string;
    sucursal: string;
    laElegidaNoSirve: boolean;
    cajas: readonly Readonly<{ cajaId: string; nombre: string }>[];
  }>;
}>;
