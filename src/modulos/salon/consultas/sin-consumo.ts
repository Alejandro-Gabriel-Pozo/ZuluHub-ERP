import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import { exigirPerilla } from "../../../capacidades/planes/derechos";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { esUuid } from "../../ventas/publico";
import type { CerradasDeUnaPersonaEnUnDia } from "../persistencia/repositorio-de-cierres-sin-consumo";
import type { DependenciasDeConsultasDeSalon } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";
import type { ErrorDeConsultaDeSalon } from "./previo";

export type { CerradasDeUnaPersonaEnUnDia };

export type EntradaDeCerradasSinConsumo = Readonly<{
  sucursalId: string;
  /** Jornadas `AAAA-MM-DD`, las dos incluidas. */
  desde: string;
  hasta: string;
}>;

type R = Resultado<
  readonly CerradasDeUnaPersonaEnUnDia[],
  ErrorDeConsultaDeSalon | "FILTRO_INVALIDO" | "FECHAS_INVERTIDAS"
>;

/**
 * `cerradasSinConsumo` (DEC-SAL-021): cuántas cuentas cerró sin consumo cada persona en cada jornada, de UNA sucursal. Guard `salon.cerrar_sin_consumo` (lo ve quien puede cerrarlas), que la empresa opere,
 * la perilla `salon` y el alcance de sucursales de quien mira. Solo lee.
 */
export function crearConsultaDeCerradasSinConsumo(dependencias: DependenciasDeConsultasDeSalon) {
  return {
    cerradasSinConsumo: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeCerradasSinConsumo,
    ): Promise<R> => {
      if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
      const desde = fechaCivilDesdeTexto(entrada.desde);
      const hasta = fechaCivilDesdeTexto(entrada.hasta);
      if (!desde.ok || !hasta.ok) return err("FILTRO_INVALIDO");
      return dependencias.transacciones.ejecutar<
        readonly CerradasDeUnaPersonaEnUnDia[],
        ErrorDeConsultaDeSalon | "FECHAS_INVERTIDAS"
      >({ contexto, aislamiento: "read committed", soloLectura: true }, async (tx) => {
        const permiso = await exigirAccion(
          dependencias.reglas,
          DECLARACIONES_DE_CONSULTAS.cerradasSinConsumo.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        const opera = comprobarQueOpera(
          contexto.empresaId,
          await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
        );
        if (!opera.ok) return opera;
        const incluido = exigirPerilla(await tx.derechos.deLaEmpresa(contexto), "salon", {
          empresaId: contexto.empresaId,
        });
        if (!incluido.ok) return incluido;
        const sucursal = sucursalId(entrada.sucursalId);
        const permitida = exigirSucursal(
          await tx.autorizacion.sucursalesDelActor(contexto),
          sucursal,
        );
        if (!permitida.ok) return permitida;
        // Recién acá: a quien no puede ver el reporte no se le cuenta nada de lo que pidió.
        if (desde.valor > hasta.valor) return err("FECHAS_INVERTIDAS");
        return ok(
          await tx.cierresSinConsumo.porDiaYPersona(
            contexto.empresaId,
            sucursal,
            desde.valor,
            hasta.valor,
          ),
        );
      });
    },
  };
}
