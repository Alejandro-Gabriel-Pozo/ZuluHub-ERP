import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Cobrar a cuenta» (prefijo `cuenta_corriente.cobro_a_cuenta.`, T1b-2a; inventario de la maqueta T1b-2). El orquestador aceptó título, reparto, pendiente y registrado por la
 * delegación de la fila 173 (`DEC-CCL-016`). «Se imputa» y «Queda a favor del cliente» van al dueño: quedan SIN fuente hasta su respuesta (el pull request no se marca listo sin ella). Lo demás de la
 * pantalla reutiliza claves que ya existían (saldo, crédito disponible, saldo a favor, medio, importe, agregar otro medio, caja, vencía el, ticket, movimiento, cobrar, ver la cuenta, cancelar).
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-CCL-016" };
const DE: UsoDeTexto = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-cobranza-a-cuenta.ts",
  nombre: "textosDeCobranzaACuenta",
};
const aceptado = (porDefecto: string) =>
  ({ porDefecto, usos: [DE] as const, fuente: FUENTE }) as const;
const pendienteDelDueno = (porDefecto: string) => ({ porDefecto, usos: [DE] as const }) as const;

export const TEXTOS_DE_COBRANZA_A_CUENTA = {
  "cuenta_corriente.cobro_a_cuenta.titulo": {
    porDefecto: "Cobrar a cuenta",
    usos: [
      DE,
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-cuenta-corriente.ts",
        nombre: "textosDeCuentaCorriente",
      },
    ] as const,
    fuente: FUENTE,
  },
  "cuenta_corriente.cobro_a_cuenta.reparto": aceptado("Cómo se reparte"),
  "cuenta_corriente.cobro_a_cuenta.pendiente": aceptado("Pendiente"),
  "cuenta_corriente.cobro_a_cuenta.registrado": aceptado("Cobro registrado"),
  // El origen de los movimientos de un cobro a cuenta en el estado de cuenta de la ficha (inventario T1b-2, «Como "Cobro del ticket {n}", aprobado»).
  "cuenta_corriente.movimiento.origen_cobro_a_cuenta": {
    porDefecto: "Cobro a cuenta del {fecha}",
    marcadores: ["fecha"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cuenta-corriente/modelo-de-cuenta-corriente.ts",
        nombre: "armarLaFichaDeLaCuenta",
      },
    ] as const,
    fuente: FUENTE,
  },
  "cuenta_corriente.cobro_a_cuenta.se_imputa": pendienteDelDueno("Se imputa"),
  "cuenta_corriente.cobro_a_cuenta.queda_a_favor": pendienteDelDueno("Queda a favor del cliente"),
} as const;
