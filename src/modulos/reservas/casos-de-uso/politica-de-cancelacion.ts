import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { textoDePoliticaDeCancelacionDesdeTexto } from "../../../primitivas/texto/texto-de-politica-de-cancelacion";
import {
  LARGO_MAXIMO_DEL_TEXTO_DE_CANCELACION,
  tramosValidos,
  type TramoDeCancelacion,
} from "../dominio/cancelacion";
import { dejarConstancia, ES_UUID, prepararCaso, type ErrorPrevio } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import { DECLARACIONES_DE_COBRO } from "./declaraciones-de-cobro";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

export type EntradaDeCargarPolitica = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la versión y la clave de idempotencia. */
  id: string;
  sucursalId: string;
  tramos: readonly TramoDeCancelacion[];
  /** El que escribe el hotel para mostrar. */
  texto?: string | undefined;
  /** La versión que la pantalla mostraba (`null`: ninguna, regía la de fábrica). Si ya hay otra más nueva, no se guarda. */
  anteriorId: string | null;
}>;

export type SalidaDeCargarPolitica = Readonly<{ politicaId: string; yaEstaba: boolean }>;

type Fallo =
  | ErrorDeReservas
  | ErrorPrevio
  | "POLITICA_INVALIDA"
  | "CLAVE_REUTILIZADA"
  | "VERSION_DESACTUALIZADA";

const igual = (a: readonly TramoDeCancelacion[], b: readonly TramoDeCancelacion[]): boolean => {
  const clave = (t: readonly TramoDeCancelacion[]) =>
    t
      .map(
        (x) =>
          `${String(x.horasAntes)}:${String(x.porcentajeQueSeDevuelve)}:${x.destinoDeLoNoDevuelto}`,
      )
      .sort()
      .join(",");
  return clave(a) === clave(b);
};

/** El doble clic a la vez, y dos cargas distintas cuya transacción empezó en el mismo microsegundo (la versión se ordena por ese momento). */
const CARRERAS: ReadonlySet<string> = new Set([
  "politica_de_cancelacion_pkey",
  "politica_de_cancelacion_momento_uk",
]);
const REPETICIONES = 3;

const seRepite = (error: Fallo | ErrorDePersistencia): boolean =>
  typeof error === "object" && "restriccion" in error && CARRERAS.has(error.restriccion ?? "");

/**
 * Cargar la política de cancelación de una sucursal (guard `estadias.configurar_cancelacion`; la sucursal en el alcance). Es una versión nueva: la anterior sigue rigiendo las reservas ya cargadas.
 * La versión y sus tramos entran juntos o no entra nada.
 */
export function armarCargarPoliticaDeCancelacion(dependencias: DependenciasDeReservas) {
  return async function cargarPoliticaDeCancelacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarPolitica,
  ): Promise<Resultado<SalidaDeCargarPolitica, Fallo | ErrorDePersistencia>> {
    const anterior = entrada.anteriorId;
    const ids = [entrada.id, entrada.sucursalId, ...(anterior === null ? [] : [anterior])];
    if (!ids.every((v) => typeof v === "string" && ES_UUID.test(v))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const id = entrada.id.toLowerCase();
    const sucursal = entrada.sucursalId.toLowerCase();
    const leido = textoDePoliticaDeCancelacionDesdeTexto(
      entrada.texto ?? "",
      LARGO_MAXIMO_DEL_TEXTO_DE_CANCELACION,
    );
    if (!tramosValidos(entrada.tramos) || !leido.ok) return err("POLITICA_INVALIDA");
    const texto = leido.valor;
    const declaracion = DECLARACIONES_DE_COBRO.cargarPoliticaDeCancelacion;
    const correr = () =>
      dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<Resultado<SalidaDeCargarPolitica, Fallo>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, declaracion.accion);
          if (!previo.ok) return previo;
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(sucursal),
          );
          if (!alcance.ok) return alcance;
          const hecha = await tx.politicasDeCancelacion.porId(contexto.empresaId, id);
          if (hecha !== null) {
            return hecha.sucursalId === sucursal &&
              (hecha.texto ?? "") === texto &&
              igual(hecha.tramos, entrada.tramos)
              ? ok({ politicaId: id, yaEstaba: true })
              : err("CLAVE_REUTILIZADA");
          }
          // Con la transacción serializable, dos que guardan a la vez sobre la misma versión no pueden entrar las dos: una se repite y la encuentra cambiada.
          const vigente = await tx.politicasDeCancelacion.vigente(contexto.empresaId, sucursal);
          if ((vigente?.id ?? null) !== (anterior?.toLowerCase() ?? null)) {
            return err("VERSION_DESACTUALIZADA");
          }
          // Guardar lo mismo que ya rige no crea una versión ni una entrada de auditoría.
          if (
            vigente !== null &&
            (vigente.texto ?? "") === texto &&
            igual(vigente.tramos, entrada.tramos)
          ) {
            return ok({ politicaId: vigente.id, yaEstaba: true });
          }
          await tx.politicasDeCancelacion.insertar(contexto.empresaId, {
            id,
            sucursalId: sucursal,
            texto: texto === "" ? null : texto,
            tramos: entrada.tramos,
            creadaPor: previo.valor.persona,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "POLITICA_DE_CANCELACION_CARGADA",
            entidad: "politica_de_cancelacion",
            entidadId: id,
            despues: {
              sucursalId: sucursal,
              tramos: entrada.tramos.map((t) => ({ ...t })),
              texto,
            },
          });
          return ok({ politicaId: id, yaEstaba: false });
        },
      );
    let hecho = await correr();
    // Perdió una carrera (no quedó nada escrito): se repite. Con la misma clave relee lo hecho; dos cargas en el mismo instante entran una detrás de la otra.
    for (let vez = 0; vez < REPETICIONES && !hecho.ok && seRepite(hecho.error); vez++) {
      hecho = await correr();
    }
    return traducirErrores(hecho, ["CLAVE_REUTILIZADA", "VERSION_DESACTUALIZADA"]);
  };
}
