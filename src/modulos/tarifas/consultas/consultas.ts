import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Transacciones } from "../../../puertos/transacciones";
import type { RepositorioDeProductos } from "../../catalogo/publico";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { esId, exigirLaSucursal, type R } from "../casos-de-uso/comun";
import type { DependenciasDeTarifas, TxDeTarifas } from "../casos-de-uso/contrato";
import {
  cotizar as cotizarConLaTarifa,
  type Cotizacion,
  type NocheSinValor,
  type ConceptoVigente,
  type ReglaVigente,
  type ValorVigente,
} from "../dominio/cotizar";
import type {
  Concepto,
  Feriado,
  Periodo,
  ReglaCargada,
  Tarifa,
  ValorCargado,
} from "../persistencia/repositorio-de-tarifas";
import { DECLARACIONES_DE_CONSULTAS_DE_TARIFAS as D } from "./declaraciones";

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;
/**
 * Las lecturas que arman un PRECIO (cotizar y la ficha que la pantalla manda a guardar) hacen varias consultas y necesitan la misma foto de la base: en `read committed` cada consulta ve lo
 * confirmado hasta ese momento, y un guardado en el medio mezclaría valores viejos con reglas o versión nuevas. Un aborto por serialización (40001) lo reintenta el adaptador.
 */
const FOTO = { aislamiento: "serializable", soloLectura: true } as const;

/** Lo vigente de una tarifa: sus períodos (también los dados de baja, como historia) y el valor y la regla que rigen en cada combinación de los períodos vigentes. */
export type FichaDeTarifa = Readonly<{
  tarifa: Tarifa;
  periodos: readonly Periodo[];
  /** Los conceptos vigentes: qué cobra la tarifa y cómo. */
  conceptos: readonly Concepto[];
  valores: readonly ValorCargado[];
  reglas: readonly ReglaCargada[];
}>;

/**
 * La ficha que se muestra: además, el nombre de cada producto que la PROPIA tarifa referencia en sus conceptos (nunca el catálogo entero). Se lee bajo `tarifas.ver`, de la misma empresa: quien
 * ve la tarifa ve cómo se llama lo que cobra, aunque no tenga `productos.ver` (DEC-RES-081).
 */
export type FichaDeTarifaConNombres = FichaDeTarifa &
  Readonly<{
    productos: readonly Readonly<{ id: string; nombre: string }>[];
    /** Las tarifas que van juntas con esta (incluida ella); vacío si no está vinculada. */
    vinculadas: readonly Readonly<{ tarifaId: string; sucursalId: string; version: number }>[];
  }>;

/** La transacción de las consultas: la de tarifas más la lectura de UN producto por id. */
export type TxDeConsultasDeTarifas = TxDeTarifas &
  Readonly<{ productos: Pick<RepositorioDeProductos, "obtener"> }>;

export type DependenciasDeConsultasDeTarifas = Readonly<{
  transacciones: Transacciones<TxDeConsultasDeTarifas>;
  reglas: DependenciasDeTarifas["reglas"];
}>;

/** Los nombres de los productos referenciados, sin repetir. Uno que no está en la empresa es un estado imposible (clave foránea compuesta): no se inventa un nombre. */
async function nombresDeLoReferenciado(
  tx: TxDeConsultasDeTarifas,
  contexto: ContextoOperativo,
  conceptos: readonly Concepto[],
): Promise<FichaDeTarifaConNombres["productos"]> {
  const salida: { id: string; nombre: string }[] = [];
  for (const id of new Set(conceptos.map((c) => c.productoId))) {
    const producto = await tx.productos.obtener(contexto.empresaId, id);
    if (producto === null) throw new Error("un concepto apunta a un producto que no se puede leer");
    salida.push({ id, nombre: producto.nombre });
  }
  return salida;
}

export type EntradaDeCotizar = Readonly<{
  tarifaId: string;
  /** El tipo de habitación. */
  categoriaId: string;
  entrada: string;
  salida: string;
  adultos: number;
  menores: number;
  /** Cómo se prepara la habitación; ausente o `null` = sin especificar. */
  armadoId?: string | null | undefined;
}>;

