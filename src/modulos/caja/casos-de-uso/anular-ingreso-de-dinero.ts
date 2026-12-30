import { esPropioDeHoy } from "../propio-de-hoy";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeAJson, importeATexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { esUuidCanonico, type PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { ErrorDeAnulacion } from "../dominio/anulacion";
import { decidirPorHuella } from "../dominio/huella";
import {
  exigirClave,
  huellaDeAnulacion,
  type ErrorDeClave,
} from "../dominio/idempotencia-de-operacion";
import { claveDeAnulacionDeCobroDeIngreso } from "../dominio/ingreso-de-dinero";
import type { ErrorDeEgresoDeEfectivo } from "../dominio/movimiento";
import { ORIGEN_DEL_MOVIMIENTO_DE_DINERO } from "../dominio/movimiento-de-dinero";
import { motivoObligatorio } from "../dominio/texto";
import type { MovimientoConSesion } from "../persistencia/repositorio-de-movimientos";
import { anularMovimientoEnTx } from "./anular-movimiento-en-tx";
import {
  dejarConstancia,
  exigirAlcance,
  prepararCaso,
  repetirSiOtroGano,
  UNICAS_DE_LA_ANULACION,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import type { DependenciasDeCaja, TxDeCaja } from "./contrato";
import { exigirIngresoSinAsiento } from "./ingreso-sin-asiento";
import { DECLARACIONES } from "./declaraciones";
import { traducirErrores } from "./traducir";

export type EntradaDeAnularIngresoDeDinero = Readonly<{
  /** La genera la pantalla al abrir el diálogo: repetir el pedido (doble clic, dos pestañas) no anula dos veces. */
  claveDeIdempotencia: string;
  /** El ingreso (el `movimientoDeDineroId` que devolvió `registrarIngresoDeDinero`). */
  movimientoDeDineroId: string;
  motivo: string;
}>;

export type SalidaDeAnularIngresoDeDinero = Readonly<{
  /** Un movimiento de anulación (el espejo) por cada cobro del ingreso, en el orden de los cobros. */
  anulaciones: readonly string[];
  importe: ImporteJson;
  /** `true`: ya se había anulado con esta clave; no se escribió nada. */
  yaExistia: boolean;
}>;

type ErrorPropio =
  | ErrorDeClave
  | Exclude<ErrorDeAnulacion, "MOVIMIENTO_YA_ANULADO">
  | ErrorDeEgresoDeEfectivo
  | "INGRESO_NO_ENCONTRADO"
  | "INGRESO_YA_ANULADO"
  /** El ingreso ya tiene una devolución: primero se anula la devolución (la base también lo impide). */
  | "INGRESO_CON_DEVOLUCION"
  /** T1b (DEC-CCL-013): el ingreso respalda una cobranza a cuenta del cliente: se anula desde Cuenta corriente. */
  | "INGRESO_DE_CUENTA_CORRIENTE"
  /** Un cobro del ingreso sigue vinculado a un comprobante de venta cargado: primero se desvincula (DEC-CVC-022). */
  | "COBRO_CON_FACTURA_VINCULADA"
  | "CLAVE_REUTILIZADA";

export type ErrorAlAnularIngresoDeDinero =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/** Restricciones que forman parte del contrato (red de seguridad: antes decide el dominio y la base las repite). `MOVIMIENTO_YA_ANULADO` sale como `INGRESO_YA_ANULADO`. */
const RESTRICCIONES_ADMITIDAS = [
  "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
  "MOTIVO_INVALIDO",
  "MOVIMIENTO_YA_ANULADO",
  "COBRO_CON_FACTURA_VINCULADA",
  "INGRESO_DE_CUENTA_CORRIENTE",
] as const;

/**
 * Anular un ingreso de dinero el mismo día (PR-E1; dueño, 18/11/2026, «B = a»): TODOS sus cobros o ninguno, con la misma anulación espejo de siempre (`anularMovimientoEnTx`: mismo medio y
 * cuenta, importe opuesto, motivo obligatorio), en una transacción serializable. Exige `movimientos_caja.anular` (con la regla de siempre: el operador anula solo lo que cargó él;
 * gerente y administrador, cualquiera, con `movimientos_caja.anular_de_otros`; si algún cobro fue en EFECTIVO, además `devoluciones.registrar`, DEC-CAJ-143) y que la sesión del ingreso siga ABIERTA con su jornada abierta (lo exige la base). Es la ÚNICA puerta por la
 * que se anula un cobro con origen `caja.movimiento_de_dinero` (`anulaUnIngresoDeDinero`): la anulación genérica sigue rechazando todo cobro, y un cobro de ticket no se anula desde Caja.
 * CERRADURA Y PISO DE CERO (DEC-CAJ-104): cada espejo de un cobro en efectivo SACA plata, así que `anularMovimientoEnTx` toma la sesión `FOR UPDATE` y rechaza con `CAJA_SIN_EFECTIVO_SUFICIENTE`
 * si dejaría el efectivo por debajo de cero; dos anulaciones a la vez (o una y un egreso) se serializan y quedan UNA. Idempotencia por clave y huella ANTES de mirar el estado (repetir devuelve lo
 * hecho); ya anulado con otra clave → `INGRESO_YA_ANULADO`; con una devolución → `INGRESO_CON_DEVOLUCION`. Los actos no se tocan (solo inserción): el ingreso se lee anulado porque sus cobros lo están.
 * Previene: anular a medias un ingreso en varios medios y anular dos veces por un doble clic. Chequeo: `test/integracion/caja-ingreso-de-dinero.test.ts`.
 */
export function armarAnularIngresoDeDinero({ transacciones, reglas }: DependenciasDeCaja) {
  return async function anularIngresoDeDinero(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularIngresoDeDinero,
  ): Promise<Resultado<SalidaDeAnularIngresoDeDinero, ErrorAlAnularIngresoDeDinero>> {
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<
            SalidaDeAnularIngresoDeDinero,
            ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
          >
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.anularIngresoDeDinero.accion,
          );
          if (!previo.ok) return previo;
          const puedeAnularDeOtros = (
            await exigirAccion(reglas, "movimientos_caja.anular_de_otros", () =>
              tx.autorizacion.delActor(contexto),
            )
          ).ok;
          const puedeDevolver = (
            await exigirAccion(reglas, "devoluciones.registrar", () =>
              tx.autorizacion.delActor(contexto),
            )
          ).ok;
          return anularIngresoDeDineroEnTx(tx, contexto, previo.valor.persona, entrada, {
            puedeAnularDeOtros,
            puedeDevolver,
            admiteElPropioDeHoy: true,
            desdeElLibro: false,
          });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DE_LA_ANULACION);
    const traducida = traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
    if (traducida.ok) return traducida;
    const error = traducida.error;
    return error === "MOVIMIENTO_YA_ANULADO" ? err("INGRESO_YA_ANULADO") : err(error);
  };
}

