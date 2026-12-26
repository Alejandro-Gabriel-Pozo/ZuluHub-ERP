import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { cuentaPorId, esUuid } from "../../ventas/publico";
import { ANCLA_DE_MESA } from "../casos-de-uso/cuenta-de-mesa";
import type { DependenciasDeConsultasDeSalon } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";
import type { ErrorDeConsultaDeSalon } from "./previo";

/** `PARTE`: una de las cuentas de una mesa dividida. `ENTERA`: la cuenta de una mesa sin dividir. `null`: no es de una mesa (mostrador u otra cosa). */
export type MesaDeLaCuenta = Readonly<{
  forma: "PARTE" | "ENTERA";
  /** Lleva la parte de un plato compartido entre cuentas: volver a venderlo aparte no cuadra el stock ni el cobro, y no se sugiere. */
  conPlatoCompartido: boolean;
}> | null;

type R = Resultado<MesaDeLaCuenta, ErrorDeConsultaDeSalon>;

/**
 * `mesaDeLaCuenta` (dueño, 26/12/2026; DEC-VEN-156): ¿el ticket que se va a anular es de una mesa? Anularlo no la reabre ni deja volver a cobrar desde ella, y se avisa antes. Guard `mesas.ver` y sin la
 * perilla `salon`: lo ya cobrado en una mesa se avisa aunque el plan cambie. Una cuenta de una sucursal ajena es «no es de una mesa». Solo lee.
 */
export function crearConsultaDeMesaDeLaCuenta(dependencias: DependenciasDeConsultasDeSalon) {
  return {
    mesaDeLaCuenta: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ cuentaId: string }>,
    ): Promise<R> => {
      if (!esUuid(entrada.cuentaId)) return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar<MesaDeLaCuenta, ErrorDeConsultaDeSalon>(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx) => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            DECLARACIONES_DE_CONSULTAS.mesaDeLaCuenta.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const cuenta = await cuentaPorId(tx, contexto.empresaId, entrada.cuentaId);
          if (cuenta === null) return ok(null);
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          if (alcance !== "TODAS" && !alcance.includes(cuenta.sucursalId)) return ok(null);
          const parte = await tx.unionesYDivisiones.divisionPorHija(contexto.empresaId, cuenta.id);
          const forma =
            parte !== null ? "PARTE" : cuenta.ancla?.tipo === ANCLA_DE_MESA ? "ENTERA" : null;
          if (forma === null) return ok(null);
          const lineas = await tx.cuentas.lineasDeCuenta(contexto.empresaId, cuenta.id);
          const compartidos = await tx.cuentas.partesCompartidas(
            contexto.empresaId,
            lineas.filter((l) => l.estado === "VIGENTE").map((l) => l.id),
          );
          return ok({ forma, conPlatoCompartido: compartidos.size > 0 });
        },
      );
    },
  };
}
