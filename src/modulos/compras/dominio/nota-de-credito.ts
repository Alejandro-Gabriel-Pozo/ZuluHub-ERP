import {
  camposDeHuellaDelIvaImpreso,
  leerIvaImpreso,
  type EntradaDeIvaImpreso,
} from "./iva-impreso";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  claseDeTipoDeComprobante,
  esNumeroDeComprobanteValido,
  esPuntoDeVentaValido,
  esTipoDeComprobanteDeProveedor,
  type TipoDeComprobanteDeProveedor,
} from "./comprobante";
import { esFechaCivil } from "./factura";
import { huellaDeComando } from "./huella";
import { leerMotivoDeCondicion } from "./condicion-del-periodo";
import { leerMotivoDeLaDiferencia } from "./diferencia-del-total";
import { leerPeriodo } from "./periodo";
import { leerConfirmaciones, type ConfirmacionesDeCarga } from "./confirmaciones-de-carga";

/**
 * La nota del proveedor (N4, E9 §3.8; decisión del dueño 16/11/2026). La de crédito corrige UNA factura, SIN líneas: no se concilia y no toca stock; la de débito (NOTAS-1) suma a lo que se debe, con una factura vinculada o
 * sin ninguna. Se cargan por sus importes por alícuota (lo que dice el papel), positivos: la clase de la nota le da el sentido (ADR-006). Pura: sin reloj ni azar.
 */
export const MAXIMO_DE_IMPORTES_DE_UNA_NOTA = 99;

export type ImporteDeNota = Readonly<{
  /** Una de las ocho; `null` en una B o C (no discriminan IVA) y obligatoria en una A (lo comprueba `calcularComprobante`). */
  alicuota: string | null;
  /** Texto decimal, mayor que cero. */
  neto: string;
}>;

export type NotaPedida = Readonly<{
  tipo: TipoDeComprobanteDeProveedor;
  puntoDeVenta: number;
  numero: number;
  /** Fecha civil `YYYY-MM-DD` impresa en la nota. */
  fecha: string;
  importes: readonly ImporteDeNota[];
  totalSegunNota: string;
  /** El mes de IVA elegido (`AAAA-MM-01`); ausente = el mes de la fecha de la nota. Solo lo trae lo que informó la persona. */
  periodo?: string;
  /** El motivo del cambio de condición de IVA (COM-03b); solo si la persona lo informó. */
  motivoDeCondicionDistinta?: string;
  /** El motivo de la diferencia con el total del papel (COM-02); solo si la persona lo informó. */
  motivoDeLaDiferencia?: string;
  /** El IVA tal como está impreso, por alícuota; solo si la persona lo escribió. */
  ivaImpreso?: EntradaDeIvaImpreso;
  /** Lo que la persona confirmó tras un aviso; no entra en la huella. */
  confirmado?: ConfirmacionesDeCarga;
}>;

export type ErrorDeNota =
  | "IVA_IMPRESO_INVALIDO"
  | "TIPO_DE_COMPROBANTE_INVALIDO"
  | "PUNTO_DE_VENTA_INVALIDO"
  | "NUMERO_DE_COMPROBANTE_INVALIDO"
  | "FECHA_INVALIDA"
  | "MONEDA_NO_SOPORTADA"
  | "LINEAS_REQUERIDAS"
  | "RENGLONES_INVALIDOS"
  | "TOTAL_INVALIDO"
  | "PERIODO_INVALIDO"
  | "MOTIVO_REQUERIDO";

const comoRegistro = (valor: unknown): Record<string, unknown> =>
  // Stryker disable next-line ConditionalExpression: un texto o un número como «registro» no tiene ninguno de los campos y cae en la misma validación de abajo
  typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};

export type ClaseDeNota = "NOTA_DE_CREDITO" | "NOTA_DE_DEBITO";

/**
 * Lee lo que la persona carga de la nota: tipo (solo el de la clase pedida), punto de venta y número en los rangos de ARCA, fecha civil, moneda (solo pesos), los importes por alícuota
 * (no vacíos, con tope) y el total que dice el papel. Las cuentas y que la letra discrimine o no el IVA las hace `calcularComprobante`.
 */