/**
 * El cuerpo de anular un ingreso de dinero, en la transacción de quien llama y SIN autorizar (quien llama ya exigió su acción y dice si puede anular lo de otros). Lo usan la puerta de Caja
 * (`anularIngresoDeDinero`) y la anulación de una cobranza a cuenta (T1b, desde Cuenta corriente, con `desdeElLibro: true`: el libro lo espeja quien llama, en la misma transacción). Mismas reglas
 * de siempre: idempotencia por clave y huella, todos los cobros o ninguno, el vínculo con un comprobante cargado y el piso de cero del efectivo.
 */
export async function anularIngresoDeDineroEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeAnularIngresoDeDinero,
  opciones: Readonly<{
    puedeAnularDeOtros: boolean;
    /** Tiene el permiso de devolver: sin él no se anula un ingreso en efectivo (DEC-CAJ-143). */
    puedeDevolver: boolean;
    /** Solo la puerta de Caja: lo propio del día en efectivo se anula sin el permiso de devolver (DEC-CAJ-160). Las señas y la cuenta corriente no. */
    admiteElPropioDeHoy?: boolean;
    desdeElLibro: boolean;
  }>,
): Promise<
  Resultado<SalidaDeAnularIngresoDeDinero, ErrorPropio | ErrorDeAlcance | MotivoDeRechazo>
