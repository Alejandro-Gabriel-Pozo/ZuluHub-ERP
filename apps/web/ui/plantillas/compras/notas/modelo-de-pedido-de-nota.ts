import {
  alicuotasConIva,
  IVA_IMPRESO_VACIO,
  ivaImpresoParaElServidor,
  type IvaImpresoEscrito,
} from "../modelo-de-iva-impreso";
import { periodoParaElServidor } from "../modelo-de-periodo";
import {
  MOTIVO_VACIO,
  huellaDelContenido,
  motivoQueSale,
  type MotivoEscrito,
} from "../modelo-del-motivo-de-la-diferencia";
import { ALICUOTAS_PARA_ELEGIR } from "../nueva/modelo-de-factura";

/**
 * El pedido de «Guardar» de «Cargar una nota del proveedor» (NOTAS-2c-1): lo que se escribe en el formulario y lo que sale hacia el servidor. Puro: sin React ni servidor y SIN ninguna cuenta (ni el IVA, ni el total, ni el tope de
 * lo acreditable: los valida el servidor). Dinero siempre como TEXTO decimal tal cual se escribió, nunca `number`. `null` mientras falta algo (el botón queda apagado). Va aparte del modelo de la pantalla porque arma lo que se
 * manda al servidor con importes: la mutación lo exige a su nivel (`arquitectura/mutacion/web-notas-del-proveedor.json`).
 */
export const ALICUOTAS_DE_LA_NOTA = ALICUOTAS_PARA_ELEGIR;

/** Solo una nota A discrimina IVA: lleva la alícuota de cada importe. Una B o C va sin alícuota (el servidor rechaza una alícuota en una B o C y la falta en una A). La letra es la última del tipo. */
export const discriminaIvaLaNota = (tipo: string): boolean => tipo.endsWith("_A");

type ImporteEscrito = Readonly<{ id: number; alicuota: string; neto: string }>;

export type NotaEscrita = Readonly<{
  tipo: string;
  puntoDeVenta: string;
  numero: string;
  fecha: string;
  /** El mes de IVA (una fecha `AAAA-MM-01`, o vacío = el mes de la fecha) y si la persona lo tocó a mano (`PeriodoEscrito`). */
  periodo: string;
  periodoTocado: boolean;
  importes: readonly ImporteEscrito[];
  totalSegunNota: string;
  /** El motivo de la diferencia con el total del papel (COM-02b): la nota no cotiza, así que el campo aparece cuando el servidor lo pide al guardar. */
  motivo: MotivoEscrito;
  /** El IVA tal como está impreso, si la persona lo escribe (A-68). */
  ivaImpreso: IvaImpresoEscrito;
}>;

/**
 * La nota nueva: la alícuota que propone es la de la factura que corrige (el dato lo lee el servidor) y se puede cambiar. Con varias alícuotas en la factura, o ninguna, arranca «sin elegir»: no se adivina.
 */
export function notaVacia(alicuotasDeLaFactura: readonly string[]): NotaEscrita {
  const [unica, ...otras] = alicuotasDeLaFactura;
  return {
    tipo: "",
    puntoDeVenta: "",
    numero: "",
    fecha: "",
    periodo: "",
    periodoTocado: false,
    importes: [{ id: 1, alicuota: otras.length === 0 ? (unica ?? "") : "", neto: "" }],
    totalSegunNota: "",
    motivo: MOTIVO_VACIO,
    ivaImpreso: IVA_IMPRESO_VACIO,
  };
}

/** Las alícuotas con IVA de los importes de la nota; una B o C no discrimina. */
export const alicuotasDeLaNota = (nota: NotaEscrita): readonly string[] =>
  discriminaIvaLaNota(nota.tipo) ? alicuotasConIva(nota.importes.map((i) => i.alicuota)) : [];

/** La huella de lo que entra en la cuenta de la nota (tipo, importes y total): con otro contenido el motivo de la diferencia ya no vale. */
export const huellaDeLaNota = (nota: NotaEscrita): string =>
  huellaDelContenido({
    tipo: nota.tipo,
    importes: nota.importes.map((i) => ({ alicuota: i.alicuota, neto: i.neto })),
    totalSegunNota: nota.totalSegunNota,
  });

/** Lo que sale a «Guardar»: la factura que corrige (viene de la ruta) y la nota tal cual se escribió, con los importes como TEXTO. `null` mientras falta algo (el botón queda apagado); las cuentas, el tope y el tipo de la clase los valida el servidor. */
export type PedidoDeNota = Readonly<{
  facturaId: string;
  /** Las devoluciones que cubre; solo si se tildó alguna. */
  devoluciones?: readonly string[];
  nota: Readonly<{
    tipo: string;
    puntoDeVenta: string;
    numero: string;
    fecha: string;
    /** `AAAA-MM`, o `null` (= el mes de la fecha de la nota). */
    periodo: string | null;
    importes: readonly Readonly<{ alicuota: string | null; neto: string }>[];
    totalSegunNota: string;
    /** Solo cuando el servidor ya lo pidió para este contenido y la persona lo escribió. */
    motivoDeLaDiferencia?: string;
    ivaImpreso?: ReturnType<typeof ivaImpresoParaElServidor>["ivaImpreso"];
  }>;
}>;

export function armarElPedidoDeNota(
  facturaId: string,
  nota: NotaEscrita,
  devoluciones: readonly string[] = [],
): PedidoDeNota | null {
  if (
    nota.tipo === "" ||
    nota.puntoDeVenta === "" ||
    nota.numero === "" ||
    nota.fecha === "" ||
    nota.totalSegunNota === "" ||
    nota.importes.length === 0 ||
    nota.importes.some(
      (i) => i.neto === "" || (discriminaIvaLaNota(nota.tipo) && i.alicuota === ""),
    )
  ) {
    return null;
  }
  // La nota no cotiza: el motivo sale solo si el servidor ya lo pidió para este contenido (`pedidoPorElServidor`).
  const motivo = motivoQueSale(nota.motivo, huellaDeLaNota(nota), null);
  return {
    facturaId,
    ...(devoluciones.length === 0 ? {} : { devoluciones }),
    nota: {
      tipo: nota.tipo,
      puntoDeVenta: nota.puntoDeVenta,
      numero: nota.numero,
      fecha: nota.fecha,
      periodo: periodoParaElServidor(nota.periodo),
      importes: nota.importes.map((i) => ({
        alicuota: discriminaIvaLaNota(nota.tipo) ? i.alicuota : null,
        neto: i.neto,
      })),
      totalSegunNota: nota.totalSegunNota,
      ...ivaImpresoParaElServidor(nota.ivaImpreso, alicuotasDeLaNota(nota)),
      ...(motivo === null ? {} : { motivoDeLaDiferencia: motivo }),
    },
  };
}
