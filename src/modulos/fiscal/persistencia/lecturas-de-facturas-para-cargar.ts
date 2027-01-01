import { sql, type Kysely } from "kysely";
import { importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { moneda } from "../../../primitivas/dinero/moneda";
import { ZONA_DE_ARGENTINA } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  personaId,
  sucursalId,
  type EmpresaId,
  type PersonaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { claseDeComprobante } from "../dominio/comprobante-emitido";
import { ORIGENES_QUE_SE_CARGAN } from "../dominio/importe-a-cuenta";
import {
  ESTADOS_DE_COMPROBANTE_ARCA,
  type EstadoDeComprobanteArca,
} from "../dominio/estados-de-comprobante";
import { comprobanteId, esUuid, type ComprobanteId } from "../dominio/identificadores";
import { deLaLista, tipoDeComprobanteDeLaBase } from "./ayudas-de-repositorio";
import type { FiscalDb } from "./tablas";

/** Una factura como la necesita quien la carga a la cuenta corriente de su cliente (A; dueño, 18/12/2026). */
export type FacturaParaCargar = Readonly<{
  id: ComprobanteId;
  estado: EstadoDeComprobanteArca;
  /** De dónde nace (`MANUAL`, `ESTADIA`, o el origen de una venta). */
  origenTipo: string;
  /** El id de ese origen: en una estadía, el de su facturación. */
  origenId: string;
  /**
   * Lo que esta factura deja en la cuenta corriente: el total o, si se cobró una parte, lo que falta (0276). `null` si no deja deuda propia: la condición de venta no es «cuenta corriente», o nace de una
   * venta (su cargo ya sale de ella).
   */
  aCuenta: Importe | null;
  /** `true` si no se declaró un importe a cuenta menor (0276): lo cobrado todavía no está contado. */
  aCuentaEsElTotal: boolean;
  /** El cliente del directorio que figura como receptor; `null` si se emitió sin elegirlo. */
  clienteId: string | null;
  /** La persona que la emitió (el comprobante la guarda): el actor de lo que se asienta por ella. */
  emitidaPor: PersonaId;
  /** La sucursal en la que se emitió (la de su punto de venta al emitirse); `null` solo en una carga que apagó los disparadores. */
  sucursalId: SucursalId | null;
  /** El día de emisión (el de Argentina); el del alta si todavía no tiene. */
  fecha: FechaCivil;
  /** El vencimiento de pago impreso, si lo tiene (servicios). */
  vencimientoDePago: FechaCivil | null;
  /** Cuándo se creó (el barrido mira desde el corte por este instante). */
  creadoEn: Date;
}>;

/** Los orígenes de factura que dejan su propio cargo (0276): la hecha a mano y la de una estadía. La que nace de una venta ya lo tiene por ella. */
/** El número de un comprobante, para nombrarlo en pantalla («B 0001-00000123»): su tipo, el punto de venta y el número que le dio ARCA. */
export type NumeroDeComprobante = Readonly<{
  id: string;
  tipo: string;
  puntoDeVenta: number;
  numero: number;
}>;

/** Una factura AUTORIZADA de la página del barrido, con el cursor para pedir la siguiente. */
export type FacturaAutorizada = Readonly<{ id: string; cursor: string }>;

/**
 * Lecturas de solo lectura de las FACTURAS para cargarlas a la cuenta corriente de clientes (A; 0209). Todo filtra por la empresa: una factura de otra empresa no existe. No deciden nada: qué se
 * carga y cuándo lo decide quien las usa. Solo leen: no hay ninguna escritura acá.
 */
export interface LecturasDeFacturasParaCargar {
  /** La factura con ese id (`null`: no existe en la empresa, o el comprobante no es una factura). */
  deLaFactura(this: void, empresa: EmpresaId, id: string): Promise<FacturaParaCargar | null>;
  /** `deLaFactura` de varias en una lectura; las que no son facturas de la empresa no figuran. */
  deLasFacturas(
    this: void,
    empresa: EmpresaId,
    ids: readonly string[],
  ): Promise<readonly FacturaParaCargar[]>;
  /**
   * Las facturas AUTORIZADAS que dejan deuda (a mano o de estadía, a cuenta corriente y con cliente del directorio), creadas desde `desde`, de la más vieja a la más nueva, hasta `limite`, y SIGUIENDO a `despuesDe` (paginación por cursor:
   * el `cursor` de la última de la página anterior; `null` para el principio). El cursor es el `(creado_en, id)` exacto de la base, como texto: no pierde microsegundos.
   */
  autorizadasParaCargarDesde(
    empresa: EmpresaId,
    desde: Date,
    limite: number,
    despuesDe: string | null,
  ): Promise<readonly FacturaAutorizada[]>;
  /** El número de esos comprobantes (los que existen en la empresa y ya tienen número; el resto no figura). Una sola lectura para todos. */
  numerosDe(empresa: EmpresaId, ids: readonly string[]): Promise<readonly NumeroDeComprobante[]>;
}

const TIPOS_DE_FACTURA = ["FACTURA_A", "FACTURA_B", "FACTURA_C"] as const;

function fechaDeLaBase(texto: string): FechaCivil {
  const r = fechaCivilDesdeTexto(texto);
  if (!r.ok) throw new RangeError(`fecha inválida en la base: ${texto}`);
  return r.valor;
}

export function crearLecturasDeFacturasParaCargar(
  db: Kysely<FiscalDb>,
): LecturasDeFacturasParaCargar {
  /** Fuera del objeto: `deLaFactura` la usa y así cualquiera de las dos sirve suelta. */
  const deLasFacturas = async (
    empresa: EmpresaId,
    ids: readonly string[],
  ): Promise<readonly FacturaParaCargar[]> => {
    const validos = ids.filter(esUuid);
    if (validos.length === 0) return [];
    const filas = await db
      .selectFrom("comprobante")
      .select([
        "id",
        "tipo_comprobante",
        "estado",
        "origen_tipo",
        "origen_id",
        "moneda",
        "total",
        "importe_a_cuenta",
        "condicion_de_venta",
        "receptor_parte_id",
        "creado_por",
        "sucursal_id",
        "creado_en",
        // `to_char`: `pg` devolvería un `date` como un `Date` a la medianoche local.
        sql<string>`to_char(coalesce(fecha_emision, (creado_en at time zone ${ZONA_DE_ARGENTINA})::date), 'YYYY-MM-DD')`.as(
          "fecha",
        ),
        sql<string | null>`to_char(vencimiento_pago, 'YYYY-MM-DD')`.as("vencimiento"),
      ])
      .where("empresa_id", "=", empresa)
      .where("id", "in", validos)
      .execute();
    return filas.flatMap((f): FacturaParaCargar[] => {
      if (claseDeComprobante(tipoDeComprobanteDeLaBase(f.tipo_comprobante)) !== "FACTURA") {
        return [];
      }
      return [
        {
          id: comprobanteId(f.id),
          estado: deLaLista(ESTADOS_DE_COMPROBANTE_ARCA, f.estado, "estado de comprobante"),
          origenTipo: f.origen_tipo,
          origenId: f.origen_id,
          aCuenta:
            ORIGENES_QUE_SE_CARGAN.includes(f.origen_tipo) &&
            f.condicion_de_venta?.includes("CUENTA_CORRIENTE") === true
              ? importeDesdeTexto(moneda(f.moneda), f.importe_a_cuenta ?? f.total)
              : null,
          aCuentaEsElTotal: f.importe_a_cuenta === null,
          clienteId: f.receptor_parte_id,
          emitidaPor: personaId(f.creado_por),
          sucursalId: f.sucursal_id === null ? null : sucursalId(f.sucursal_id),
          fecha: fechaDeLaBase(f.fecha),
          vencimientoDePago: f.vencimiento === null ? null : fechaDeLaBase(f.vencimiento),
          creadoEn: f.creado_en,
        },
      ];
    });
  };
  return {
    deLasFacturas,

    async deLaFactura(empresa, id) {
      return (await deLasFacturas(empresa, [id]))[0] ?? null;
    },

    async numerosDe(empresa, ids) {
      const validos = ids.filter(esUuid);
      if (validos.length === 0) return [];
      const filas = await db
        .selectFrom("comprobante")
        .select(["id", "tipo_comprobante", "punto_de_venta_numero", "numero"])
        .where("empresa_id", "=", empresa)
        .where("id", "in", validos)
        .where("numero", "is not", null)
        .execute();
      return filas.flatMap((f) =>
        f.numero === null
          ? []
          : [
              {
                id: f.id,
                tipo: f.tipo_comprobante,
                puntoDeVenta: f.punto_de_venta_numero,
                numero: Number(f.numero),
              },
            ],
      );
    },

    async autorizadasParaCargarDesde(empresa, desde, limite, despuesDe) {
      let consulta = db
        .selectFrom("comprobante")
        .select(["id", sql<string>`(creado_en::text || '|' || id::text)`.as("cursor")])
        .where("empresa_id", "=", empresa)
        .where("estado", "=", "AUTORIZADO")
        .where("origen_tipo", "in", [...ORIGENES_QUE_SE_CARGAN])
        .where(sql<boolean>`'CUENTA_CORRIENTE' = any(condicion_de_venta)`)
        .where("receptor_parte_id", "is not", null)
        .where("tipo_comprobante", "in", [...TIPOS_DE_FACTURA])
        .where("creado_en", ">=", desde);
      if (despuesDe !== null) {
        const [creadoEn, id] = despuesDe.split("|");
        if (creadoEn === undefined || id === undefined || !esUuid(id)) return [];
        consulta = consulta.where(
          sql<boolean>`(creado_en, id) > (${creadoEn}::timestamptz, ${id}::uuid)`,
        );
      }
      const filas = await consulta.orderBy("creado_en").orderBy("id").limit(limite).execute();
      return filas.map((f) => ({ id: f.id, cursor: f.cursor }));
    },
  };
}
