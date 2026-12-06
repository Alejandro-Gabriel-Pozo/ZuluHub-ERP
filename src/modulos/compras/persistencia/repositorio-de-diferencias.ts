import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type {
  DiferenciaCalculada,
  OrigenDelPrecioDeReferencia,
  ResolucionManual,
  TipoDeDiferencia,
  Tolerancias,
} from "../dominio/diferencias";
import { comprobanteEnElAlcance } from "./alcance-de-comprobantes";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type EstadoDeDiferencia = "ABIERTA" | "ESPERANDO_DOCUMENTO" | "RESUELTA" | "ANULADA";
export type ResolucionGuardada = ResolucionManual | "DENTRO_DE_TOLERANCIA";

export type DiferenciaGuardada = Readonly<{
  id: string;
  conciliacionId: string;
  tipo: TipoDeDiferencia;
  comprobanteId: string;
  lineaDeComprobante: number | null;
  recepcionId: string | null;
  lineaDeRecepcion: number | null;
  cantidadDeDiferencia: string | null;
  importeDeDiferencia: string | null;
  precioFacturado: string | null;
  precioDeReferencia: string | null;
  origenDelPrecioDeReferencia: OrigenDelPrecioDeReferencia | null;
  dentroDeTolerancia: boolean;
  estado: EstadoDeDiferencia;
  resolucion: ResolucionGuardada | null;
  motivo: string | null;
  /** Quién pidió el documento (`null` si no se pidió ninguno) y con qué se compara (`NETO` o `TOTAL`). */
  pedidaPor: string | null;
  baseDeComparacion: "NETO" | "TOTAL";
  version: number;
}>;

export type FiltroDeListaDeDiferencias = Readonly<{
  estado: EstadoDeDiferencia | null;
  tipo: TipoDeDiferencia | null;
  comprobanteId: string | null;
  /** Las sucursales de quien mira (el alcance de la factura de origen, como el resto de Compras) y quién es: sin lista no se asume «todas». */
  sucursales: readonly string[] | "TODAS";
  personaId: string | null;
  /** El `id` de la última fila de la página anterior (se ordena por `registrado_en` y `id`, de la más nueva a la más vieja; el cursor lleva ambos). */
  despuesDe: Readonly<{ registradoTexto: string; id: string }> | null;
  limite: number;
}>;

export type FilaDeListaDeDiferencias = DiferenciaGuardada & Readonly<{ registradoTexto: string }>;

/** Lo que identifica a la factura de una diferencia para mostrarla: la razón social que quedó en el comprobante, su número y la línea (descripción y unidad) de la que salió la diferencia. */
export type DatosParaMostrarDeUnaDiferencia = Readonly<{
  proveedorNombre: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  descripcionDeLaLinea: string | null;
  unidadDeLaLinea: string | null;
}>;

/** De dónde sale el precio de referencia de una línea recibida: el de la línea de la ORDEN si la recepción es contra una (aunque la orden no lleve precio) y, si no, el costo de la RECEPCIÓN. */
export type ReferenciaDePrecio = Readonly<{
  recepcionId: string;
  linea: number;
  referencia: Readonly<{ precio: string; origen: OrigenDelPrecioDeReferencia }> | null;
}>;

/**
 * Las diferencias de la conciliación de tres vías (N4, 0067). Se registran con su conciliación (misma transacción) y solo cambian de ABIERTA a RESUELTA o ANULADA; la base
 * impone las transiciones y fija el momento de resolver. Nada se borra.
 */
