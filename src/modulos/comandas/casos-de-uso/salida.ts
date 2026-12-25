import type { ContextoOperativo } from "../../../contexto/contexto";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { cuentaPorId, lineaPorId } from "../../ventas/publico";
import { decidirCambiarSalida, type SalidaDeLinea } from "../dominio/envio";
import {
  exigirAlcance,
  exigirJornadaAbierta,
  exigirUuid,
  prepararComando,
  traducir,
} from "./comun";
import { dejarConstanciaDeLinea } from "./constancia-de-linea";
import type { DependenciasDeComandas, TxDeComandas } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeComandas } from "./errores";

type R<S> = Resultado<S, ErrorDeComandas>;

export type EntradaDeCambiarSalida = Readonly<{
  cuentaId: string;
  lineaId: string;
  salida: SalidaDeLinea;
}>;
export type SalidaDeCambiarSalida = Readonly<{ salida: SalidaDeLinea; yaEstaba: boolean }>;

/**
 * `cambiarSalida` (E7 §3.5, D114): «sale ahora / sale después» de un plato, SOLO mientras no se envió (`UPDATE … WHERE envio_id IS NULL`: si otro lo
 * envió a la vez, `LINEA_YA_ENVIADA`). Pedir la salida que ya tiene devuelve `yaEstaba`. Exige la jornada abierta, como agregar.
 */
async function cambiar(
  tx: TxDeComandas,
  dependencias: DependenciasDeComandas,
  contexto: ContextoOperativo,
  entrada: EntradaDeCambiarSalida,
): Promise<R<SalidaDeCambiarSalida>> {
  const { empresaId } = contexto;
  const persona = await prepararComando(
    tx,
    contexto,
    dependencias.reglas,
    accionesDeCaso(DECLARACIONES.cambiarSalida),
  );
  if (!persona.ok) return persona;
  const ids = exigirUuid(entrada.cuentaId, entrada.lineaId);
  if (!ids.ok) return ids;
  if (entrada.salida !== "AHORA" && entrada.salida !== "DESPUES") return err("SALIDA_INVALIDA");
  const cuenta = await cuentaPorId(tx, empresaId, entrada.cuentaId);
  if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  const linea = await lineaPorId(tx, empresaId, entrada.lineaId);
  if (linea === null || linea.cuentaId !== cuenta.id) return err("LINEA_NO_ENCONTRADA");
  const jornada = await exigirJornadaAbierta(tx, contexto, cuenta.sucursalId);
  if (!jornada.ok) return jornada;
  await tx.envios.asegurarFilas(empresaId, cuenta.id, [linea.id]);
  const fila = await tx.envios.filaDeComanda(empresaId, linea.id);
  const decision = decidirCambiarSalida({
    vigente: linea.estado === "VIGENTE",
    envioId: fila === null ? null : fila.envioId,
  });
  if (!decision.ok) return err(decision.error);
  if (fila !== null && fila.salida === entrada.salida) {
    return ok({ salida: entrada.salida, yaEstaba: true });
  }
  if (!(await tx.envios.cambiarSalida(empresaId, linea.id, entrada.salida))) {
    return err("LINEA_YA_ENVIADA");
  }
  const cambio = { cuentaId: cuenta.id, lineaId: linea.id, persona: persona.valor };
  await dejarConstanciaDeLinea(tx, contexto, { ...cambio, que: "SALIDA", salida: entrada.salida });
  return ok({ salida: entrada.salida, yaEstaba: false });
}

export function armarCambiarSalida(dependencias: DependenciasDeComandas) {
  return async function cambiarSalida(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarSalida,
  ): Promise<R<SalidaDeCambiarSalida>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      cambiar(tx, dependencias, contexto, entrada),
    );
    return traducir(resultado);
  };
}
