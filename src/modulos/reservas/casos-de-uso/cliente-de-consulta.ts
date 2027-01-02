import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  crearDirectorioDePartes,
  crearRegistroDePartes,
  type ClienteParecido,
} from "../../clientes/publico";
import type { ConsultaDeAlojamiento } from "../persistencia/repositorio-de-consultas";
import { dejarConstancia, ES_UUID, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { FICHA_NUEVA, type EleccionDeFicha } from "./ficha-del-huesped";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/** Una ficha parecida, con su alta si otra se lee igual (es lo único que las separa). */
export type FichaParecidaDeConsulta = ClienteParecido & Readonly<{ altaEn: Date | null }>;

/**
 * Las fichas de cliente que se parecen a quien consultó (DEC-RES-237): la MISMA regla para avisarlas y para aceptar la
 * elegida. Sin permiso para ver clientes no hay cómo avisar, así que se rechaza.
 */
export async function fichasParecidasDeConsultaEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  consulta: ConsultaDeAlojamiento,
): Promise<R<readonly FichaParecidaDeConsulta[]>> {
  const permiso = await exigirAccion(reglas, "partes.ver", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const directorio = crearDirectorioDePartes();
  const parecidas = await directorio.clientesParecidos(tx, contexto.empresaId, {
    nombre: consulta.nombre,
    telefono: consulta.telefono,
    email: consulta.email,
  });
  const altas = await directorio.fechasDeAlta(
    tx,
    contexto.empresaId,
    parecidas.filter((f) => f.indistinguible).map((f) => f.parteId),
  );
  return ok(parecidas.map((f) => ({ ...f, altaEn: altas.get(f.parteId) ?? null })));
}

export type EntradaDeCrearClienteDeConsulta = Readonly<{
  consultaId: string;
  /** Solo si se avisaron parecidas: el id de una de ellas, o `FICHA_NUEVA`. */
  eleccion?: EleccionDeFicha | undefined;
}>;
export type SalidaDeCrearClienteDeConsulta = Readonly<{
  parteId: string;
  /** `true` si la consulta ya tenía cliente: no se escribió nada. */
  yaEstaba: boolean;
}>;

/**
 * Pasar una consulta a cliente, siempre a mano (guard `consultas.atender`, `partes.ver` y, para una ficha nueva,
 * `partes.crear`). Con parecidas y sin elegir, no escribe (`HAY_FICHAS_PARECIDAS`). La consulta se toma FOR UPDATE: dos
 * a la vez van de a una y la segunda ve el cliente de la primera. No cambia el estado de la consulta.
 */
export function armarCrearClienteDeConsulta(dependencias: DependenciasDeReservas) {
  return async function crearClienteDeConsulta(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearClienteDeConsulta,
  ): Promise<R<SalidaDeCrearClienteDeConsulta>> {
    const { consultaId, eleccion } = entrada;
    const { empresaId } = contexto;
    if (!ES_UUID.test(consultaId)) return err("IDENTIFICADOR_INVALIDO");
    if (eleccion !== undefined && eleccion !== FICHA_NUEVA && !ES_UUID.test(eleccion)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCrearClienteDeConsulta>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, "consultas.atender");
        if (!previo.ok) return previo;
        const consulta = await tx.consultas.bloquear(empresaId, consultaId);
        if (consulta === null) return err("CONSULTA_NO_ENCONTRADA");
        const alcance = await exigirLaSucursal(tx, contexto, consulta.sucursalId);
        if (!alcance.ok) return alcance;
        if (consulta.parteId !== null) return ok({ parteId: consulta.parteId, yaEstaba: true });
        const parecidas = await fichasParecidasDeConsultaEnTx(
          tx,
          contexto,
          dependencias.reglas,
          consulta,
        );
        if (!parecidas.ok) return parecidas;

        let parteId: string;
        let nueva = false;
        if (eleccion !== undefined && eleccion !== FICHA_NUEVA) {
          if (!parecidas.valor.some((f) => f.parteId === eleccion)) {
            return err("FICHA_ELEGIDA_NO_DISPONIBLE");
          }
          parteId = eleccion;
        } else {
          if (eleccion === undefined && parecidas.valor.length > 0) {
            return err("HAY_FICHAS_PARECIDAS");
          }
          const alta = await crearRegistroDePartes().crearEnTx(tx, contexto, dependencias.reglas, {
            idempotencia: consulta.id,
            roles: ["CUSTOMER"],
            naturaleza: "HUMANA",
            nombre: consulta.nombre,
            telefono: consulta.telefono,
            email: consulta.email,
          });
          if (!alta.ok) {
            const error = alta.error;
            if (error === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA");
            if (typeof error === "string" || !("error" in error)) return err("SIN_PERMISO");
            return err("TITULAR_INVALIDO");
          }
          parteId = alta.valor.parteId;
          nueva = true;
        }

        await tx.consultas.vincularParte(empresaId, consulta.id, parteId);
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "CONSULTA_VINCULADA_CON_CLIENTE",
          entidad: "consulta",
          entidadId: consulta.id,
          antes: { parteId: null },
          despues: { parteId, fichaNueva: nueva },
        });
        return ok({ parteId, yaEstaba: false });
      },
    );
  };
}
