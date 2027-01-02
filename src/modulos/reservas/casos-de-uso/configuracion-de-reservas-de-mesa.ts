import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { configuracionDeMesaValida } from "../dominio/reservas-de-mesa";
import type { ConfiguracionDeReservaDeMesa } from "../persistencia/repositorio-de-reservas-de-mesa";
import { dejarConstancia, ES_UUID, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { R } from "./reservas-de-mesa-comun";
import { traducirErrores } from "./traducir";

export type EntradaDeConfigurarReservasDeMesa = Readonly<{
  sucursalId: string;
  duracionMinutos: number;
  /** `null`: sin tope. */
  topeDeComensales: number | null;
  /** La versión que se estaba viendo; `null` si la sucursal nunca guardó. */
  version: number | null;
}>;
export type SalidaDeConfigurarReservasDeMesa = Readonly<{
  configuracion: ConfiguracionDeReservaDeMesa;
  yaEstaba: boolean;
}>;

/**
 * La duración y el tope de una sucursal (guard `salon.configurar_reservas_de_mesa`). No toca las reservas ya cargadas. Repetición (`SIN_CAMBIOS`). Dos a la vez: la segunda recibe `VERSION_DESACTUALIZADA`.
 */
export function armarConfigurarReservasDeMesa(dependencias: DependenciasDeReservas) {
  return async function configurarReservasDeMesa(
    contexto: ContextoOperativo,
    entrada: EntradaDeConfigurarReservasDeMesa,
  ): Promise<R<SalidaDeConfigurarReservasDeMesa>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
    const valida = configuracionDeMesaValida(entrada.duracionMinutos, entrada.topeDeComensales);
    if (!valida.ok) return valida;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeConfigurarReservasDeMesa>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "salon.configurar_reservas_de_mesa",
          );
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
          if (!alcance.ok) return alcance;
          const pedida = {
            duracionMinutos: entrada.duracionMinutos,
            topeDeComensales: entrada.topeDeComensales,
          };
          const igual = (c: ConfiguracionDeReservaDeMesa | null): boolean =>
            c !== null &&
            c.duracionMinutos === pedida.duracionMinutos &&
            c.topeDeComensales === pedida.topeDeComensales;
          const antes = await tx.reservasDeMesa.configuracion(empresaId, entrada.sucursalId);
          if (antes !== null && igual(antes)) return ok({ configuracion: antes, yaEstaba: true });
          const escrita = await tx.reservasDeMesa.guardarConfiguracion(
            empresaId,
            entrada.sucursalId,
            {
              ...pedida,
              version: entrada.version,
              por: previo.valor.persona,
              en: contexto.ahora,
            },
          );
          const despues = await tx.reservasDeMesa.configuracion(empresaId, entrada.sucursalId);
          if (!escrita) {
            // Otro ganó: si dejó exactamente lo pedido, esto ya está hecho.
            return despues !== null && igual(despues)
              ? ok({ configuracion: despues, yaEstaba: true })
              : err("VERSION_DESACTUALIZADA");
          }
          if (despues === null) throw new Error("la configuración recién guardada no se lee");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "RESERVAS_DE_MESA_CONFIGURADAS",
            entidad: "configuracion_de_reserva_de_mesa",
            entidadId: entrada.sucursalId,
            ...(antes === null
              ? {}
              : {
                  antes: {
                    duracionMinutos: antes.duracionMinutos,
                    topeDeComensales: antes.topeDeComensales,
                  },
                }),
            despues: pedida,
          });
          return ok({ configuracion: despues, yaEstaba: false });
        },
      ),
      ["SUCURSAL_NO_ENCONTRADA"],
    );
  };
}