> {
  const { empresaId } = contexto;
  const clave = exigirClave(entrada.claveDeIdempotencia);
  if (!clave.ok) return clave;
  const motivo = motivoObligatorio(entrada.motivo);
  if (!motivo.ok) return motivo;
  if (!esUuidCanonico(entrada.movimientoDeDineroId)) return err("INGRESO_NO_ENCONTRADO");

  const acto = await tx.movimientosDeDinero.obtener(empresaId, entrada.movimientoDeDineroId);
  if (acto === null || acto.sentido !== "ENTRADA") return err("INGRESO_NO_ENCONTRADO");
  const alcance = await exigirAlcance(tx, contexto, acto.sucursalId);
  if (!alcance.ok) return alcance;

  // Los cobros del acto, por orden: el cuadre de la base garantiza que suman su importe y que son de su sesión; si no cierra, la base está rota y falla cerrado.
  const cobros = await tx.cobros.deOrigen(empresaId, {
    tipo: ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
    id: acto.id,
  });
  if (cobros.length === 0) throw new Error("invariante rota: un ingreso sin cobros");
  const originales: MovimientoConSesion[] = [];
  for (const cobro of cobros) {
    const original = await tx.movimientos.obtener(empresaId, cobro.cobroId);
    if (original === null || original.sesionId !== acto.sesionId) {
      throw new Error("invariante rota: un cobro de un ingreso fuera de su sesión");
    }
    originales.push(original);
  }

  // Idempotencia: la anulación del cobro 1 con esta clave. Misma huella → lo hecho; otra → `CLAVE_REUTILIZADA`.
  const huellaDelCobro = (original: MovimientoConSesion) =>
    huellaDeAnulacion({ movimientoId: original.id, motivo: motivo.valor });
  const claves = originales.map((_, i) => claveDeAnulacionDeCobroDeIngreso(clave.valor, i + 1));
  const previa = await tx.movimientos.obtenerPorClave(empresaId, claves[0] as string);
  if (previa !== null) {
    const repeticion = decidirPorHuella(
      previa.huella,
      huellaDelCobro(originales[0] as MovimientoConSesion),
    );
    if (repeticion === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA");
    const hechas: string[] = [];
    for (const claveDelCobro of claves) {
      const hecha = await tx.movimientos.obtenerPorClave(empresaId, claveDelCobro);
      if (hecha === null) {
        throw new Error("invariante rota: una anulación de ingreso a medias");
      }
      hechas.push(hecha.id);
    }
    return ok({
      anulaciones: hechas,
      importe: importeAJson(acto.importe),
      yaExistia: true,
    });
  }
  for (const original of originales) {
    if ((await tx.movimientos.anulacionDe(empresaId, original.id)) !== null) {
      return err("INGRESO_YA_ANULADO");
    }
  }
  // Un ingreso con una devolución no se anula (la base también lo impide): primero se anula la devolución.
  if ((await tx.movimientosDeDinero.devueltoDe(empresaId, acto.id)).unidades > 0n) {
    return err("INGRESO_CON_DEVOLUCION");
  }
  // T1b (DEC-CCL-013): el ingreso de una cobranza a cuenta solo se anula desde Cuenta corriente (que espeja el libro en la misma transacción).
  if (!opciones.desdeElLibro) {
    const sinAsiento = await exigirIngresoSinAsiento(tx, contexto, acto.id);
    if (!sinAsiento.ok) return sinAsiento;
  }

  // Anular un ingreso en efectivo saca plata de la caja en los papeles: pide el permiso de devolver (DEC-CAJ-143), salvo lo que la misma persona cargó hoy (DEC-CAJ-160). Antes de escribir.
  if (!opciones.puedeDevolver && (await tieneEfectivo(tx, empresaId, originales))) {
    const sesion =
      opciones.admiteElPropioDeHoy === true
        ? await tx.sesiones.obtener(empresaId, acto.sesionId)
        : null;
    const cargado = { por: acto.registradoPor, en: acto.registradoEn };
    if (sesion === null || !esPropioDeHoy(cargado, persona, contexto.ahora, sesion)) {
      return err("SIN_PERMISO");
    }
  }

  const { puedeAnularDeOtros } = opciones;
  const anulaciones: string[] = [];
  for (const [i, original] of originales.entries()) {
    const anulada = await anularMovimientoEnTx(tx, contexto, persona, {
      original,
      claveDeIdempotencia: claves[i] as string,
      huella: huellaDelCobro(original),
      motivo: motivo.valor,
      puedeAnularDeOtros,
      anulaUnIngresoDeDinero: true,
      constanciaExtra: { movimientoDeDineroId: acto.id },
    });
    if (!anulada.ok) {
      const error = anulada.error;
      return error === "MOVIMIENTO_YA_ANULADO" ? err("INGRESO_YA_ANULADO") : err(error);
    }
    anulaciones.push(anulada.valor.anulacionId);
  }
  await dejarConstancia(tx, contexto, persona, {
    accion: "INGRESO_DE_DINERO_ANULADO",
    entidad: "movimiento_de_dinero",
    entidadId: acto.id,
    despues: {
      sesionId: acto.sesionId,
      cobros: originales.length,
      importe: importeATexto(acto.importe),
      motivo: motivo.valor,
    },
  });
  return ok({ anulaciones, importe: importeAJson(acto.importe), yaExistia: false });
}

/** ¿Algún cobro del ingreso fue en efectivo? (un medio que no se encuentra es una base rota: falla cerrado). */
async function tieneEfectivo(
  tx: TxDeCaja,
  empresa: ContextoOperativo["empresaId"],
  originales: readonly MovimientoConSesion[],
): Promise<boolean> {
  for (const original of originales) {
    const medio = await tx.mediosDePago.obtener(empresa, original.medioDePagoId);
    if (medio === null) throw new Error("invariante rota: un cobro sin su medio de pago");
    if (medio.tipo === "EFECTIVO") return true;
  }
  return false;
}
