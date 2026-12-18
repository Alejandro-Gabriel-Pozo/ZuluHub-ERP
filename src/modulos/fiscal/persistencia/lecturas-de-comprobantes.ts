import { sql, type Kysely } from "kysely";
import { importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { moneda } from "../../../primitivas/dinero/moneda";
import {
  sucursalId,
  type EmpresaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { ZONA_DE_ARGENTINA } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  TIPOS_DE_COMPROBANTE,
  TIPOS_DE_ORIGEN,
  letraDeComprobante,
  type LetraDeComprobante,
  type TipoDeComprobante,
  type TipoDeOrigen,
} from "../dominio/comprobante-emitido";
import { AMBIENTES, type Ambiente } from "../dominio/comprobante-nuevo";
import type { NotaParaAcreditar } from "../dominio/acreditacion";
import {
  ESTADOS_DE_COMPROBANTE_ARCA,
  type EstadoDeComprobanteArca,
} from "../dominio/estados-de-comprobante";
import { comprobanteId, type ComprobanteId } from "../dominio/identificadores";
import { RANGO_DE_NUMERO_DE_PUNTO_DE_VENTA } from "../dominio/punto-de-venta";
import type { DocumentoDelReceptor } from "../dominio/receptor";
import { documentoDelReceptorDeLaBase } from "./documento-del-receptor";
import { deLaLista, tipoDeComprobanteDeLaBase } from "./ayudas-de-repositorio";
import { crearLecturaDelOrigen, crearLecturaParaVigencia } from "./lecturas-de-vigencia";
import type { FiscalDb } from "./tablas";

/**
 * Lecturas de comprobantes para las pantallas del facturador (spec H7 facturación §B.4.9, tramo F6): el listado
 * paginado, los puntos de venta de una sucursal y las notas que citan a un comprobante. Solo leen: no hay ninguna escritura acá, y el tipo que
 * reciben los casos de uso (`Pick` de estas funciones) no ofrece otra cosa.
 *
 *  - Todo filtra por empresa aunque la RLS ya lo imponga.
 *  - El listado se pagina por clave `(creado_en, id)` sin `OFFSET`: el orden es el del índice
 *    `comprobante_listado_ix` (`creado_en` descendente, `id` ascendente) y la página siguiente arranca DESPUÉS
 *    de la última fila de la anterior, así que un comprobante nuevo no corre ni repite filas ya vistas.
 *  - `creado_en` viaja como TEXTO con sus seis decimales (`pg` lo devolvería como un `Date` de milisegundos y la
 *    clave de la página siguiente saltearía o repetiría las filas que difieren en microsegundos).
 *  - La «fecha» de un comprobante es la de su emisión; mientras no tiene (todavía sin numerar), el día de su
 *    creación en Argentina (`ZONA_DE_ARGENTINA`): ARCA es argentina y la fecha de un comprobante es civil.
 */

/**
 * Lo que admiten los criterios de lista cerrada del filtro, tomado del dominio y no repetido a mano: las letras
 * son las de los tipos de comprobante, los orígenes los de `TIPOS_DE_ORIGEN` (la misma lista que el CHECK de la
 * base) y el punto de venta el rango de su número. Viven acá, junto al tipo del filtro, porque la consulta por
 * pantalla no importa el dominio (regla `consultas-sin-dominio`) y valida el pedido contra ESTO.
 */
export const VALORES_DEL_FILTRO = {
  letras: [
    ...new Set(TIPOS_DE_COMPROBANTE.map(letraDeComprobante)),
  ] as readonly LetraDeComprobante[],
  tiposDeOrigen: TIPOS_DE_ORIGEN as readonly TipoDeOrigen[],
  numeroDePuntoDeVenta: RANGO_DE_NUMERO_DE_PUNTO_DE_VENTA,
} as const;

/** La clave de paginación: el `creado_en` de la última fila vista (con microsegundos) y su `id`. */
export type ClaveDeListado = Readonly<{ creadoEn: string; id: ComprobanteId }>;

export type FiltroDeListado = Readonly<{
  /**
   * La sucursal del comprobante (`comprobante.sucursal_id`, 0016: la del punto de venta AL EMITIRSE, que no cambia aunque el
   * punto de venta se mude). Obligatoria y siempre se filtra por ella: no hay un listado «de todas las sucursales».
   */
  sucursalId: SucursalId;
  /** `null`: todos los estados menos `DESCARTADO`. */
  estado: EstadoDeComprobanteArca | null;
  tipo: TipoDeComprobante | null;
  ambiente: Ambiente | null;
  /** Primer día (inclusive) y último (inclusive) de la «fecha» del comprobante. */
  desde: FechaCivil | null;
  hasta: FechaCivil | null;
  /**
   * Solo los creados desde ese día civil de Argentina (inclusive): `creado_en >=` la medianoche de Argentina de ese día. Es una cota
   * sobre la columna del índice de orden del listado, así que el recorrido empieza y TERMINA en la ventana (a diferencia de `desde`,
   * que filtra una expresión y no acota el recorrido).
   */
  creadoDesde: FechaCivil | null;
  /**
   * La búsqueda de texto: el fragmento del nombre del receptor (sin distinguir mayúsculas) y, si el texto
   * puede ser un documento, su prefijo de solo dígitos. Basta que coincida uno de los dos.
   */
  texto: Readonly<{ nombre: string; documento: string | null }> | null;
  /** La letra del tipo (`A`, `B`, `C`): se lee como «el tipo es uno de los de esa letra», sin columna nueva. */
  letra: LetraDeComprobante | null;
  /** El número de punto de venta congelado en el comprobante (`punto_de_venta_numero`), no el id. */
  puntoDeVentaNumero: number | null;
  /** `origen_tipo` y, dentro de él, `origen_id` exacto (su índice es `comprobante_origen_ix`). */
  origenTipo: TipoDeOrigen | null;
  origenId: string | null;
  despuesDe: ClaveDeListado | null;
  limite: number;
}>;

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

export type PaginaDeFilas = Readonly<{ filas: readonly FilaDeListado[]; hayMas: boolean }>;

/**
 * Lo que pide el listado «de un cliente»: los comprobantes cuyo receptor es esa parte (`receptor_parte_id`) en CUALQUIERA de las
 * sucursales dadas. Las sucursales las resuelve el servidor desde el alcance de la persona; esta lectura no las amplía ni las
 * adivina: sin ninguna, no devuelve nada. Oculta los `DESCARTADO` (nunca existieron para ARCA), como el listado por sucursal.
 */
export type FiltroDeClientes = Readonly<{
  /** La parte receptora. Solo coincide la de la MISMA empresa (se filtra por empresa aunque la RLS ya lo imponga). */
  parteId: string;
  sucursalIds: readonly SucursalId[];
  despuesDe: ClaveDeListado | null;
  limite: number;
}>;

/** Una fila del listado de un cliente: la del listado por sucursal más la sucursal en la que se emitió. */
export type FilaDeCliente = FilaDeListado & Readonly<{ sucursalId: SucursalId }>;

export type PaginaDeFilasDeCliente = Readonly<{
  filas: readonly FilaDeCliente[];
  hayMas: boolean;
}>;

/** Un punto de venta de una sucursal para el filtro del listado: su número y si está activo (`false`: dado de baja). */
export type PuntoDeVentaDeLaSucursal = Readonly<{ numero: number; activo: boolean }>;

/** Una nota (o factura) que cita a otro comprobante como su asociado. */
export type NotaQueCita = Readonly<{
  id: ComprobanteId;
  tipo: TipoDeComprobante;
  puntoDeVentaNumero: number;
  numero: bigint | null;
  fecha: FechaCivil;
  total: Importe;
  estado: EstadoDeComprobanteArca;
}>;

export interface LecturasDeComprobantes {
  /** Una página del listado de la empresa, los más nuevos primero; `hayMas` si queda algo después de ella. */
  listar(empresa: EmpresaId, filtro: FiltroDeListado): Promise<PaginaDeFilas>;
  /**
   * Una página de los comprobantes de UN cliente (`receptor_parte_id`) en las sucursales dadas, los más nuevos primero, con la sucursal de
   * cada uno. Mismo orden y misma clave de página que `listar`. Sin sucursales no lee nada.
   */
  listarDeUnCliente(
    empresa: EmpresaId,
    filtro: FiltroDeClientes,
  ): Promise<PaginaDeFilasDeCliente>;
  /**
   * La sucursal a la que pertenece un comprobante de la empresa (`comprobante.sucursal_id`, la de cuando se emitió), o `null` si
   * no existe, es de otra empresa o no tiene sucursal guardada (indistinguibles). Es lo que el detalle compara con el alcance de la persona (D-39).
   */
  sucursalDelComprobante(empresa: EmpresaId, id: ComprobanteId): Promise<SucursalId | null>;
  /**
   * Los puntos de venta de la sucursal, ACTIVOS y dados de baja (`INACTIVO`: el único otro estado que existe), de menor a mayor
   * número y sin repetir (dos emisores pueden tener cada uno su número 1: el listado filtra por el número, que es lo que se
   * imprime). `activo` es verdadero si ALGUNO de los puntos de venta con ese número en la sucursal está activo.
   */
  puntosDeVentaDeLaSucursal(
    empresa: EmpresaId,
    sucursal: SucursalId,
  ): Promise<readonly PuntoDeVentaDeLaSucursal[]>;
  /**
   * Los comprobantes de la empresa que citan a `id` como su asociado (las notas), del más viejo al más nuevo.
   * Los `DESCARTADO` no cuentan: nunca existieron para ARCA.
   */
  notasQueCitan(empresa: EmpresaId, id: ComprobanteId): Promise<readonly NotaQueCita[]>;
  /**
   * Para el listado, con UNA sola consulta agregada (sin una por fila): lo que citan a cada uno de `ids` los
   * comprobantes de la empresa, sumado por tipo y estado (`total` es la suma exacta del grupo). Solo trae a quien
   * tiene notas; los `DESCARTADO` vienen y no los descarta esta lectura: qué cuenta como acreditado lo decide
   * el dominio (`acreditacion.ts`), en un solo lugar.
   */
  notasQueCitanA(
    empresa: EmpresaId,
    ids: readonly ComprobanteId[],
  ): Promise<ReadonlyMap<ComprobanteId, readonly NotaParaAcreditar[]>>;
  /** Las dos de la vigencia (por ids y por origen): ver `lecturas-de-vigencia.ts`. */
  paraVigencia: ReturnType<typeof crearLecturaParaVigencia>;
  paraVigenciaDelOrigen: ReturnType<typeof crearLecturaDelOrigen>;
}

const FECHA_DEL_LISTADO = sql<string>`coalesce(fecha_emision, (creado_en at time zone ${ZONA_DE_ARGENTINA})::date)`;
// `to_char(...)` y no un `date` crudo: `pg` lo devolvería como un `Date` a la medianoche local.
const FECHA_COMO_TEXTO = sql<string>`to_char(${FECHA_DEL_LISTADO}, 'YYYY-MM-DD')`.as("fecha");
const CREADO_EN_COMO_TEXTO =
  sql<string>`to_char(creado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
    "creado_en_texto",
  );

type FilaCruda = Readonly<{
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

function fechaDeLaBase(texto: string): FechaCivil {
  const r = fechaCivilDesdeTexto(texto);
  if (!r.ok) throw new RangeError(`fecha inválida en la base: ${texto}`);
  return r.valor;
}

function aFila(f: FilaCruda): FilaDeListado {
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

export function crearLecturasDeComprobantes(db: Kysely<FiscalDb>): LecturasDeComprobantes {
  const resumen = () =>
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

  return {
    async listar(empresa, filtro) {
      let consulta = resumen()
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", filtro.sucursalId);
      consulta =
        filtro.estado === null
          ? consulta.where("estado", "<>", "DESCARTADO")
          : consulta.where("estado", "=", filtro.estado);
      if (filtro.tipo !== null) consulta = consulta.where("tipo_comprobante", "=", filtro.tipo);
      if (filtro.ambiente !== null) consulta = consulta.where("ambiente", "=", filtro.ambiente);
      if (filtro.letra !== null) {
        const letra = filtro.letra;
        consulta = consulta.where(
          "tipo_comprobante",
          "in",
          TIPOS_DE_COMPROBANTE.filter((t) => letraDeComprobante(t) === letra),
        );
      }
      if (filtro.puntoDeVentaNumero !== null) {
        consulta = consulta.where("punto_de_venta_numero", "=", filtro.puntoDeVentaNumero);
      }
      if (filtro.origenTipo !== null)
        consulta = consulta.where("origen_tipo", "=", filtro.origenTipo);
      if (filtro.origenId !== null) consulta = consulta.where("origen_id", "=", filtro.origenId);
      if (filtro.desde !== null) {
        consulta = consulta.where(sql<boolean>`${FECHA_DEL_LISTADO} >= ${filtro.desde}::date`);
      }
      if (filtro.hasta !== null) {
        consulta = consulta.where(sql<boolean>`${FECHA_DEL_LISTADO} <= ${filtro.hasta}::date`);
      }
      if (filtro.creadoDesde !== null) {
        // La zona va como literal y el día como parámetro: la cota se calcula una vez y el planificador la usa como condición del índice.
        consulta = consulta.where(
          sql<boolean>`creado_en >= (${filtro.creadoDesde}::date::timestamp at time zone ${sql.lit(ZONA_DE_ARGENTINA)})`,
        );
      }
      if (filtro.texto !== null) {
        const { nombre, documento } = filtro.texto;
        // `position` y no `LIKE`: el texto del usuario puede traer `%`, `_` o `\` y no hay nada que escapar.
        const porNombre = sql<boolean>`position(lower(${nombre}) in lower(receptor_nombre)) > 0`;
        consulta = consulta.where((eb) =>
          documento === null
            ? porNombre
            : eb.or([porNombre, sql<boolean>`receptor_documento_numero like ${`${documento}%`}`]),
        );
      }
      if (filtro.despuesDe !== null) {
        const { creadoEn, id } = filtro.despuesDe;
        consulta = consulta.where((eb) =>
          eb.or([
            sql<boolean>`creado_en < ${creadoEn}::timestamptz`,
            eb.and([sql<boolean>`creado_en = ${creadoEn}::timestamptz`, eb("id", ">", id)]),
          ]),
        );
      }
      // Una fila de más para saber si hay otra página sin contarlas.
      const filas = await consulta
        .orderBy("creado_en", "desc")
        .orderBy("id")
        .limit(filtro.limite + 1)
        .execute();
      return {
        filas: filas.slice(0, filtro.limite).map(aFila),
        hayMas: filas.length > filtro.limite,
      };
    },

    async listarDeUnCliente(empresa, filtro) {
      // Fallar cerrado: una lista de sucursales vacía no se convierte en «todas» (un `IN ()` ni siquiera es SQL válido).
      if (filtro.sucursalIds.length === 0) return { filas: [], hayMas: false };
      let consulta = resumen()
        .select("sucursal_id")
        .where("empresa_id", "=", empresa)
        .where("receptor_parte_id", "=", filtro.parteId)
        .where("sucursal_id", "in", [...filtro.sucursalIds])
        .where("estado", "<>", "DESCARTADO");
      if (filtro.despuesDe !== null) {
        const { creadoEn, id } = filtro.despuesDe;
        consulta = consulta.where((eb) =>
          eb.or([
            sql<boolean>`creado_en < ${creadoEn}::timestamptz`,
            eb.and([sql<boolean>`creado_en = ${creadoEn}::timestamptz`, eb("id", ">", id)]),
          ]),
        );
      }
      const filas = await consulta
        .orderBy("creado_en", "desc")
        .orderBy("id")
        .limit(filtro.limite + 1)
        .execute();
      return {
        filas: filas.slice(0, filtro.limite).map((f) => {
          // `sucursal_id` es nulo solo en una carga que apagó los disparadores; el filtro `IN` ya lo excluye.
          if (f.sucursal_id === null) throw new RangeError("comprobante sin sucursal en la base");
          return { ...aFila(f), sucursalId: sucursalId(f.sucursal_id) };
        }),
        hayMas: filas.length > filtro.limite,
      };
    },

    async sucursalDelComprobante(empresa, id) {
      const fila = await db
        .selectFrom("comprobante")
        .select("sucursal_id")
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      // Una fila sin sucursal (solo una carga que apagó los disparadores) no tiene a quién corresponder: como si no existiera.
      return fila === undefined || fila.sucursal_id === null ? null : sucursalId(fila.sucursal_id);
    },

    async puntosDeVentaDeLaSucursal(empresa, sucursal) {
      const filas = await db
        .selectFrom("punto_de_venta")
        .select(["numero", sql<boolean>`bool_or(estado = 'ACTIVO')`.as("activo")])
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .groupBy("numero")
        .orderBy("numero")
        .execute();
      return filas.map((f) => ({ numero: f.numero, activo: f.activo }));
    },

    async notasQueCitan(empresa, id) {
      const filas = await db
        .selectFrom("comprobante")
        .select([
          "id",
          "tipo_comprobante",
          "punto_de_venta_numero",
          "numero",
          FECHA_COMO_TEXTO,
          "moneda",
          "total",
          "estado",
        ])
        .where("empresa_id", "=", empresa)
        .where("comprobante_asociado_id", "=", id)
        .where("estado", "<>", "DESCARTADO")
        .orderBy("creado_en")
        .orderBy("id")
        .execute();
      return filas.map((f) => ({
        id: comprobanteId(f.id),
        tipo: tipoDeComprobanteDeLaBase(f.tipo_comprobante),
        puntoDeVentaNumero: f.punto_de_venta_numero,
        numero: f.numero === null ? null : BigInt(f.numero),
        fecha: fechaDeLaBase(f.fecha),
        total: importeDesdeTexto(moneda(f.moneda), f.total),
        estado: deLaLista(ESTADOS_DE_COMPROBANTE_ARCA, f.estado, "estado de comprobante"),
      }));
    },

    async notasQueCitanA(empresa, ids) {
      const porId = new Map<ComprobanteId, NotaParaAcreditar[]>();
      if (ids.length === 0) return porId;
      const filas = await db
        .selectFrom("comprobante")
        .select([
          "comprobante_asociado_id",
          "tipo_comprobante",
          "estado",
          "moneda",
          // `sum` de `numeric` es exacta; viaja como texto (nunca como `number`).
          sql<string>`sum(total)::text`.as("suma"),
        ])
        .where("empresa_id", "=", empresa)
        .where("comprobante_asociado_id", "in", ids)
        .groupBy(["comprobante_asociado_id", "tipo_comprobante", "estado", "moneda"])
        .execute();
      for (const f of filas) {
        // El `in (...)` descarta los nulos: una fila sin asociado no puede venir.
        if (f.comprobante_asociado_id === null)
          throw new Error("una nota sin comprobante asociado");
        const asociado = comprobanteId(f.comprobante_asociado_id);
        porId.set(asociado, [
          ...(porId.get(asociado) ?? []),
          {
            tipo: tipoDeComprobanteDeLaBase(f.tipo_comprobante),
            estado: deLaLista(ESTADOS_DE_COMPROBANTE_ARCA, f.estado, "estado de comprobante"),
            total: importeDesdeTexto(moneda(f.moneda), f.suma),
          },
        ]);
      }
      return porId;
    },
    paraVigencia: crearLecturaParaVigencia(db),
    paraVigenciaDelOrigen: crearLecturaDelOrigen(db),
  };
}