export interface RepositorioDeDiferencias {
  /** Copia de los umbrales vigentes a la conciliación (solo inserción). */
  insertarToleranciaAplicada(
    empresa: EmpresaId,
    conciliacionId: string,
    tolerancias: Tolerancias,
  ): Promise<void>;
  /** Registra las diferencias de la conciliación (ABIERTAS) con los umbrales aplicados; devuelve el id de cada una, en el mismo orden. */
  insertar(
    empresa: EmpresaId,
    alta: Readonly<{
      conciliacionId: string;
      comprobanteId: string;
      tolerancias: Tolerancias;
      diferencias: readonly DiferenciaCalculada[];
    }>,
  ): Promise<readonly string[]>;
  obtener(empresa: EmpresaId, id: string): Promise<DiferenciaGuardada | null>;
  /** Con `FOR UPDATE`: resolver dos veces a la vez la misma diferencia se serializa por acá. */
  bloquear(empresa: EmpresaId, id: string): Promise<DiferenciaGuardada | null>;
  /** De ABIERTA a RESUELTA con su resolución, motivo y quién; la base fija cuándo. Solo `ACEPTADA` y `CORREGIDA_POR_EL_PROVEEDOR`: la base rechaza una resolución con documento. */
  resolver(
    empresa: EmpresaId,
    id: string,
    resolucion: Readonly<{ por: PersonaId; resolucion: ResolucionGuardada; motivo: string | null }>,
  ): Promise<void>;
  /** De ABIERTA a ESPERANDO_DOCUMENTO con lo que se pidió (una de las cuatro resoluciones con documento), su motivo y quién la pidió; la base fija cuándo. */
  pedirDocumento(
    empresa: EmpresaId,
    id: string,
    pedido: Readonly<{ por: PersonaId; resolucion: ResolucionGuardada; motivo: string }>,
  ): Promise<void>;
  /** Cambia lo que se pidió mientras la diferencia espera un documento y no tiene ningún vínculo vivo (la base lo exige); la base fija cuándo. */
  cambiarLoPedido(
    empresa: EmpresaId,
    id: string,
    pedido: Readonly<{ por: PersonaId; resolucion: ResolucionGuardada; motivo: string }>,
  ): Promise<void>;
  /** Anula (estado ANULADA) las diferencias vivas de una conciliación; devuelve cuántas. Las ya resueltas conservan su resolución. */
  anularDeLaConciliacion(empresa: EmpresaId, conciliacionId: string): Promise<number>;
  /** Para cada (recepción, línea) pedida, el precio contra el que se compara lo facturado. */
  referenciasDePrecio(
    empresa: EmpresaId,
    lineas: readonly Readonly<{ recepcionId: string; linea: number }>[],
  ): Promise<readonly ReferenciaDePrecio[]>;
  listar(
    empresa: EmpresaId,
    filtro: FiltroDeListaDeDiferencias,
  ): Promise<readonly FilaDeListaDeDiferencias[]>;
  /** Para cada (factura, línea) pedida, lo que hace falta para mostrarla; la clave es `comprobanteId|linea` (`linea` vacía si la diferencia no es de una línea). Solo lee. */
  datosParaMostrar(
    empresa: EmpresaId,
    pares: readonly Readonly<{ comprobanteId: string; linea: number | null }>[],
  ): Promise<ReadonlyMap<string, DatosParaMostrarDeUnaDiferencia>>;
}

/** La clave con la que `datosParaMostrar` devuelve cada par. */
export const claveDeDatosParaMostrar = (comprobanteId: string, linea: number | null): string =>
  `${comprobanteId}|${linea ?? ""}`;

type Fila = {
  id: string;
  conciliacion_id: string;
  tipo: string;
  comprobante_id: string;
  linea_de_comprobante: number | null;
  recepcion_id: string | null;
  linea_de_recepcion: number | null;
  cantidad_de_diferencia: string | null;
  importe_de_diferencia: string | null;
  precio_facturado: string | null;
  precio_de_referencia: string | null;
  origen_del_precio_de_referencia: string | null;
  dentro_de_tolerancia: boolean;
  estado: string;
  resolucion: string | null;
  motivo: string | null;
  pedida_por: string | null;
  base_de_comparacion: string;
  version: number;
};

const aGuardada = (f: Fila): DiferenciaGuardada => ({
  id: f.id,
  conciliacionId: f.conciliacion_id,
  tipo: f.tipo as TipoDeDiferencia,
  comprobanteId: f.comprobante_id,
  lineaDeComprobante: f.linea_de_comprobante,
  recepcionId: f.recepcion_id,
  lineaDeRecepcion: f.linea_de_recepcion,
  cantidadDeDiferencia: f.cantidad_de_diferencia,
  importeDeDiferencia: f.importe_de_diferencia,
  precioFacturado: f.precio_facturado,
  precioDeReferencia: f.precio_de_referencia,
  origenDelPrecioDeReferencia:
    f.origen_del_precio_de_referencia as OrigenDelPrecioDeReferencia | null,
  dentroDeTolerancia: f.dentro_de_tolerancia,
  estado: f.estado as EstadoDeDiferencia,
  resolucion: f.resolucion as ResolucionGuardada | null,
  motivo: f.motivo,
  pedidaPor: f.pedida_por,
  baseDeComparacion: f.base_de_comparacion as "NETO" | "TOTAL",
  version: f.version,
});

