import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID } from "../casos-de-uso/comun";
import {
  opcionesDePrecioEnTx,
  repartoAManoEnTx,
  type OpcionesDePrecio,
  type RepartoAMano,
} from "../casos-de-uso/opciones-de-precio";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import type { EstadiaSinPrecio, Renglon } from "../persistencia/repositorio-de-precio";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

// Serializable (la de fábrica): los renglones y su suma salen de una sola foto.
const LECTURA = { soloLectura: true } as const;

/** Los nombres de lo que figura en los renglones, sin repetir. Uno que no está en la empresa es un estado imposible (clave foránea compuesta): no se inventa un nombre. */
export async function nombresDeLoCobrado(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  renglones: readonly Readonly<{ productoId: string }>[],
): Promise<PrecioDeLaEstadia["productos"]> {
  const salida: { id: string; nombre: string }[] = [];
  for (const id of new Set(renglones.map((r) => r.productoId))) {
    const producto = await tx.productos.obtener(contexto.empresaId, id);
    if (producto === null) throw new Error("un renglón apunta a un producto que no se puede leer");
    salida.push({ id, nombre: producto.nombre });
  }
  return salida;
}

export type EntradaDelPrecioDeLaEstadia = Readonly<{ estadiaId: string }>;
export type PrecioDeLaEstadia = Readonly<{
  /** Los renglones vigentes, por noche. */
  renglones: readonly Renglon[];
  /** El nombre de cada producto que figura en esos renglones, y ningún otro (DEC-RES-081): se ve con `estadias.ver`, sin `productos.ver` ni el módulo Catálogo. */
  productos: readonly Readonly<{ id: string; nombre: string }>[];
  /** La suma de los renglones (texto decimal); sin renglones, el importe suelto de la estadía; `null` si no hay ninguno. */
  total: string | null;
  /** La suma de cada noche (texto decimal) y las noches sin precio en `null`; vacío si la estadía tiene un importe suelto, que no es por noche. */
  noches: readonly Readonly<{ noche: string; total: string | null; regalable: boolean }>[];
}>;

export type EntradaDeCortesias = Readonly<{
  /** Solo las de esa sucursal (tiene que estar en el alcance); sin dato, todas las del alcance. */
  sucursalId?: string | undefined;
  /** Jornadas `AAAA-MM-DD`, las dos incluidas. */
  desde: string;
  hasta: string;
}>;
export type CortesiasDeUnaPersonaEnUnDia = Readonly<{
  dia: string;
  personaId: string;
  /** Cuántas noches sin cargo dio. */
  noches: number;
}>;

