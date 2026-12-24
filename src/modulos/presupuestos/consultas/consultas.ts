import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { esId, prepararCaso, type R } from "../casos-de-uso/comun";
import type { DependenciasDePresupuestos } from "../casos-de-uso/contrato";
import { estadoDesdeTexto, paraLaLectura, type PresupuestoListado } from "../casos-de-uso/lectura";
import type { Detalle } from "../persistencia/repositorio-de-presupuestos";
import { DECLARACIONES_DE_CONSULTAS as D } from "./declaraciones";
import { armarObtenerPdfDePresupuesto } from "./pdf";
import { armarObtenerArchivoDeReferencia, armarVerReferenciasDePresupuesto } from "./referencias";
import { armarVerPlantillaDePresupuesto, armarVerTitularPropuesto } from "./plantilla";

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;
export const PRESUPUESTOS_POR_PAGINA = 100;

export type EntradaDeListarPresupuestos = Readonly<{
  sucursalId?: string;
  estado?: string;
  /** Para la página siguiente: el número del último que se vio. */
  antesDeNumero?: number;
}>;

export type FichaDePresupuesto = Readonly<{ presupuesto: PresupuestoListado }> & Detalle;

export function crearConsultasDePresupuestos(dependencias: DependenciasDePresupuestos) {
  return {
    verPlantillaDePresupuesto: armarVerPlantillaDePresupuesto(dependencias),
    verTitularPropuesto: armarVerTitularPropuesto(dependencias),
    obtenerPdfDePresupuesto: armarObtenerPdfDePresupuesto(dependencias),
    verReferenciasDePresupuesto: armarVerReferenciasDePresupuesto(dependencias),
    obtenerArchivoDeReferencia: armarObtenerArchivoDeReferencia(dependencias),

    /** Los presupuestos de las sucursales del alcance de quien mira, del número más alto al más bajo, de a una página. */
    async listarPresupuestos(
      contexto: ContextoOperativo,
      entrada: EntradaDeListarPresupuestos,
    ): Promise<R<readonly PresupuestoListado[]>> {
      const sucursal = entrada.sucursalId ?? null;
      if (sucursal !== null && !esId(sucursal)) return err("IDENTIFICADOR_INVALIDO");
      const estado = estadoDesdeTexto(entrada.estado);
      if (entrada.estado !== undefined && estado === null) return err("FILTRO_INVALIDO");
      const antes = entrada.antesDeNumero ?? null;
      if (antes !== null && !(Number.isSafeInteger(antes) && antes >= 1)) {
        return err("FILTRO_INVALIDO");
      }
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<readonly PresupuestoListado[]>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, [
            D.listarPresupuestos.accion,
          ]);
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
          const nombres = await tx.presupuestos.nombresDeClientes(contexto.empresaId, [
            ...new Set(filas.map((p) => p.parteId)),
          ]);
          return ok(filas.map((p) => paraLaLectura(p, contexto.ahora, nombres)));
        },
      );
    },

    /** Un presupuesto con las secciones y renglones de su revisión vigente. */
    async verPresupuesto(
      contexto: ContextoOperativo,
      entrada: Readonly<{ presupuestoId: string }>,
    ): Promise<R<FichaDePresupuesto>> {
      if (!esId(entrada.presupuestoId)) return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<FichaDePresupuesto>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, [
            D.verPresupuesto.accion,
          ]);
          if (!previo.ok) return previo;
          const presupuesto = await tx.presupuestos.porId(
            contexto.empresaId,
            entrada.presupuestoId,
          );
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
          const nombres = await tx.presupuestos.nombresDeClientes(contexto.empresaId, [
            presupuesto.parteId,
          ]);
          return ok({
            presupuesto: paraLaLectura(presupuesto, contexto.ahora, nombres),
            ...detalle,
          });
        },
      );
    },
  };
}

export type ConsultasDePresupuestos = ReturnType<typeof crearConsultasDePresupuestos>;