/** La cotización: las noches con su precio, o las noches que no tienen precio y por qué (no es un error de la lectura: la tarifa está incompleta para ese pedido). */
export type ResultadoDeCotizar =
  | Readonly<{ estado: "COTIZADA"; cotizacion: Cotizacion }>
  | Readonly<{ estado: "SIN_VALOR"; noches: readonly NocheSinValor[] }>;

/** El filtro de sucursal: nada (todas las del alcance) o un id con forma de id; cualquier otra cosa se rechaza. */
function sucursalPedida(valor: unknown): Resultado<string | null, "IDENTIFICADOR_INVALIDO"> {
  if (valor === undefined) return ok(null);
  return esId(valor) ? ok(valor) : err("IDENTIFICADOR_INVALIDO");
}

/**
 * Lo previo de una lectura: el guard con la acción de la consulta, que la empresa opere y el alcance de sucursales de quien mira (`null` = todas). Con una sucursal pedida, esa sola, si
 * está en el alcance (si no, `SUCURSAL_FUERA_DE_ALCANCE`). Cierra por defecto.
 */
async function entrar(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  dependencias: Pick<DependenciasDeTarifas, "reglas">,
  sucursal: string | null,
): Promise<R<readonly string[] | null>> {
  const permiso = await exigirAccion(dependencias.reglas, D.listarTarifas.accion, () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  if (sucursal !== null) {
    const enAlcance = exigirSucursal(alcance, aSucursalId(sucursal));
    return enAlcance.ok ? ok([sucursal]) : enAlcance;
  }
  return ok(alcance === "TODAS" ? null : alcance.map(String));
}

/** La tarifa con su sucursal en el alcance de quien mira, o el error. */
async function tarifaVisible(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  tarifaId: string,
): Promise<R<Tarifa>> {
  const tarifa = await tx.tarifas.tarifaPorId(contexto.empresaId, tarifaId);
  if (tarifa === null) return err("TARIFA_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, tarifa.sucursalId);
  return alcance.ok ? ok(tarifa) : alcance;
}

async function vinculadasDe(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  tarifa: Tarifa,
): Promise<FichaDeTarifaConNombres["vinculadas"]> {
  if (tarifa.compartidaId === null) return [];
  const salida: { tarifaId: string; sucursalId: string; version: number }[] = [];
  for (const id of await tx.tarifas.miembrosDe(contexto.empresaId, tarifa.compartidaId)) {
    const miembro = await tx.tarifas.tarifaPorId(contexto.empresaId, id);
    if (miembro === null) throw new Error("una vinculada no se puede leer");
    salida.push({ tarifaId: id, sucursalId: miembro.sucursalId, version: miembro.version });
  }
  return salida;
}

async function fichaDe(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  tarifa: Tarifa,
): Promise<FichaDeTarifa> {
  const { empresaId } = contexto;
  return {
    tarifa,
    periodos: await tx.tarifas.periodosDe(empresaId, tarifa.id, false),
    conceptos: await tx.tarifas.conceptosVigentes(empresaId, tarifa.id),
    valores: (await tx.tarifas.valoresVigentes(empresaId, tarifa.id)).filter(
      (v) => v.importe !== null,
    ),
    reglas: (await tx.tarifas.reglasVigentes(empresaId, tarifa.id)).filter((r) => r.tipo !== null),
  };
}

/**
 * La cotización dentro de una transacción YA ABIERTA por quien la pide (Reservas la usa para pactar el precio de las noches: el importe lo calcula el servidor, nunca el navegador).
 * Hace exactamente lo de la consulta `cotizar`, que la llama: el guard `tarifas.ver`, que la empresa opere, la tarifa en el alcance de sucursales y la cuenta pura del dominio. No escribe.
 */
export async function cotizarEnTx(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeTarifas["reglas"],
  entrada: EntradaDeCotizar,
): Promise<R<ResultadoDeCotizar>> {
  if (!esId(entrada.tarifaId) || !esId(entrada.categoriaId)) return err("IDENTIFICADOR_INVALIDO");
  const previo = await entrar(tx, contexto, { reglas }, null);
  if (!previo.ok) return previo;
  const tarifa = await tarifaVisible(tx, contexto, entrada.tarifaId);
  if (!tarifa.ok) return tarifa;
  const ficha = await fichaDe(tx, contexto, tarifa.valor);
  const feriados: readonly Feriado[] = await tx.tarifas.feriadosVigentes(contexto.empresaId, [
    tarifa.valor.sucursalId,
  ]);
  const cotizacion = cotizarConLaTarifa(
    {
      id: ficha.tarifa.id,
      pausada: ficha.tarifa.estado === "PAUSADA",
      redondeo: ficha.tarifa.redondeo,
      periodos: ficha.periodos.filter((p) => p.vigente),
      conceptos: ficha.conceptos.map((c): ConceptoVigente => c),
      // Los retirados ya no llegan (`fichaDe` los quita): acá el importe y el tipo nunca son nulos.
      valores: ficha.valores.map((v): ValorVigente => ({ ...v, importe: v.importe as string })),
      reglas: ficha.reglas.map((r): ReglaVigente => ({
        ...r,
        tipo: r.tipo as NonNullable<ReglaCargada["tipo"]>,
        valor: r.valor as string,
      })),
    },
    {
      categoriaId: entrada.categoriaId,
      entrada: entrada.entrada,
      salida: entrada.salida,
      adultos: entrada.adultos,
      menores: entrada.menores,
      armadoId: entrada.armadoId ?? null,
      feriados: feriados.map((f) => f.fecha),
    },
  );
  if (cotizacion.ok) return ok({ estado: "COTIZADA", cotizacion: cotizacion.valor });
  const e = cotizacion.error;
  return e.codigo === "SIN_VALOR" ? ok({ estado: "SIN_VALOR", noches: e.noches }) : err(e.codigo);
}

/**
 * Las consultas de las tarifas (guard `tarifas.ver`; solo las sucursales del alcance de quien mira). `cotizar` es la cuenta pura del dominio sobre lo vigente: no escribe nada y nunca
 * inventa un precio (`SIN_VALOR` con cada noche que falta y por qué).
 */
export function crearConsultasDeTarifas(dependencias: DependenciasDeConsultasDeTarifas) {
  return {
    listarTarifas: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId?: string | undefined }> = {},
    ): Promise<R<readonly Tarifa[]>> => {
      const sucursal = sucursalPedida(entrada.sucursalId);
      if (!sucursal.ok) return sucursal;
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias, sucursal.valor);
        if (!alcance.ok) return alcance;
        return ok(await tx.tarifas.listarTarifas(contexto.empresaId, alcance.valor));
      });
    },
    verTarifa: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ tarifaId: string }>,
    ): Promise<R<FichaDeTarifaConNombres>> => {
      if (!esId(entrada.tarifaId)) return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar({ contexto, ...FOTO }, async (tx) => {
        const previo = await entrar(tx, contexto, dependencias, null);
        if (!previo.ok) return previo;
        const tarifa = await tarifaVisible(tx, contexto, entrada.tarifaId);
        if (!tarifa.ok) return tarifa;
        const ficha = await fichaDe(tx, contexto, tarifa.valor);
        return ok({
          ...ficha,
          productos: await nombresDeLoReferenciado(tx, contexto, ficha.conceptos),
          vinculadas: await vinculadasDe(tx, contexto, tarifa.valor),
        });
      });
    },
    cotizar: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeCotizar,
    ): Promise<R<ResultadoDeCotizar>> => {
      if (!esId(entrada.tarifaId) || !esId(entrada.categoriaId))
        return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar(
        { contexto, ...FOTO },
        (tx): Promise<R<ResultadoDeCotizar>> =>
          cotizarEnTx(tx, contexto, dependencias.reglas, entrada),
      );
    },
    listarFeriados: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId?: string | undefined }> = {},
    ): Promise<R<readonly Feriado[]>> => {
      const sucursal = sucursalPedida(entrada.sucursalId);
      if (!sucursal.ok) return sucursal;
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias, sucursal.valor);
        if (!alcance.ok) return alcance;
        return ok(await tx.tarifas.feriadosVigentes(contexto.empresaId, alcance.valor));
      });
    },
  } satisfies Record<keyof typeof D, unknown>;
}

export type ConsultasDeTarifas = ReturnType<typeof crearConsultasDeTarifas>;
