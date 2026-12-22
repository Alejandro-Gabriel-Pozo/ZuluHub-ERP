import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { esId, prepararCaso, type R } from "../casos-de-uso/comun";
import type { DependenciasDePresupuestos } from "../casos-de-uso/contrato";
import { ESTADOS_DE_PRESUPUESTO, estaVencido } from "../dominio/estados";
import type { Detalle, Presupuesto } from "../persistencia/repositorio-de-presupuestos";
import { DECLARACIONES_DE_CONSULTAS as D } from "./declaraciones";

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;
export const PRESUPUESTOS_POR_PAGINA = 100;

export type EntradaDeListarPresupuestos = Readonly<{
  sucursalId?: string;
  estado?: string;
  /** Para la página siguiente: el número del último que se vio. */
  antesDeNumero?: number;
}>;

/** `vencido` se deriva de la fecha de hoy en Argentina: no se guarda. */
export type PresupuestoListado = Presupuesto & Readonly<{ vencido: boolean }>;
export type FichaDePresupuesto = Readonly<{ presupuesto: PresupuestoListado }> & Detalle;

function conVencimiento(p: Presupuesto, ahora: Date): PresupuestoListado {
  const hoy = hoyEnArgentina(ahora);
  if (!hoy.ok) throw new Error("no se puede saber qué día es en Argentina");
  return { ...p, vencido: estaVencido(p.estado, p.validezHasta as FechaCivil, hoy.valor) };
}

export function crearConsultasDePresupuestos(dependencias: DependenciasDePresupuestos) {
  return {
    /** Los presupuestos de las sucursales del alcance de quien mira, del número más alto al más bajo, de a una página. */
    async listarPresupuestos(
      contexto: ContextoOperativo,
      entrada: EntradaDeListarPresupuestos,
    ): Promise<R<readonly PresupuestoListado[]>> {
      const sucursal = entrada.sucursalId ?? null;
      if (sucursal !== null && !esId(sucursal)) return err("IDENTIFICADOR_INVALIDO");
      const estado = ESTADOS_DE_PRESUPUESTO.find((e) => e === entrada.estado) ?? null;
      if (entrada.estado !== undefined && estado === null) return err("FILTRO_INVALIDO");
      const antes = entrada.antesDeNumero ?? null;
      if (antes !== null && !(Number.isSafeInteger(antes) && antes >= 1)) {
        return err("FILTRO_INVALIDO");
      }
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          D.listarPresupuestos.accion,
        );
        if (!previo.ok) return previo;
        const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
        let sucursales = alcance === "TODAS" ? null : alcance.map(String);
        if (sucursal !== null) {
          const enAlcance = exigirSucursal(alcance, aSucursalId(sucursal));
          if (!enAlcance.ok) return enAlcance;
          sucursales = [sucursal];
        }
        const filas = await tx.presupuestos.listar(contexto.empresaId, {
          sucursales,
          estado,
          antesDeNumero: antes,
          limite: PRESUPUESTOS_POR_PAGINA,
        });
        return ok(filas.map((p) => conVencimiento(p, contexto.ahora)));
      });
    },

    /** Un presupuesto con las secciones y renglones de su revisión vigente. */
    async verPresupuesto(
      contexto: ContextoOperativo,
      entrada: Readonly<{ presupuestoId: string }>,
    ): Promise<R<FichaDePresupuesto>> {
      if (!esId(entrada.presupuestoId)) return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          D.verPresupuesto.accion,
        );
        if (!previo.ok) return previo;
        const presupuesto = await tx.presupuestos.porId(contexto.empresaId, entrada.presupuestoId);
        if (presupuesto === null) return err("PRESUPUESTO_NO_ENCONTRADO");
        const alcance = exigirSucursal(
          await tx.autorizacion.sucursalesDelActor(contexto),
          aSucursalId(presupuesto.sucursalId),
        );
        if (!alcance.ok) return alcance;
        // La revisión sale del encabezado leído y sus filas no cambian: no hace falta una foto mayor.
        const detalle = await tx.presupuestos.detalle(
          contexto.empresaId,
          presupuesto.id,
          presupuesto.revision,
        );
        return ok({ presupuesto: conVencimiento(presupuesto, contexto.ahora), ...detalle });
      });
    },
  };
}

export type ConsultasDePresupuestos = ReturnType<typeof crearConsultasDePresupuestos>;
