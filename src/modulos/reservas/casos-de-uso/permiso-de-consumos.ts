import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { estadiaBloqueada } from "./estadias";
import { traducirErrores } from "./traducir";

/**
 * El «sí o no» por estadía de cargar consumos a la habitación (dueño, 25/12/2026): recepción lo pasa a «no»; volver a «sí» pide `estadias.habilitar_consumos`. Queda quién y cuándo en la
 * constancia; pasarlo a «no» no toca lo ya cargado. Repetirlo (`YA_ESTABA`) no escribe ni audita. Concurrencia: la estadía se toma `FOR UPDATE` y la venta la toma `FOR SHARE`, así pasa
 * una sola cosa primero.
 */

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDelPermisoDeConsumos = Readonly<{ estadiaId: string }>;
export type SalidaDelPermisoDeConsumos = Readonly<{ permiteConsumos: boolean; yaEstaba: boolean }>;

function armar(dependencias: DependenciasDeReservas, accion: ClaveAccion, permite: boolean) {
  return async function cambiar(
    contexto: ContextoOperativo,
    entrada: EntradaDelPermisoDeConsumos,
  ): Promise<R<SalidaDelPermisoDeConsumos>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx: TxDeReservas): Promise<R<SalidaDelPermisoDeConsumos>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, accion);
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          const { id, estado } = actual.valor;
          const antes = await tx.cuentasDeEstadia.permiteConsumos(contexto.empresaId, id);
          if (antes === permite) return ok({ permiteConsumos: permite, yaEstaba: true });
          if (estado !== "CONFIRMADA" && estado !== "EN_CASA") return err("ESTADIA_CERRADA");
          await tx.cuentasDeEstadia.fijarPermisoDeConsumos(contexto.empresaId, id, permite);
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_PERMISO_DE_CONSUMOS_CAMBIADO",
            entidad: "estadia",
            entidadId: id,
            antes: { permiteConsumos: !permite },
            despues: { permiteConsumos: permite },
          });
          return ok({ permiteConsumos: permite, yaEstaba: false });
        },
      ),
      [],
    );
  };
}

export const armarNoPermitirConsumos = (dependencias: DependenciasDeReservas) =>
  armar(dependencias, "estadias.editar", false);

export const armarVolverAPermitirConsumos = (dependencias: DependenciasDeReservas) =>
  armar(dependencias, "estadias.habilitar_consumos", true);
