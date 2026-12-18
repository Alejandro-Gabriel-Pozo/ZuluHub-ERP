import { sql, type Kysely } from "kysely";
import type { Importe } from "../../../primitivas/dinero/importe";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { moneda } from "../../../primitivas/dinero/moneda";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { ZONA_DE_ARGENTINA } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { TipoDeComprobante } from "../dominio/comprobante-emitido";
import { AMBIENTES, type Ambiente } from "../dominio/comprobante-nuevo";
import {
  ESTADOS_DE_COMPROBANTE_ARCA,
  type EstadoDeComprobanteArca,
} from "../dominio/estados-de-comprobante";
import { comprobanteId, type ComprobanteId } from "../dominio/identificadores";
import type { DocumentoDelReceptor } from "../dominio/receptor";
import { deLaLista, tipoDeComprobanteDeLaBase } from "./ayudas-de-repositorio";
import { documentoDelReceptorDeLaBase } from "./documento-del-receptor";
import type { FiscalDb } from "./tablas";

/**
 * Cómo se lee una fila del listado de comprobantes (la fecha del listado, el `creado_en` con sus microsegundos y el paso de la fila cruda de la base a `FilaDeListado`): lo comparten el listado de una
 * sucursal y el de un cliente (`lecturas-de-comprobantes.ts`), así que vive en un solo lugar. Solo lee: ninguna escritura. Se movió tal cual de `lecturas-de-comprobantes.ts`, que llegó al tope de tamaño.
 */

/** La clave de paginación: el `creado_en` de la última fila vista (con microsegundos) y su `id`. */
export type ClaveDeListado = Readonly<{ creadoEn: string; id: ComprobanteId }>;

/** Un comprobante como lo muestra una fila del listado. */
export type FilaDeListado = Readonly<{
  id: ComprobanteId;
  tipo: TipoDeComprobante;
  puntoDeVentaNumero: number;
  /** Solo un `AUTORIZADO` tiene número. */
  numero: bigint | null;
  fecha: FechaCivil;
  receptorNombre: string | null;
  /** Tipo y número del documento del receptor, como los congeló el comprobante (el mismo dato que trae el detalle). */
  receptorDocumento: DocumentoDelReceptor;
  total: Importe;
  estado: EstadoDeComprobanteArca;
  ambiente: Ambiente;
  /** Ver `ClaveDeListado`. */
  creadoEn: string;
}>;

export const FECHA_DEL_LISTADO = sql<string>`coalesce(fecha_emision, (creado_en at time zone ${ZONA_DE_ARGENTINA})::date)`;
// `to_char(...)` y no un `date` crudo: `pg` lo devolvería como un `Date` a la medianoche local.
export const FECHA_COMO_TEXTO = sql<string>`to_char(${FECHA_DEL_LISTADO}, 'YYYY-MM-DD')`.as(
  "fecha",
);
export const CREADO_EN_COMO_TEXTO =
  sql<string>`to_char(creado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
    "creado_en_texto",
  );

export type FilaCruda = Readonly<{
  id: string;
  tipo_comprobante: string;
  punto_de_venta_numero: number;
  numero: string | null;
  fecha: string;
  receptor_nombre: string | null;
  receptor_documento_tipo: string;
  receptor_documento_numero: string | null;
  moneda: string;
  total: string;
  estado: string;
  ambiente: string;
  creado_en_texto: string;
}>;

export function fechaDeLaBase(texto: string): FechaCivil {
  const r = fechaCivilDesdeTexto(texto);
  if (!r.ok) throw new RangeError(`fecha inválida en la base: ${texto}`);
  return r.valor;
}

export function aFila(f: FilaCruda): FilaDeListado {
  return {
    id: comprobanteId(f.id),
    tipo: tipoDeComprobanteDeLaBase(f.tipo_comprobante),
    puntoDeVentaNumero: f.punto_de_venta_numero,
    numero: f.numero === null ? null : BigInt(f.numero),
    fecha: fechaDeLaBase(f.fecha),
    receptorNombre: f.receptor_nombre,
    receptorDocumento: documentoDelReceptorDeLaBase(
      f.receptor_documento_tipo,
      f.receptor_documento_numero,
    ),
    total: importeDesdeTexto(moneda(f.moneda), f.total),
    estado: deLaLista(ESTADOS_DE_COMPROBANTE_ARCA, f.estado, "estado de comprobante"),
    ambiente: deLaLista(AMBIENTES, f.ambiente, "ambiente"),
    creadoEn: f.creado_en_texto,
  };
}

/** Las columnas del listado de comprobantes, iguales para el listado de una sucursal y el de un cliente. */
export const resumenDelListado = (db: Kysely<FiscalDb>) =>
  db
    .selectFrom("comprobante")
    .select([
      "id",
      "tipo_comprobante",
      "punto_de_venta_numero",
      "numero",
      FECHA_COMO_TEXTO,
      "receptor_nombre",
      "receptor_documento_tipo",
      "receptor_documento_numero",
      "moneda",
      "total",
      "estado",
      "ambiente",
      CREADO_EN_COMO_TEXTO,
    ]);
