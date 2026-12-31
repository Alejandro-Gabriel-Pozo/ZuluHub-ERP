import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { jornadaDeSucursal, type ErrorDeJornadaNoEnAuditoria } from "../../cierre/publico";
import { decidirCorreccionDeMedio, parVigenteDelCobro } from "../dominio/correccion";
import { dejarConstanciaSiLaCorreccionDejaNegativo } from "../egreso/saldo-bajo-cero";
import { decidirPorHuella } from "../dominio/huella";
import {
  exigirClave,
  huellaDeCorreccion,
  type ErrorDeClave,
} from "../dominio/idempotencia-de-operacion";
import { esUuid } from "../dominio/identificadores";
import { validarParDeCobro, type ErrorDeParDeCobro, type ParDeCobro } from "../dominio/medios";
import { motivoObligatorio } from "../dominio/texto";
import {
  dejarConstancia,
  exigirAlcance,
  prepararCaso,
  repetirSiOtroGano,
  UNICAS_DE_LA_CORRECCION,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import type { DependenciasDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { traducirErrores } from "./traducir";

export type EntradaDeCorregirMedioDeCobro = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, reintento de red) no duplica la corrección. */
  claveDeIdempotencia: string;
  cobroId: string;
  /** A qué medio y cuenta pasa el cobro: cualquier otro, activo y compatible (decisión 163). */
  medioDestinoId: string;
  cuentaDestinoId: string | null;
  motivo: string;
  /**
   * El medio y la cuenta que la persona estaba viendo al pedir la corrección: si el vigente ya es otro, se rechaza (`MEDIO_DEL_COBRO_CAMBIO`) en vez de pisar lo que hizo otra persona.
   * La pantalla lo manda siempre (la entrada web lo exige).
   */
  medioVisto?: ParDeCobro | undefined;
}>;

export type SalidaDeCorregirMedioDeCobro = Readonly<{
  correccionId: string;
  /** 1 la primera vez; corregir de nuevo un cobro ya corregido es otra corrección desde el medio vigente (`secuencia + 1`). */
  secuencia: number;
  /** `true`: ya se había hecho con esta clave; no se escribió nada. */
  yaExistia: boolean;
}>;

type ErrorPropio =
  | ErrorDeClave
  | ErrorDeParDeCobro
  | ErrorDeJornadaNoEnAuditoria
  | "COBRO_NO_ENCONTRADO"
  /** El cobro está anulado o devuelto (entero o en parte): moverlo de medio trasladaría plata que ya no está. */
  | "COBRO_SIN_EFECTO"
  /** La caja del cobro se está contando: primero se cancela ese cierre. */
  | "CAJA_DEL_COBRO_EN_CIERRE"
  | "MOTIVO_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "MEDIO_DEL_COBRO_SIN_CAMBIOS"
  /** Otra corrección del mismo cobro se confirmó mientras esta se decidía: el medio vigente ya no es el que vio quien pidió. */
  | Readonly<{ codigo: "MEDIO_DEL_COBRO_CAMBIO"; vigente: ParDeCobro }>;

export type ErrorAlCorregirMedioDeCobro =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/** Errores de restricciones que forman parte del contrato de este caso de uso (red de seguridad: antes decide el dominio). */
const RESTRICCIONES_ADMITIDAS = [
  "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
  "MOTIVO_INVALIDO",
  "COBRO_NO_ENCONTRADO",
  "COBRO_SIN_EFECTO",
  "CAJA_DEL_COBRO_EN_CIERRE",
  "MEDIO_NO_ENCONTRADO",
  "CUENTA_DE_COBRO_NO_ENCONTRADA",
  "MEDIO_DEL_COBRO_SIN_CAMBIOS",
  "MEDIO_INACTIVO",
  "CUENTA_DE_COBRO_NO_ADMITIDA",
  "CUENTA_DE_COBRO_DE_OTRA_SUCURSAL",
  "CUENTA_DE_COBRO_INACTIVA",
  "CUENTA_DE_COBRO_INCOMPATIBLE",
] as const;

const llaveDelPar = (par: ParDeCobro): string =>
  `${par.medioDePagoId}/${par.cuentaDeCobroId ?? ""}`;

