import { useContext } from "react";
import { texto as textoDelCatalogo } from "../../../../src/capacidades/vocabulario/vocabulario";
import { Icono } from "../iconos/Icono";
import { YaHayFranja } from "./FranjaDelArmazon.cliente";
import { useHaySinConfirmar } from "./envios-sin-confirmar";
import { useHayPendientes } from "./pendientes-de-confirmar";
import { useEnLinea } from "./useEnLinea";
import estilos from "./FranjaSinConexion.module.css";

export type PropsDeFranjaSinConexion = Readonly<{
  /** El texto ya resuelto («Sin conexión. Cuando vuelva, podés seguir: no se envió nada.»). */
  texto: string;
}>;

/**
 * Franja fija mientras no hay conexión. No se puede descartar: se va sola cuando vuelve la red. Los
 * botones de enviar quedan deshabilitados con su motivo (`useEnvioConClave`); la venta en curso queda
 * en pantalla y nada se guarda para enviar después (no hay modo sin conexión).
 */
export function FranjaSinConexion({ texto }: PropsDeFranjaSinConexion) {
  const enLinea = useEnLinea();
  // Con algo mandado sin confirmar no se puede decir que no se envió nada (dueño, 28/12/2026; DEC-VEN-166).
  const enHojas = useHaySinConfirmar();
  const salidos = useHayPendientes();
  const sinConfirmar = enHojas || salidos;
  const repetida = useContext(YaHayFranja);
  if (enLinea || repetida) return null;
  return (
    <div className={estilos["franja"]} role="status">
      <Icono clave="sin-conexion" tamano="medio" decorativo />
      <span>{sinConfirmar ? textoDelCatalogo({}, "error.envio_sin_respuesta") : texto}</span>
    </div>
  );
}
