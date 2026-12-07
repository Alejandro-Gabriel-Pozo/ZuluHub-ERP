import type { Importe, ImporteJson } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  sumarDiasCiviles,
  type ErrorDeFechaCivil,
  type FechaCivil,
} from "../../../primitivas/tiempo/fecha-civil";
import type { EstadoConsultado } from "../../cierre/publico";
import { importeDeEntrada, type ErrorDeImporte } from "./importes";
import { validarJornadaACorregir, type ErrorDeJornadaACorregir } from "./movimiento";
import { motivoObligatorio } from "./texto";

/**
 * La «diferencia de jornada cerrada» (DEC-CAJ-115 y DEC-CAJ-116; dueño, 05/12/2026): la corrección de una jornada YA CERRADA como un registro nuevo, que ni la reabre ni
 * la modifica y que NO mueve el efectivo de ninguna sesión (por eso no le aplica el piso de cero: no hay caja que medir). Referencia la jornada y la sesión corregidas y entra en
 * la jornada de HOY de la sucursal o, si hoy ya está cerrada, en la SIGUIENTE. Puro: sin reloj ni azar.
 */

export type DiferenciaArmada = Readonly<{ importe: Importe; motivo: string }>;

/**
 * El importe (con signo, distinto de cero, con tope) y el motivo (obligatorio): las MISMAS reglas que un ajuste de caja, porque son las mismas funciones (`importeDeEntrada` y `motivoObligatorio`: una regla, un lugar). El
 * enlace con la jornada corregida se valida aparte (`validarLaJornadaCorregida`), DESPUÉS de la repetición: la huella no depende del estado de hoy.
 */
export function armarDiferencia(
  entrada: Readonly<{ importe: ImporteJson; motivo: string | null | undefined }>,
): Resultado<DiferenciaArmada, ErrorDeImporte | "MOTIVO_INVALIDO"> {
  const importe = importeDeEntrada(entrada.importe, "CON_SIGNO_NO_CERO");
  if (!importe.ok) return importe;
  const motivo = motivoObligatorio(entrada.motivo);
  if (!motivo.ok) return motivo;
  return ok({ importe: importe.valor, motivo: motivo.valor });
}

/**
 * La fecha de la jornada EN LA QUE ENTRA la diferencia: HOY si la jornada de hoy todavía no está cerrada (abierta, en auditoría o sin actividad) y la SIGUIENTE si ya lo está
 * (DEC-CAJ-116). La base la recalcula y toma la jornada de hoy `FOR SHARE`: cerrar y registrar a la vez se turnan, así que nunca queda dentro de una jornada cerrada.
 */
export function fechaDeEntradaDeLaDiferencia(
  hoy: FechaCivil,
  estadoDeHoy: EstadoConsultado,
): Resultado<FechaCivil, ErrorDeFechaCivil> {
  return estadoDeHoy === "CERRADA" ? sumarDiasCiviles(hoy, 1) : ok(hoy);
}

/**
 * La jornada corregida existe, está `CERRADA` y es ANTERIOR a la fecha en la que entra la diferencia (la misma regla y el mismo orden que el ajuste que corrige una jornada
 * y que el disparador de la base). La sesión corregida es de esa sucursal y de esa jornada: la sucursal sale de la sesión, así que solo se compara la fecha.
 */
export function validarLaJornadaCorregida(
  entrada: Readonly<{
    jornadaCorregida: FechaCivil;
    estadoDeLaJornada: EstadoConsultado;
    fechaDeLaSesionCorregida: FechaCivil;
    fechaDeEntrada: FechaCivil;
  }>,
): Resultado<null, ErrorDeJornadaACorregir | "SESION_NO_ENCONTRADA"> {
  const enlace = validarJornadaACorregir(
    entrada.jornadaCorregida,
    entrada.estadoDeLaJornada === "SIN_ACTIVIDAD" ? null : { estado: entrada.estadoDeLaJornada },
    entrada.fechaDeEntrada,
  );
  if (!enlace.ok) return enlace;
  // Una sesión de otra jornada no es «la sesión corregida»: se trata como una sesión que no existe en ese lugar.
  if (entrada.fechaDeLaSesionCorregida !== entrada.jornadaCorregida) {
    return err("SESION_NO_ENCONTRADA");
  }
  return ok(null);
}
