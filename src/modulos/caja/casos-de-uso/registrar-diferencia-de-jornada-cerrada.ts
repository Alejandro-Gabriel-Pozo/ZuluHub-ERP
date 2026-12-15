import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeATexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  fechaCivilDesdeTexto,
  type ErrorDeFechaCivil,
} from "../../../primitivas/tiempo/fecha-civil";
import { fechaDeNegocio, type ErrorDeJornada } from "../../../primitivas/tiempo/fecha-de-negocio";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { jornadaDeSucursal } from "../../cierre/publico";
import { datosDeJornada } from "../../empresas/publico";
import {
  armarDiferencia,
  fechaDeEntradaDeLaDiferencia,
  validarLaJornadaCorregida,
} from "../dominio/diferencia-de-jornada";
import { decidirPorHuella } from "../dominio/huella";
import {
  exigirClave,
  huellaDeDiferenciaDeJornada,
  type ErrorDeClave,
} from "../dominio/idempotencia-de-operacion";
import type { ErrorDeImporte } from "../dominio/importes";
import { validarParDeCobro, type ErrorDeParDeCobro } from "../dominio/medios";
import type { ErrorDeJornadaACorregir } from "../dominio/movimiento";
import {
  cargarSesion,
  dejarConstancia,
  prepararCaso,
  repetirSiOtroGano,
  UNICAS_DE_LA_DIFERENCIA_DE_JORNADA,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import type { DependenciasDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { traducirErrores } from "./traducir";

export type EntradaDeRegistrarDiferenciaDeJornadaCerrada = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, reintento de red) no duplica la diferencia, ni siquiera después del cierre de hoy. */
  claveDeIdempotencia: string;
  /** Una sesión de la jornada que se corrige: de ella salen la sucursal y el alcance de quien pide. */
  sesionCorregidaId: string;
  /** `YYYY-MM-DD`: la jornada ya cerrada que se corrige. */
  jornadaCorregida: string;
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  /** Con signo y distinto de cero. No cambia el efectivo de ninguna sesión. */
  importe: ImporteJson;
  motivo: string;
}>;

export type SalidaDeRegistrarDiferenciaDeJornadaCerrada = Readonly<{
  diferenciaId: string;
  /** La fecha de la jornada en la que entra: hoy, o la siguiente si hoy ya estaba cerrada (DEC-CAJ-116). `null` si ya existía (no se recalcula). */
  fechaDeEntrada: string | null;
  /** `true`: ya se había registrado con esta clave; no se escribió nada. */
  yaExistia: boolean;
}>;

type ErrorPropio =
  | ErrorDeClave
  | ErrorDeImporte
  | ErrorDeJornada
  | ErrorDeFechaCivil
  | ErrorDeJornadaACorregir
  | ErrorDeParDeCobro
  | "MOTIVO_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "SESION_NO_ENCONTRADA"
  | "SUCURSAL_NO_ENCONTRADA";

export type ErrorAlRegistrarDiferenciaDeJornadaCerrada =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/** Errores de restricciones que forman parte del contrato de este caso de uso (red de seguridad: antes decide el dominio). */
const RESTRICCIONES_ADMITIDAS = [
  "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
  "IMPORTE_INVALIDO",
  "MOTIVO_INVALIDO",
  "SESION_NO_ENCONTRADA",
  "MEDIO_NO_ENCONTRADO",
  "CUENTA_DE_COBRO_NO_ENCONTRADA",
  "JORNADA_A_CORREGIR_NO_ENCONTRADA",
  "JORNADA_A_CORREGIR_NO_CERRADA",
  "JORNADA_A_CORREGIR_NO_ANTERIOR",
] as const;

/**
 * Corregir una jornada YA CERRADA sin reabrirla ni modificarla (DEC-CAJ-115 y DEC-CAJ-116; dueño, 05/12/2026): un registro nuevo, la «diferencia de jornada cerrada», con motivo
 * obligatorio, quién y cuándo, que referencia la jornada y la sesión corregidas. Mismo permiso que un ajuste (`movimientos_caja.ajustar`: gerente y administrador). Contexto
 * OPERATIVO con persona, en una transacción serializable, con el orden fijo: guard, la empresa opera, la sesión corregida (con alcance de sucursal), validación (clave, importe,
 * motivo, fecha), idempotencia (la clave, ANTES de mirar el estado: repetir el pedido, incluso después de que hoy cerró, devuelve `yaExistia`), la jornada corregida (existe,
 * `CERRADA`, anterior a la de entrada; la sesión es de esa jornada) y el medio y la cuenta (activos, compatibles, de la sucursal).
 * NO mueve el efectivo de ninguna sesión: no inserta ningún movimiento de caja, no toma la cerradura de ninguna sesión y NO mide el piso de cero (no hay caja abierta que medir).
 * La jornada en la que entra: la de HOY de la sucursal o, si hoy ya está cerrada, la siguiente; la base la recalcula y toma la jornada de hoy `FOR SHARE`, así que cerrar y
 * registrar a la vez se turnan (bajo SERIALIZABLE, la que llega tarde se reintenta con el estado nuevo). La diferencia y su auditoría `DIFERENCIA_DE_JORNADA_REGISTRADA` van en la
 * misma transacción; la constancia no lleva la clave ni la huella.
 */