/**
 * Corregir el medio de un cobro (e3b §4.3; decisión 163): traslada el IMPORTE COMPLETO del cobro del par (medio, cuenta) vigente a otro
 * cualquiera, con motivo; el cobro original queda como estaba. Con su caja abierta, lo esperado sigue al medio corregido (0267); el arqueo de una caja ya
 * cerrada no cambia. Con la caja contándose se rechaza (`CAJA_DEL_COBRO_EN_CIERRE`). Contexto OPERATIVO con persona, en una transacción serializable, con el orden fijo: guard (`cobros.corregir_medio`,
 * permitido en solo lectura), la empresa opera, el cobro y el alcance sobre SU sucursal (la sucursal sale del cobro, nunca de la pantalla),
 * validación (clave, motivo, identificadores), idempotencia (la clave, ANTES de mirar el estado de la jornada: repetir el pedido devuelve la
 * misma corrección con `yaExistia` y una clave con otro contenido da `CLAVE_REUTILIZADA`), la jornada sin cerrar
 * (`cierre.exigirSinCerrarEnTx`, tomada `FOR SHARE`: el cierre concurrente espera y la que llega después lo encuentra cerrado), y las reglas:
 * el medio vigente no cambió desde que este pedido empezó (`MEDIO_DEL_COBRO_CAMBIO { vigente }`), el destino no es lo ya vigente
 * (`MEDIO_DEL_COBRO_SIN_CAMBIOS`) y es un medio y una cuenta activos y compatibles de la sucursal del cobro.
 * Dos correcciones del mismo cobro a la vez: la clave primaria `(cobro, secuencia)` deja pasar una; la otra repite su transacción, ve el medio
 * nuevo y, como ya no es el que vio al empezar, devuelve `MEDIO_DEL_COBRO_CAMBIO` (no pisa en silencio la decisión de otra persona).
 * La corrección y su auditoría `CORRECCION_DE_MEDIO_REGISTRADA` van en la misma transacción; no llevan la clave ni la huella.
 */