/** El precio pactado de una estadía (guard `estadias.ver`; la sucursal de la estadía en el alcance de quien mira). El total lo suma la base. */
export function crearConsultasDePrecio(dependencias: DependenciasDeReservas) {
  /** La estadía que la persona puede mirar: con la acción pedida, la empresa operando y la sucursal en su alcance. */
  const estadiaVisible = async (
    tx: TxDeReservas,
    contexto: ContextoOperativo,
    accion: ClaveAccion,
    entrada: EntradaDelPrecioDeLaEstadia,
  ): Promise<R<Estadia>> => {
    const permiso = await exigirAccion(dependencias.reglas, accion, () =>
      tx.autorizacion.delActor(contexto),
    );
    if (!permiso.ok) return permiso;
    const opera = comprobarQueOpera(
      contexto.empresaId,
      await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
    );
    if (!opera.ok) return opera;
    const estadia = await tx.estadias.porId(contexto.empresaId, entrada.estadiaId);
    if (estadia === null) return err("ESTADIA_NO_ENCONTRADA");
    const alcance = exigirSucursal(
      await tx.autorizacion.sucursalesDelActor(contexto),
      aSucursalId(estadia.sucursalId),
    );
    return alcance.ok ? ok(estadia) : alcance;
  };
  return {
    /**
     * Las noches sin cargo por persona y por jornada (guard `estadias.dar_cortesia`; solo las sucursales del alcance de quien mira). Cuenta las otorgadas, sigan o no vigentes. Solo lee.
     */
    cortesiasPorUsuarioYDia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeCortesias,
    ): Promise<R<readonly CortesiasDeUnaPersonaEnUnDia[]>> => {
      const { sucursalId } = entrada;
      if (
        sucursalId !== undefined &&
        (typeof sucursalId !== "string" || !ES_UUID.test(sucursalId))
      ) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const fecha = (v: unknown) => (typeof v === "string" ? fechaCivilDesdeTexto(v) : null);
      const desde = fecha(entrada.desde);
      const hasta = fecha(entrada.hasta);
      if (desde === null || !desde.ok || hasta === null || !hasta.ok) return err("FILTRO_INVALIDO");
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly CortesiasDeUnaPersonaEnUnDia[]>> => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            D.cortesiasPorUsuarioYDia.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          let sucursales: readonly string[] | null;
          if (sucursalId !== undefined) {
            const enAlcance = exigirSucursal(alcance, aSucursalId(sucursalId));
            if (!enAlcance.ok) return enAlcance;
            sucursales = [sucursalId];
          } else {
            sucursales = alcance === "TODAS" ? null : alcance.map(String);
          }
          // Recién acá: a quien no puede ver el reporte no se le cuenta nada de lo que pidió.
          if (desde.valor > hasta.valor) return err("FECHAS_INVERTIDAS");
          const filas = await tx.renglonesPactados.cortesias(
            contexto.empresaId,
            sucursales,
            desde.valor,
            hasta.valor,
          );
          const cuenta = new Map<string, CortesiasDeUnaPersonaEnUnDia>();
          // Llega una fila por concepto: una noche con dos conceptos regalados es UNA noche.
          const noches = new Map(
            filas.map((f) => [`${f.dia}|${f.personaId}|${f.estadiaId}|${f.noche}`, f]),
          );
          for (const { dia, personaId } of noches.values()) {
            const clave = `${dia}|${personaId}`;
            cuenta.set(clave, { dia, personaId, noches: (cuenta.get(clave)?.noches ?? 0) + 1 });
          }
          return ok(
            [...cuenta.values()].sort(
              (a, b) => a.dia.localeCompare(b.dia) || a.personaId.localeCompare(b.personaId),
            ),
          );
        },
      );
    },
    /**
     * Con qué se le puede poner precio a las noches que no lo tienen (guard `estadias.ver`; las tarifas, además, `estadias.pactar_precio` y `tarifas.ver`). No escribe.
     */
    opcionesDePrecio: async (
      contexto: ContextoOperativo,
      entrada: EntradaDelPrecioDeLaEstadia,
    ): Promise<R<OpcionesDePrecio>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<OpcionesDePrecio>> => {
          const estadia = await estadiaVisible(tx, contexto, D.opcionesDePrecio.accion, entrada);
          if (!estadia.ok) return estadia;
          return opcionesDePrecioEnTx(tx, contexto, dependencias.reglas, estadia.valor);
        },
      );
    },
    /** Cómo se repartiría un total escrito a mano, antes de guardarlo (guard `estadias.ajustar_precio`). No escribe. */
    repartoDelPrecioAMano: async (
      contexto: ContextoOperativo,
      entrada: EntradaDelPrecioDeLaEstadia & Readonly<{ total: string }>,
    ): Promise<R<RepartoAMano>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<RepartoAMano>> => {
          const estadia = await estadiaVisible(
            tx,
            contexto,
            D.repartoDelPrecioAMano.accion,
            entrada,
          );
          if (!estadia.ok) return estadia;
          return repartoAManoEnTx(tx, contexto, estadia.valor, entrada.total);
        },
      );
    },
    /** Las estadías abiertas de UNA sucursal con noches sin precio (guard `estadias.pactar_precio`; la sucursal en el alcance). Solo lee. */
    estadiasSinPrecio: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId: string }>,
    ): Promise<R<readonly EstadiaSinPrecio[]>> => {
      const { sucursalId } = entrada;
      if (typeof sucursalId !== "string" || !ES_UUID.test(sucursalId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly EstadiaSinPrecio[]>> => {
          const permiso = await exigirAccion(dependencias.reglas, D.estadiasSinPrecio.accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const enAlcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(sucursalId),
          );
          if (!enAlcance.ok) return enAlcance;
          return ok(await tx.renglonesPactados.estadiasSinPrecio(contexto.empresaId, sucursalId));
        },
      );
    },
    precioDeLaEstadia: async (
      contexto: ContextoOperativo,
      entrada: EntradaDelPrecioDeLaEstadia,
    ): Promise<R<PrecioDeLaEstadia>> => {
      if (typeof entrada.estadiaId !== "string" || !ES_UUID.test(entrada.estadiaId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<PrecioDeLaEstadia>> => {
          const hallada = await estadiaVisible(tx, contexto, D.precioDeLaEstadia.accion, entrada);
          if (!hallada.ok) return hallada;
          const estadia = hallada.valor;
          const renglones = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
          const total = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
          const suelto = renglones.length === 0 && estadia.importePactado !== null;
          return ok({
            renglones,
            productos: await nombresDeLoCobrado(tx, contexto, renglones),
            total: total ?? estadia.importePactado,
            noches: suelto
              ? []
              : await tx.renglonesPactados.totalPorNoche(contexto.empresaId, estadia),
          });
        },
      );
    },
  };
}