export function armarRegistrarDiferenciaDeJornadaCerrada({
  transacciones,
  reglas,
}: DependenciasDeCaja) {
  return async function registrarDiferenciaDeJornadaCerrada(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarDiferenciaDeJornadaCerrada,
  ): Promise<
    Resultado<
      SalidaDeRegistrarDiferenciaDeJornadaCerrada,
      ErrorAlRegistrarDiferenciaDeJornadaCerrada
    >
  > {
    const { empresaId, ahora } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<
            SalidaDeRegistrarDiferenciaDeJornadaCerrada,
            ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
          >
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.registrarDiferenciaDeJornadaCerrada.accion,
          );
          if (!previo.ok) return previo;
          const sesion = await cargarSesion(tx, contexto, entrada.sesionCorregidaId);
          if (!sesion.ok) return sesion;
          const clave = exigirClave(entrada.claveDeIdempotencia);
          if (!clave.ok) return clave;
          // Una fecha que no es una fecha del calendario no puede ser una jornada que existe.
          const jornada = fechaCivilDesdeTexto(entrada.jornadaCorregida);
          if (!jornada.ok) return err("JORNADA_A_CORREGIR_NO_ENCONTRADA");
          const diferencia = armarDiferencia({ importe: entrada.importe, motivo: entrada.motivo });
          if (!diferencia.ok) return diferencia;

          const huella = huellaDeDiferenciaDeJornada({
            sesionId: sesion.valor.id,
            jornadaCorregida: jornada.valor,
            medioDePagoId: entrada.medioDePagoId,
            cuentaDeCobroId: entrada.cuentaDeCobroId,
            importe: diferencia.valor.importe,
            motivo: diferencia.valor.motivo,
          });
          const previa = await tx.diferenciasDeJornada.obtenerPorClave(empresaId, clave.valor);
          const repeticion = decidirPorHuella(previa?.huella ?? null, huella);
          if (repeticion === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA");
          if (previa !== null) {
            return ok({ diferenciaId: previa.id, fechaDeEntrada: null, yaExistia: true });
          }

          // La jornada de hoy de la sucursal (zona de la empresa y corte de la sucursal, leídos en ESTA transacción) y su estado: de ahí sale la jornada en la que entra.
          const datos = await datosDeJornada(tx, sesion.valor.sucursalId);
          if (!datos.ok) return datos;
          const hoy = fechaDeNegocio(ahora, datos.valor.zonaHoraria, datos.valor.horaDeCorte);
          if (!hoy.ok) return hoy;
          const estadoDeHoy = await jornadaDeSucursal.estadoDeJornada(
            tx,
            empresaId,
            sesion.valor.sucursalId,
            hoy.valor,
          );
          const entra = fechaDeEntradaDeLaDiferencia(hoy.valor, estadoDeHoy);
          if (!entra.ok) return entra;

          const estadoDeLaJornada = await jornadaDeSucursal.estadoDeJornada(
            tx,
            empresaId,
            sesion.valor.sucursalId,
            jornada.valor,
          );
          const enlace = validarLaJornadaCorregida({
            jornadaCorregida: jornada.valor,
            estadoDeLaJornada,
            fechaDeLaSesionCorregida: sesion.valor.fechaDeNegocio,
            fechaDeEntrada: entra.valor,
          });
          if (!enlace.ok) return enlace;

          const medio = await tx.mediosDePago.obtener(empresaId, entrada.medioDePagoId);
          const cuenta =
            entrada.cuentaDeCobroId === null
              ? null
              : await tx.cuentasDeCobro.obtener(empresaId, entrada.cuentaDeCobroId);
          const par = validarParDeCobro({
            medio,
            cuentaDeCobroId: entrada.cuentaDeCobroId,
            cuenta,
            sucursalDeLaCaja: sesion.valor.sucursalId,
          });
          if (!par.ok) return par;

          const diferenciaId = await tx.diferenciasDeJornada.insertar({
            empresa: empresaId,
            sucursalId: sesion.valor.sucursalId,
            jornadaCorregida: jornada.valor,
            sesionCorregidaId: sesion.valor.id,
            medioDePagoId: entrada.medioDePagoId,
            cuentaDeCobroId: entrada.cuentaDeCobroId,
            importe: diferencia.valor.importe,
            motivo: diferencia.valor.motivo,
            fechaDeRegistro: entra.valor,
            registradoEn: ahora,
            registradoPor: previo.valor.persona,
            claveDeIdempotencia: clave.valor,
            huella,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "DIFERENCIA_DE_JORNADA_REGISTRADA",
            entidad: "diferencia_de_jornada_cerrada",
            entidadId: diferenciaId,
            despues: {
              sesionCorregidaId: sesion.valor.id,
              jornadaCorregida: jornada.valor,
              medioDePagoId: entrada.medioDePagoId,
              cuentaDeCobroId: entrada.cuentaDeCobroId,
              importe: importeATexto(diferencia.valor.importe),
              motivo: diferencia.valor.motivo,
              fechaDeEntrada: entra.valor,
            },
          });
          return ok({ diferenciaId, fechaDeEntrada: entra.valor, yaExistia: false });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DE_LA_DIFERENCIA_DE_JORNADA);
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}