export function armarCorregirMedioDeCobro({ transacciones, reglas }: DependenciasDeCaja) {
  return async function corregirMedioDeCobro(
    contexto: ContextoOperativo,
    entrada: EntradaDeCorregirMedioDeCobro,
  ): Promise<Resultado<SalidaDeCorregirMedioDeCobro, ErrorAlCorregirMedioDeCobro>> {
    const { empresaId, ahora } = contexto;
    // El medio vigente que vio el primer intento de ESTE pedido: si al repetirse la transacción es otro, alguien corrigió el cobro entre medio.
    let vigenteAlEmpezar: string | null = null;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<
            SalidaDeCorregirMedioDeCobro,
            ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
          >
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.corregirMedioDeCobro.accion,
          );
          if (!previo.ok) return previo;
          const cobro = await tx.correcciones.cobroACorregir(empresaId, entrada.cobroId);
          if (cobro === null) return err("COBRO_NO_ENCONTRADO");
          const alcance = await exigirAlcance(tx, contexto, cobro.sucursalId);
          if (!alcance.ok) return alcance;
          // Corregir el cobro que registró OTRA persona pide su permiso (dueño, 29/12/2026, DEC-CAJ-173).
          if (cobro.registradoPor !== previo.valor.persona) {
            const deOtros = await exigirAccion(reglas, "cobros.corregir_medio_de_otros", () =>
              tx.autorizacion.delActor(contexto),
            );
            if (!deOtros.ok) return deOtros;
          }

          const clave = exigirClave(entrada.claveDeIdempotencia);
          if (!clave.ok) return clave;
          const motivo = motivoObligatorio(entrada.motivo);
          if (!motivo.ok) return motivo;
          if (!esUuid(entrada.medioDestinoId)) return err("MEDIO_NO_ENCONTRADO");
          if (entrada.cuentaDestinoId !== null && !esUuid(entrada.cuentaDestinoId)) {
            return err("CUENTA_DE_COBRO_NO_ENCONTRADA");
          }

          const huella = huellaDeCorreccion({
            cobroId: cobro.cobroId,
            medioDestinoId: entrada.medioDestinoId,
            cuentaDestinoId: entrada.cuentaDestinoId,
            motivo: motivo.valor,
          });
          const previa = await tx.correcciones.obtenerPorClave(empresaId, clave.valor);
          if (decidirPorHuella(previa?.huella ?? null, huella) === "CLAVE_REUTILIZADA") {
            return err("CLAVE_REUTILIZADA");
          }
          if (previa !== null) {
            return ok({ correccionId: previa.id, secuencia: previa.secuencia, yaExistia: true });
          }

          const sinCerrar = await jornadaDeSucursal.exigirSinCerrarEnTx(
            tx,
            empresaId,
            cobro.sucursalId,
            cobro.fechaDeNegocio,
          );
          if (!sinCerrar.ok) return sinCerrar;
          // Mientras la caja del cobro se cuenta no se corrige: cambiaría lo esperado debajo de quien cuenta.
          if (cobro.estadoDeSesion === "EN_CIERRE") return err("CAJA_DEL_COBRO_EN_CIERRE");
          // Después de mirar la clave: repetir una corrección ya hecha devuelve lo hecho aunque el cobro se haya devuelto más tarde.
          if (cobro.efecto !== "VIGENTE") return err("COBRO_SIN_EFECTO");

          const vigente = parVigenteDelCobro(cobro.original, cobro.correcciones);
          if (
            entrada.medioVisto !== undefined &&
            llaveDelPar(entrada.medioVisto) !== llaveDelPar(vigente)
          ) {
            return err({ codigo: "MEDIO_DEL_COBRO_CAMBIO", vigente });
          }
          if (vigenteAlEmpezar === null) vigenteAlEmpezar = llaveDelPar(vigente);
          else if (vigenteAlEmpezar !== llaveDelPar(vigente)) {
            return err({ codigo: "MEDIO_DEL_COBRO_CAMBIO", vigente });
          }
          const destino: ParDeCobro = {
            medioDePagoId: entrada.medioDestinoId,
            cuentaDeCobroId: entrada.cuentaDestinoId,
          };
          const correccion = decidirCorreccionDeMedio({
            original: cobro.original,
            correcciones: cobro.correcciones,
            destino,
          });
          if (!correccion.ok) return correccion;

          const medio = await tx.mediosDePago.obtener(empresaId, destino.medioDePagoId);
          const cuenta =
            destino.cuentaDeCobroId === null
              ? null
              : await tx.cuentasDeCobro.obtener(empresaId, destino.cuentaDeCobroId);
          const par = validarParDeCobro({
            medio,
            cuentaDeCobroId: destino.cuentaDeCobroId,
            cuenta,
            sucursalDeLaCaja: cobro.sucursalId,
          });
          if (!par.ok) return par;

          const { antes, despues, secuencia } = correccion.valor;
          const correccionId = await tx.correcciones.insertar({
            empresa: empresaId,
            cobroId: cobro.cobroId,
            secuencia,
            sucursalId: cobro.sucursalId,
            fechaDeNegocio: cobro.fechaDeNegocio,
            antes,
            despues,
            motivo: motivo.valor,
            corregidoEn: ahora,
            corregidoPor: previo.valor.persona,
            claveDeIdempotencia: clave.valor,
            huella,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CORRECCION_DE_MEDIO_REGISTRADA",
            entidad: "correccion_de_medio",
            entidadId: correccionId,
            despues: {
              cobroId: cobro.cobroId,
              secuencia,
              medioAntesId: antes.medioDePagoId,
              cuentaAntesId: antes.cuentaDeCobroId,
              medioDespuesId: despues.medioDePagoId,
              cuentaDespuesId: despues.cuentaDeCobroId,
              importe: importeATexto(cobro.importe),
              motivo: motivo.valor,
            },
          });
          // Sacar un cobro del efectivo de una caja abierta puede dejarla bajo cero: se registra y se sigue (no se traba).
          if (cobro.estadoDeSesion === "ABIERTA") {
            await dejarConstanciaSiLaCorreccionDejaNegativo(tx, contexto, previo.valor.persona, {
              sucursalId: cobro.sucursalId,
              sesionId: cobro.sesionId,
              correccionId,
            });
          }
          return ok({ correccionId, secuencia, yaExistia: false });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DE_LA_CORRECCION);
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}
