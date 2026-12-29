import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Cobrar a cuenta» (prefijo `cuenta_corriente.cobro_a_cuenta.`, T1b-2a; inventario de la maqueta T1b-2). El orquestador aceptó título, reparto, pendiente y registrado por la
 * delegación de la fila 173 (`DEC-CCL-016`). «Se imputa» y «Queda a favor del cliente» los dejó como los propuso la sesión el dueño (16/12/2026, `DEC-CCL-019`). Lo demás de la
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
const delDueno = (porDefecto: string) =>
  ({ porDefecto, usos: [DE] as const, fuente: { decision: "DEC-CCL-019" } }) as const;

/** T1b-2b: los textos de «Aplicar saldo a favor» y «Anular cobranza a cuenta» los resuelve su propio archivo. */
const DE_SALDO: UsoDeTexto = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-saldo-a-favor.ts",
  nombre: "textosDeSaldoAFavor",
};
const deSaldo = (porDefecto: string) =>
  ({ porDefecto, usos: [DE_SALDO] as const, fuente: FUENTE }) as const;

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
  "cuenta_corriente.saldo_a_favor.aplicar_titulo": {
    porDefecto: "Aplicar saldo a favor",
    usos: [
      DE_SALDO,
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-cuenta-corriente.ts",
        nombre: "textosDeCuentaCorriente",
      },
    ] as const,
    fuente: FUENTE,
  },
  "cuenta_corriente.saldo_a_favor.deuda": deSaldo("Deuda a la que se aplica"),
  "cuenta_corriente.saldo_a_favor.importe": deSaldo("Importe a aplicar"),
  "cuenta_corriente.saldo_a_favor.aplicar": deSaldo("Aplicar"),
  "cuenta_corriente.saldo_a_favor.tope": {
    porDefecto: "No podés aplicar más que el saldo a favor: {importe}.",
    marcadores: ["importe"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-saldo-a-favor.ts",
        nombre: "topeDelSaldoAFavor",
      },
    ] as const,
    fuente: { decision: "DEC-CCL-053" },
  },
  "cuenta_corriente.saldo_a_favor.deshacer": deSaldo("Deshacer"),
  "cuenta_corriente.movimiento.saldo_a_favor_aplicado": deSaldo("Saldo a favor aplicado"),
  "cuenta_corriente.cobro_a_cuenta.anular_titulo": deSaldo("Anular cobranza a cuenta"),
  "cuenta_corriente.cobro_a_cuenta.motivo": deSaldo("Motivo de la anulación (obligatorio)"),
  "cuenta_corriente.cobro_a_cuenta.anular": {
    porDefecto: "Anular cobranza",
    usos: [
      DE_SALDO,
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-cuenta-corriente.ts",
        nombre: "textosDeCuentaCorriente",
      },
    ] as const,
    fuente: FUENTE,
  },
  "cuenta_corriente.cobro_a_cuenta.se_imputa": delDueno("Se imputa"),
  "cuenta_corriente.cobro_a_cuenta.queda_a_favor": delDueno("Queda a favor del cliente"),
} as const;