export function leerNota(valor: unknown, clase: ClaseDeNota): Resultado<NotaPedida, ErrorDeNota> {
  const n = comoRegistro(valor);
  const tipo = n["tipo"];
  // `includes` compara con `===`: lo que no es un texto de la lista no pasa, sin mirar el tipo antes.
  if (
    !esTipoDeComprobanteDeProveedor(tipo as string) ||
    claseDeTipoDeComprobante(tipo as TipoDeComprobanteDeProveedor) !== clase
  ) {
    return err("TIPO_DE_COMPROBANTE_INVALIDO");
  }
  // `Number.isInteger` ya rechaza todo lo que no es un número entero: no hace falta mirar el tipo antes.
  if (!esPuntoDeVentaValido(n["puntoDeVenta"] as number)) return err("PUNTO_DE_VENTA_INVALIDO");
  if (!esNumeroDeComprobanteValido(n["numero"] as number)) {
    return err("NUMERO_DE_COMPROBANTE_INVALIDO");
  }
  if (!esFechaCivil(n["fecha"])) return err("FECHA_INVALIDA");
  const moneda = n["moneda"];
  if (moneda !== undefined && moneda !== "ARS") return err("MONEDA_NO_SOPORTADA");
  const crudos = n["importes"];
  if (!Array.isArray(crudos) || crudos.length === 0) return err("LINEAS_REQUERIDAS");
  if (crudos.length > MAXIMO_DE_IMPORTES_DE_UNA_NOTA) return err("RENGLONES_INVALIDOS");
  const importes: ImporteDeNota[] = [];
  for (const crudo of crudos as unknown[]) {
    const i = comoRegistro(crudo);
    const alicuota = i["alicuota"] ?? null;
    if (typeof i["neto"] !== "string" || (alicuota !== null && typeof alicuota !== "string")) {
      return err("RENGLONES_INVALIDOS");
    }
    importes.push({ alicuota, neto: i["neto"] });
  }
  if (typeof n["totalSegunNota"] !== "string") return err("TOTAL_INVALIDO");
  const periodo = leerPeriodo(n["periodo"]);
  if (periodo === undefined) return err("PERIODO_INVALIDO");
  const motivo = leerMotivoDeCondicion(n["motivoDeCondicionDistinta"]);
  if (motivo === undefined) return err("MOTIVO_REQUERIDO");
  const motivoDif = leerMotivoDeLaDiferencia(n["motivoDeLaDiferencia"]);
  if (motivoDif === undefined) return err("MOTIVO_REQUERIDO");
  const ivaImpreso = leerIvaImpreso(n["ivaImpreso"]);
  if (ivaImpreso === undefined) return err("IVA_IMPRESO_INVALIDO");
  const confirmado = leerConfirmaciones(n["confirmado"]);
  if (confirmado === undefined) return err("RENGLONES_INVALIDOS");
  return ok({
    tipo: tipo as TipoDeComprobanteDeProveedor,
    puntoDeVenta: n["puntoDeVenta"] as number,
    numero: n["numero"] as number,
    fecha: n["fecha"],
    importes,
    totalSegunNota: n["totalSegunNota"],
    ...(periodo === null ? {} : { periodo }),
    ...(motivo === null ? {} : { motivoDeCondicionDistinta: motivo }),
    ...(motivoDif === null ? {} : { motivoDeLaDiferencia: motivoDif }),
    ...(ivaImpreso === null ? {} : { ivaImpreso }),
    ...(confirmado === null ? {} : { confirmado }),
  });
}

export const leerNotaDeCredito = (valor: unknown): Resultado<NotaPedida, ErrorDeNota> =>
  leerNota(valor, "NOTA_DE_CREDITO");
export const leerNotaDeDebito = (valor: unknown): Resultado<NotaPedida, ErrorDeNota> =>
  leerNota(valor, "NOTA_DE_DEBITO");

/** La huella del pedido de cargar la nota: la factura que corrige o vincula (`null` en una nota de débito suelta) y todo el contenido; los importes se ordenan antes de hashear (los mismos importes en otro orden son el mismo pedido). */
export function huellaDeLaNota(
  clase: ClaseDeNota,
  proveedorId: string,
  facturaId: string | null,
  nota: NotaPedida,
  /** Las devoluciones que cubre (0221), ya ordenadas; entran solo si hay alguna (las claves ya usadas siguen dando la misma huella). */
  devoluciones: readonly string[] = [],
): string {
  return huellaDeComando(
    clase === "NOTA_DE_CREDITO" ? "cargar_nota_de_credito" : "cargar_nota_de_debito",
    [
      proveedorId,
      facturaId ?? "",
      nota.tipo,
      nota.puntoDeVenta,
      nota.numero,
      nota.fecha,
      nota.totalSegunNota,
      // El período entra SOLO si la persona lo informó: las claves ya usadas siguen dando la misma huella.
      ...(nota.periodo === undefined ? [] : [nota.periodo]),
      ...(nota.motivoDeCondicionDistinta === undefined
        ? []
        : [`motivo-de-condicion:${nota.motivoDeCondicionDistinta}`]),
      ...(nota.motivoDeLaDiferencia === undefined
        ? []
        : [`motivo-de-diferencia:${nota.motivoDeLaDiferencia}`]),
      ...camposDeHuellaDelIvaImpreso(nota.ivaImpreso),
      // Qué devoluciones cubre: con la misma clave y otros tildes es OTRO pedido (0221).
      ...devoluciones.map((d) => `devolucion:${d}`),
    ],
    nota.importes.map((i) => [i.alicuota, i.neto]),
  );
}

/** La huella de la nota de crédito (la misma de siempre: lo ya cargado sigue siendo repetible). */
export const huellaDeLaNotaDeCredito = (
  proveedorId: string,
  facturaId: string,
  nota: NotaPedida,
): string => huellaDeLaNota("NOTA_DE_CREDITO", proveedorId, facturaId, nota);
