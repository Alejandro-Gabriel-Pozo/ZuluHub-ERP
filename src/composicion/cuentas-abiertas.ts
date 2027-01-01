import type {
  CuentaAbierta,
  CuentasAbiertas,
  CursorDeCuentas,
} from "../capacidades/experiencia/vista-de-cuentas-abiertas";
import type { LineaDelFolio } from "../capacidades/experiencia/vista-del-folio";
import type { DeclaracionDeCaso } from "../capacidades/permisos/declaracion";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirSucursal } from "../capacidades/permisos/alcance";
import { exigirAccion, exigirAcciones } from "../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { ContextoOperativo } from "../contexto/contexto";
import { sucursalId as aSucursalId } from "../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia, Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";
import {
  estadoDelFolioEnTx,
  faltaCobrarDeReservas,
  type FaltaCobrarDirecto,
} from "./estado-del-folio";
import { lineaDe } from "./folio-de-la-estadia";
import { motivosVisibles } from "./motivos-del-folio";
import { txConElFolioPrecargado } from "./precarga-del-folio";

/**
 * «Cuentas abiertas»: las estadías con la salida registrada cuya cuenta sigue abierta, con el porqué, la más nueva primero (`folios.ver`, en una sucursal del alcance). Qué está abierto lo decide
 * `estadoDelFolioEnTx`, estadía por estadía: acá no se vuelve a escribir. Lo que la persona no puede ver lo recorta el servidor. Una sola foto `serializable`; no escribe.
 */
export const DECLARACIONES_DE_CUENTAS_ABIERTAS = {
  cuentasAbiertas: { accion: "folios.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;

export type ErrorAlVerLasCuentasAbiertas =
  | MotivoDeRechazo
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "IDENTIFICADOR_INVALIDO"
  | "LIMITE_INVALIDO"
  | ErrorDePersistencia;

export type DependenciasDeCuentasAbiertas = Readonly<{
  transacciones: () => Transacciones<TxDeApp>;
  reglas: ReglasDeEmpresa;
  faltaCobrarDirecto?: FaltaCobrarDirecto;
  /** Cómo se lee la tanda; por omisión, en lote. Se inyecta para comparar contra la lectura de a una. */
  precargar?: typeof txConElFolioPrecargado;
}>;

export type EntradaDeCuentasAbiertas = Readonly<{
  sucursalId: string;
  despuesDe?: CursorDeCuentas | undefined;
  limite?: number | undefined;
}>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Cuántas cuentas abiertas trae una página. La tanda de candidatas es de una más. */
const POR_DEFECTO = 25;
const MAXIMO = 50;
/** Como en «Pendientes de facturar»: si las candidatas ya están cerradas se sigue leyendo, con un tope; `siguiente` retoma desde lo último mirado. */
const MAXIMO_DE_TANDAS = 10;

type Rechazo = Exclude<ErrorAlVerLasCuentasAbiertas, ErrorDePersistencia>;

async function juntar(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  d: DependenciasDeCuentasAbiertas,
  dato: Readonly<{
    sucursalId: string;
    despuesDe: CursorDeCuentas | null;
    limite: number;
    veCuenta: boolean;
    veComprobantes: boolean;
  }>,
): Promise<CuentasAbiertas> {
  const { sucursalId, limite } = dato;
  const juntadas: { cuenta: CuentaAbierta; cursor: CursorDeCuentas }[] = [];
  let cursor = dato.despuesDe;
  let quedan = false;
  for (let tanda = 0; tanda < MAXIMO_DE_TANDAS; tanda++) {
    const candidatas = await tx.cuentasAbiertas.finalizadas(contexto.empresaId, {
      sucursalId,
      despuesDe: cursor,
      limite: limite + 1,
    });
    const deLaTanda = await (d.precargar ?? txConElFolioPrecargado)(
      tx,
      contexto.empresaId,
      candidatas.map((c) => c.estadiaId),
    );
    // De a una: la transacción no admite consultas a la vez.
    for (const candidata of candidatas) {
      cursor = candidata;
      const cuenta = await cuentaDe(deLaTanda, contexto, d, dato, candidata.estadiaId);
      if (cuenta !== null) juntadas.push({ cuenta, cursor: candidata });
      if (juntadas.length > limite) break;
    }
    quedan = candidatas.length > limite;
    if (!quedan || juntadas.length > limite) break;
  }
  const pagina = juntadas.slice(0, limite);
  const siguiente =
    juntadas.length > limite ? (pagina[pagina.length - 1]?.cursor ?? null) : quedan ? cursor : null;
  return { cuentas: pagina.map((j) => j.cuenta), siguiente };
}

/** `null` si su cuenta está cerrada. */
async function cuentaDe(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  d: DependenciasDeCuentasAbiertas,
  dato: Readonly<{ sucursalId: string; veCuenta: boolean; veComprobantes: boolean }>,
  estadiaId: string,
): Promise<CuentaAbierta | null> {
  const estado = await estadoDelFolioEnTx(
    tx,
    contexto,
    { estadiaId, sucursalId: dato.sucursalId },
    d.faltaCobrarDirecto ?? faltaCobrarDeReservas,
  );
  if (estado === null || estado.cerrado) return null;
  const fila = await tx.estadias.deLaListaPorId(contexto.empresaId, estadiaId);
  if (fila === null) return null;
  const motivos: LineaDelFolio[] = [];
  for (const motivo of motivosVisibles(estado.motivos, dato.veCuenta)) {
    motivos.push(await lineaDe(tx, contexto, motivo, dato.veComprobantes));
  }
  return {
    estadiaId,
    reservaId: fila.reservaId,
    habitacion: fila.habitacion,
    titular: fila.titular,
    entrada: fila.entrada,
    salida: fila.salida,
    motivos,
  };
}

export function crearVerLasCuentasAbiertas(d: DependenciasDeCuentasAbiertas) {
  return function cuentasAbiertas(
    contexto: ContextoOperativo,
    entrada: EntradaDeCuentasAbiertas,
  ): Promise<Resultado<CuentasAbiertas, ErrorAlVerLasCuentasAbiertas>> {
    const { sucursalId, despuesDe } = entrada;
    const limite = entrada.limite ?? POR_DEFECTO;
    if (!Number.isInteger(limite) || limite < 1 || limite > MAXIMO) {
      return Promise.resolve(err("LIMITE_INVALIDO"));
    }
    if (
      !ES_UUID.test(sucursalId) ||
      (despuesDe !== undefined &&
        (!ES_UUID.test(despuesDe.estadiaId) || !fechaCivilDesdeTexto(despuesDe.entrada).ok))
    ) {
      return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
    }
    return d
      .transacciones()
      .ejecutar(
        { contexto, aislamiento: "serializable", soloLectura: true },
        async (tx): Promise<Resultado<CuentasAbiertas, Rechazo>> => {
          const actor = () => tx.autorizacion.delActor(contexto);
          const permiso = await exigirAccion(d.reglas, "folios.ver", actor);
          if (!permiso.ok) return permiso;
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(sucursalId),
          );
          if (!alcance.ok) return alcance;
          const puede = async (accion: "cuenta_corriente.ver" | "comprobantes.ver") =>
            (await exigirAcciones(d.reglas, [accion], actor)).ok;
          return ok(
            await juntar(tx, contexto, d, {
              sucursalId,
              despuesDe: despuesDe ?? null,
              limite,
              veCuenta: await puede("cuenta_corriente.ver"),
              veComprobantes: await puede("comprobantes.ver"),
            }),
          );
        },
      );
  };
}