export function crearRepositorioDeDiferencias(db: Kysely<ComprasDb>): RepositorioDeDiferencias {
  const seleccion = () =>
    db
      .selectFrom("diferencia_de_compra")
      .select([
        "id",
        "conciliacion_id",
        "tipo",
        "comprobante_id",
        "linea_de_comprobante",
        "recepcion_id",
        "linea_de_recepcion",
        sql<string | null>`cantidad_de_diferencia::text`.as("cantidad_de_diferencia"),
        sql<string | null>`importe_de_diferencia::text`.as("importe_de_diferencia"),
        sql<string | null>`precio_facturado::text`.as("precio_facturado"),
        sql<string | null>`precio_de_referencia::text`.as("precio_de_referencia"),
        "origen_del_precio_de_referencia",
        "dentro_de_tolerancia",
        "estado",
        "resolucion",
        "motivo",
        "pedida_por",
        "base_de_comparacion",
        "version",
      ]);
  return {
    async insertarToleranciaAplicada(empresa, conciliacionId, t) {
      await db
        .insertInto("tolerancia_aplicada_de_conciliacion")
        .values({
          empresa_id: empresa,
          conciliacion_id: conciliacionId,
          tolerancia_de_cantidad: t.cantidad,
          tolerancia_de_precio: t.precio,
          tolerancia_de_importe: t.importe,
        })
        .execute();
    },
    async insertar(empresa, alta) {
      if (alta.diferencias.length === 0) return [];
      const filas = await db
        .insertInto("diferencia_de_compra")
        .values(
          alta.diferencias.map((d) => ({
            empresa_id: empresa,
            conciliacion_id: alta.conciliacionId,
            tipo: d.tipo,
            comprobante_id: alta.comprobanteId,
            linea_de_comprobante: d.lineaDeComprobante,
            recepcion_id: d.recepcionId,
            linea_de_recepcion: d.lineaDeRecepcion,
            cantidad_de_diferencia: d.cantidadDeDiferencia,
            importe_de_diferencia: d.importeDeDiferencia,
            precio_facturado: d.precioFacturado,
            precio_de_referencia: d.precioDeReferencia,
            origen_del_precio_de_referencia: d.origenDelPrecioDeReferencia,
            dentro_de_tolerancia: d.dentroDeTolerancia,
            tolerancia_de_cantidad: alta.tolerancias.cantidad,
            tolerancia_de_precio: alta.tolerancias.precio,
            tolerancia_de_importe: alta.tolerancias.importe,
          })),
        )
        .returning(["id", "tipo", "linea_de_comprobante", "recepcion_id", "linea_de_recepcion"])
        .execute();
      // El orden de los `returning` de un INSERT múltiple no se promete: se devuelve en el orden de las diferencias pedidas, por su clave natural.
      return alta.diferencias.map((d) => {
        const f = filas.find(
          (x) =>
            x.tipo === d.tipo &&
            x.linea_de_comprobante === d.lineaDeComprobante &&
            x.recepcion_id === d.recepcionId &&
            x.linea_de_recepcion === d.lineaDeRecepcion,
        );
        if (f === undefined) throw new Error("una diferencia insertada no volvió en el returning");
        return f.id;
      });
    },
    async obtener(empresa, id) {
      if (!esUuid(id)) return null;
      const f = await seleccion()
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined ? null : aGuardada(f);
    },
    async bloquear(empresa, id) {
      if (!esUuid(id)) return null;
      const f = await seleccion()
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      return f === undefined ? null : aGuardada(f);
    },
    async resolver(empresa, id, r) {
      await db
        .updateTable("diferencia_de_compra")
        .set({
          estado: "RESUELTA",
          resolucion: r.resolucion,
          motivo: r.motivo,
          resuelta_por: r.por,
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .execute();
    },
    async pedirDocumento(empresa, id, p) {
      await db
        .updateTable("diferencia_de_compra")
        .set({
          estado: "ESPERANDO_DOCUMENTO",
          resolucion: p.resolucion,
          motivo: p.motivo,
          pedida_por: p.por,
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .execute();
    },
    async cambiarLoPedido(empresa, id, p) {
      await db
        .updateTable("diferencia_de_compra")
        .set({ resolucion: p.resolucion, motivo: p.motivo, pedida_por: p.por })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .execute();
    },
    async anularDeLaConciliacion(empresa, conciliacionId) {
      const filas = await db
        .updateTable("diferencia_de_compra")
        .set({ estado: "ANULADA" })
        .where("empresa_id", "=", empresa)
        .where("conciliacion_id", "=", conciliacionId)
        .where("estado", "<>", "ANULADA")
        .returning("id")
        .execute();
      return filas.length;
    },
    async referenciasDePrecio(empresa, lineas) {
      const resultado: ReferenciaDePrecio[] = [];
      for (const l of lineas) {
        if (!esUuid(l.recepcionId)) {
          resultado.push({ recepcionId: l.recepcionId, linea: l.linea, referencia: null });
          continue;
        }
        const fila = await db
          .selectFrom("linea_de_recepcion as r")
          .leftJoin("linea_de_recepcion_de_orden as v", (j) =>
            j
              .onRef("v.empresa_id", "=", "r.empresa_id")
              .onRef("v.recepcion_id", "=", "r.recepcion_id")
              .onRef("v.linea", "=", "r.numero"),
          )
          .leftJoin("linea_de_orden as o", (j) =>
            j
              .onRef("o.empresa_id", "=", "v.empresa_id")
              .onRef("o.orden_id", "=", "v.orden_id")
              .onRef("o.numero", "=", "v.linea_de_orden"),
          )
          .select([
            sql<boolean>`v.recepcion_id is not null`.as("contra_orden"),
            sql<string | null>`o.precio_unitario::text`.as("precio_de_la_orden"),
            sql<string | null>`r.costo_por_unidad_de_stock::text`.as("costo_de_la_recepcion"),
          ])
          .where("r.empresa_id", "=", empresa)
          .where("r.recepcion_id", "=", l.recepcionId)
          .where("r.numero", "=", l.linea)
          .executeTakeFirst();
        let referencia: ReferenciaDePrecio["referencia"] = null;
        if (fila !== undefined) {
          if (fila.contra_orden) {
            if (fila.precio_de_la_orden !== null) {
              referencia = { precio: fila.precio_de_la_orden, origen: "ORDEN" };
            }
          } else if (fila.costo_de_la_recepcion !== null) {
            referencia = { precio: fila.costo_de_la_recepcion, origen: "RECEPCION" };
          }
        }
        resultado.push({ recepcionId: l.recepcionId, linea: l.linea, referencia });
      }
      return resultado;
    },
    async listar(empresa, filtro) {
      if (filtro.sucursales !== "TODAS" && filtro.sucursales.length === 0) return [];
      let consulta = seleccion()
        .select(sql<string>`registrado_en::text`.as("registrado_texto"))
        .where("empresa_id", "=", empresa);
      // El alcance es el de la FACTURA de origen, como el resto de Compras (`comprobanteEnElAlcance`): sin sucursales no se asume «todas».
      if (filtro.sucursales !== "TODAS") {
        const alcance = comprobanteEnElAlcance(filtro.sucursales, filtro.personaId);
        consulta = consulta.where(
          sql<boolean>`exists (select 1 from comprobante_de_proveedor c where c.empresa_id = diferencia_de_compra.empresa_id and c.id = diferencia_de_compra.comprobante_id and ${alcance})`,
        );
      }
      if (filtro.estado !== null) consulta = consulta.where("estado", "=", filtro.estado);
      if (filtro.tipo !== null) consulta = consulta.where("tipo", "=", filtro.tipo);
      if (filtro.comprobanteId !== null)
        consulta = consulta.where("comprobante_id", "=", filtro.comprobanteId);
      if (filtro.despuesDe !== null) {
        consulta = consulta.where(
          sql<boolean>`(registrado_en, id) < (${filtro.despuesDe.registradoTexto}::timestamptz, ${filtro.despuesDe.id}::uuid)`,
        );
      }
      const filas = await consulta
        .orderBy("registrado_en", "desc")
        .orderBy("id", "desc")
        .limit(filtro.limite)
        .execute();
      return filas.map((f) => ({ ...aGuardada(f), registradoTexto: f.registrado_texto }));
    },
    async datosParaMostrar(empresa, pares) {
      const resultado = new Map<string, DatosParaMostrarDeUnaDiferencia>();
      const ids = [...new Set(pares.map((p) => p.comprobanteId).filter(esUuid))];
      if (ids.length === 0) return resultado;
      const facturas = await db
        .selectFrom("comprobante_de_proveedor as c")
        .select(["c.id", "c.proveedor_razon_social", "c.tipo", "c.punto_de_venta", "c.numero"])
        .where("c.empresa_id", "=", empresa)
        .where("c.id", "in", ids)
        .execute();
      const porId = new Map(facturas.map((f) => [f.id, f]));
      const conLinea = pares.filter((p) => p.linea !== null && esUuid(p.comprobanteId));
      const lineas =
        conLinea.length === 0
          ? []
          : await db
              .selectFrom("linea_de_comprobante as l")
              .select(["l.comprobante_id", "l.numero", "l.descripcion", "l.unidad"])
              .where("l.empresa_id", "=", empresa)
              .where("l.comprobante_id", "in", [...new Set(conLinea.map((p) => p.comprobanteId))])
              .where("l.numero", "in", [...new Set(conLinea.map((p) => p.linea as number))])
              .execute();
      const lineaPorClave = new Map(
        lineas.map((l) => [claveDeDatosParaMostrar(l.comprobante_id, l.numero), l]),
      );
      for (const p of pares) {
        const f = porId.get(p.comprobanteId);
        if (f === undefined) continue;
        const l = lineaPorClave.get(claveDeDatosParaMostrar(p.comprobanteId, p.linea));
        resultado.set(claveDeDatosParaMostrar(p.comprobanteId, p.linea), {
          proveedorNombre: f.proveedor_razon_social,
          tipo: f.tipo,
          puntoDeVenta: f.punto_de_venta,
          numero: f.numero,
          descripcionDeLaLinea: l?.descripcion ?? null,
          unidadDeLaLinea: l?.unidad ?? null,
        });
      }
      return resultado;
    },
  };
}
