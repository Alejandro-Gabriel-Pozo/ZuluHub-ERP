import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeAJson, importeATexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  claveDeLinea,
  decidirDevolucion,
  huellaDeLaDevolucionDeUnIngreso,
  validarLineasDeDevolucion,
  type ErrorDeDevolucion,
  type LineaDeDevolucion,
} from "../dominio/devolucion";
import { decidirPorHuella } from "../dominio/huella";
import { exigirClave, type ErrorDeClave } from "../dominio/idempotencia-de-operacion";
import {
  MEDIOS_ADMITIDOS_POR_CATEGORIA,
  ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
} from "../dominio/movimiento-de-dinero";
import { motivoObligatorio } from "../dominio/texto";
import type { ErrorAlEgresar } from "../egreso/contrato";
import { origenDeSalidaPorClave, registrarEgresoEnTx } from "../egreso/egreso-por-origen";
import { exigirOrigenSinVinculo } from "./cobranza-sin-vinculo";
import { exigirIngresoSinAsiento } from "./ingreso-sin-asiento";
import {
  dejarConstancia,
  exigirAlcance,
  prepararCaso,
  repetirSiOtroGano,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import type { DependenciasDeCaja, TxDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { traducirErrores } from "./traducir";

export type EntradaDeDevolverIngresoDeDinero = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, reintento de red) no devuelve la plata dos veces. */
  claveDeIdempotencia: string;
  /** La caja abierta de donde sale la plata. La sucursal sale de la caja, nunca de la pantalla. */
  cajaId: string;
  /** El ingreso que se devuelve (el `movimientoDeDineroId` que devolvió `registrarIngresoDeDinero`). */
  ingresoId: string;
  /** El medio por el que sale la plata: cualquiera activo de la empresa (DEC-CAJ-122), con su cuenta de cobro si el medio la pide. */
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  /** Hasta lo que queda por devolver del ingreso. */
  importe: ImporteJson;
  motivo: string;
}>;

export type SalidaDeDevolverIngresoDeDinero = Readonly<{
  /** El pedido de devolución, para anularlo con `anularDevolucion` (es el id del acto: una devolución de un ingreso tiene un solo acto). */
  devolucionId: string;
  /** El acto de la devolución (sentido SALIDA, categoría DEVOLUCION_DE_UN_COBRO, `devuelve_a` = el ingreso). */
  movimientoDeDineroId: string;
  /** Su egreso de caja. */
  movimientoId: string;
  /** Lo que todavía se puede devolver del ingreso, ya descontado este pedido. */
  quedaPorDevolver: ImporteJson;
  /** `true`: ya se había hecho con esta clave; no se escribió nada. */
  yaExistia: boolean;
}>;

type ErrorPropio =
  | ErrorDeClave
  | ErrorDeDevolucion
  | ErrorAlEgresar
  | "CAJA_NO_ENCONTRADA"
  | "INGRESO_NO_ENCONTRADO"
  | "INGRESO_DE_OTRA_SUCURSAL"
  | "INGRESO_YA_ANULADO"
  | "SIN_COBRO_PARA_DEVOLVER"
  /** T1b (DEC-CCL-013): el ingreso respalda una cobranza a cuenta del cliente: no se devuelve por esta puerta. */
  | "INGRESO_DE_CUENTA_CORRIENTE"
  /** DEC-CVC-029: un cobro del ingreso sigue vinculado a un comprobante de venta cargado: primero se desvincula. */
  | "COBRO_CON_FACTURA_VINCULADA"
  | "CLAVE_REUTILIZADA";

export type ErrorAlDevolverIngresoDeDinero =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/** Restricciones que forman parte del contrato (red de seguridad: antes decide el dominio y la base las repite). */
const RESTRICCIONES_ADMITIDAS = [
  "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
  "IMPORTE_INVALIDO",
  "MOTIVO_INVALIDO",
] as const;

/** La restricción con que la base (0091, `movimiento_de_dinero_validar_alta`) rechaza una devolución que no cabe en lo cobrado: la cerradura real (ver `devolver-dinero.ts`). */
const TOPE_DE_LA_BASE = "devolucion_supera_lo_cobrado";

/** Las restricciones únicas con las que chocan dos pedidos con la misma clave a la vez: la del egreso y la del acto. */
const UNICAS_DE_LA_DEVOLUCION = [
  "movimiento_caja_clave_uk",
  "movimiento_de_dinero_clave_uk",
  "movimiento_de_dinero_movimiento_uk",
] as const;

type DevolucionDeIngresoParaEscribir = Readonly<{
  cajaId: string;
  sucursalDeLaCaja: string;
  ingresoId: string;
  claveDelActo: string;
  huella: string;
  motivo: string;
  linea: LineaDeDevolucion;
}>;

/**
 * El cuerpo de la devolución de un ingreso, en la transacción de quien llama y sin autorizar ni mirar la idempotencia (eso es de quien llama, ANTES): el egreso de caja
 * (`registrarEgresoEnTx`: caja de la sucursal, sesión y jornada abiertas, medio y cuenta válidos, piso de efectivo DEC-CAJ-103), su acto con `devuelve_a` = el ingreso (la base
 * bloquea la entrada y aplica el tope) y la auditoría `INGRESO_DE_DINERO_DEVUELTO` (sin el nombre del tercero: se lee del ingreso, no se copia). Todo o nada.
 */
async function escribirDevolucionDeIngresoEnTx(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  persona: PersonaId,
  d: DevolucionDeIngresoParaEscribir,
): Promise<
  Resultado<Readonly<{ movimientoDeDineroId: string; movimientoId: string }>, ErrorAlEgresar>
> {
  const egreso = await registrarEgresoEnTx(tx, contexto, {
    cajaId: d.cajaId,
    sucursalId: d.sucursalDeLaCaja,
    origen: origenDeSalidaPorClave(d.claveDelActo),
    importe: importeAJson(d.linea.importe),
    motivo: d.motivo,
    medio: {
      medioDePagoId: d.linea.medioDePagoId,
      cuentaDeCobroId: d.linea.cuentaDeCobroId,
      tiposAdmitidos: MEDIOS_ADMITIDOS_POR_CATEGORIA.DEVOLUCION_DE_UN_COBRO,
    },
  });
  if (!egreso.ok) return egreso;
  // El egreso es de ESTE pedido (su clave sale de la del pedido): si ya existía sin acto, la base estaría rota (el acto y el egreso nacen juntos).
  if (egreso.valor.yaExistia)
    throw new Error("invariante rota: un egreso de devolución sin su acto");
  const movimientoDeDineroId = await tx.movimientosDeDinero.insertar({
    empresa: contexto.empresaId,
    sucursalId: sucursalId(d.sucursalDeLaCaja),
    sesionId: egreso.valor.sesionId,
    sentido: "SALIDA",
    importe: d.linea.importe,
    categoria: "DEVOLUCION_DE_UN_COBRO",
    concepto: null,
    motivo: d.motivo,
    terceroNombre: null,
    terceroPersonaId: null,
    referencia: null,
    devuelveA: d.ingresoId,
    movimientoId: egreso.valor.movimientoId,
    claveDeIdempotencia: d.claveDelActo,
    huella: d.huella,
    registradoEn: contexto.ahora,
    registradoPor: persona,
  });
  await dejarConstancia(tx, contexto, persona, {
    accion: "INGRESO_DE_DINERO_DEVUELTO",
    entidad: "movimiento_de_dinero",
    entidadId: movimientoDeDineroId,
    despues: {
      ingresoId: d.ingresoId,
      sesionId: egreso.valor.sesionId,
      medioDePagoId: d.linea.medioDePagoId,
      importe: importeATexto(d.linea.importe),
      motivo: d.motivo,
    },
  });
  return ok({ movimientoDeDineroId, movimientoId: egreso.valor.movimientoId });
}

/**
 * Devolver toda o parte de un ingreso de dinero sin ticket (T1a, PR-D1; plan v3 de Reservas, revisión 3 del dueño 14/12/2026): un PAGO al cliente que sale de la caja abierta de quien
 * devuelve, por cualquier medio, atado al ingreso original. En UNA transacción serializable, con el orden fijo: guard `devoluciones.registrar` (DEC-VEN-004, DEC-CAJ-122) y que la empresa
 * opere, la caja y el alcance de su sucursal, validación (clave, motivo, línea), idempotencia por clave y huella ANTES de mirar el estado (repetir devuelve lo hecho aunque el tope se haya
 * consumido con él mismo; otra huella → `CLAVE_REUTILIZADA`), el ingreso (existe en la empresa, es una ENTRADA, es de la sucursal de la caja), las sesiones del ingreso y de la caja
 * `FOR UPDATE` y el vínculo con un comprobante cargado (DEC-CVC-029), lo devolvible (ayuda temprana) y recién entonces el egreso y su acto. La CERRADURA real es la base: el alta del acto
 * bloquea la entrada y rechaza `devolucion_supera_lo_cobrado` (dos devoluciones a la vez que juntas pasan lo cobrado: entra una). Sin turno abierto en la caja, rechaza (revisión 3: no hay
 * camino alternativo). El mismo día también se puede anular el ingreso; este caso de uso no lo prohíbe.
 */
export function armarDevolverIngresoDeDinero({ transacciones, reglas }: DependenciasDeCaja) {
  return async function devolverIngresoDeDinero(
    contexto: ContextoOperativo,
    entrada: EntradaDeDevolverIngresoDeDinero,
  ): Promise<Resultado<SalidaDeDevolverIngresoDeDinero, ErrorAlDevolverIngresoDeDinero>> {
    const { empresaId } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<
            SalidaDeDevolverIngresoDeDinero,
            ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
          >
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.devolverIngresoDeDinero.accion,
          );
          if (!previo.ok) return previo;
          if (!esUuidCanonico(entrada.cajaId)) return err("CAJA_NO_ENCONTRADA");
          const caja = await tx.cajas.obtener(empresaId, entrada.cajaId);
          if (caja === null) return err("CAJA_NO_ENCONTRADA");
          const alcance = await exigirAlcance(tx, contexto, caja.sucursalId);
          if (!alcance.ok) return alcance;
          const clave = exigirClave(entrada.claveDeIdempotencia);
          if (!clave.ok) return clave;
          const motivo = motivoObligatorio(entrada.motivo);
          if (!motivo.ok) return motivo;
          const forma = validarLineasDeDevolucion([
            {
              medioDePagoId: entrada.medioDePagoId,
              cuentaDeCobroId: entrada.cuentaDeCobroId,
              importe: entrada.importe,
            },
          ]);
          if (!forma.ok) return forma;
          const linea = forma.valor.lineas[0] as LineaDeDevolucion;
          if (!esUuidCanonico(entrada.ingresoId)) return err("INGRESO_NO_ENCONTRADO");

          const claveDelActo = claveDeLinea(clave.valor, 1);
          const huella = huellaDeLaDevolucionDeUnIngreso({
            ingresoId: entrada.ingresoId,
            cajaId: entrada.cajaId,
            linea,
            motivo: motivo.valor,
          });
          const quedaPorDevolver = async () =>
            importeAJson(
              await tx.movimientosDeDinero.devolvibleDeOrigen(
                empresaId,
                ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
                entrada.ingresoId,
              ),
            );
          const previa = await tx.movimientosDeDinero.porClave(empresaId, claveDelActo);
          if (previa !== null) {
            if (decidirPorHuella(previa.huella, huella) === "CLAVE_REUTILIZADA") {
              return err("CLAVE_REUTILIZADA");
            }
            if (previa.movimientoId === null) {
              throw new Error("invariante rota: una devolución sin su egreso");
            }
            return ok({
              devolucionId: previa.id,
              movimientoDeDineroId: previa.id,
              movimientoId: previa.movimientoId,
              quedaPorDevolver: await quedaPorDevolver(),
              yaExistia: true,
            });
          }

          // El ingreso: de otra empresa no existe (RLS y la consulta por empresa); una salida no es un ingreso; de otra sucursal no sale de esta caja (la base también lo exige).
          const ingreso = await tx.movimientosDeDinero.obtener(empresaId, entrada.ingresoId);
          if (ingreso === null || ingreso.sentido !== "ENTRADA")
            return err("INGRESO_NO_ENCONTRADO");
          if (ingreso.sucursalId !== caja.sucursalId) return err("INGRESO_DE_OTRA_SUCURSAL");
          // T1b (DEC-CCL-013): el ingreso de una cobranza a cuenta no se devuelve por esta puerta (la cuenta del cliente seguiría mostrándolo cobrado).
          const sinAsiento = await exigirIngresoSinAsiento(tx, contexto, ingreso.id);
          if (!sinAsiento.ok) return sinAsiento;

          // Las sesiones del ingreso y de la caja `FOR UPDATE` (en orden) y el vínculo con un comprobante cargado, ANTES de medir lo devolvible.
          const sinVinculo = await exigirOrigenSinVinculo(tx, contexto, entrada.cajaId, {
            tipo: ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
            id: ingreso.id,
          });
          if (!sinVinculo.ok) return sinVinculo;

          const devolvible = await tx.movimientosDeDinero.devolvibleDeOrigen(
            empresaId,
            ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
            ingreso.id,
          );
          if (devolvible.unidades <= 0n) {
            return err(
              (await ingresoAnulado(tx, contexto, ingreso.id))
                ? "INGRESO_YA_ANULADO"
                : "SIN_COBRO_PARA_DEVOLVER",
            );
          }
          const decidida = decidirDevolucion({ devolvible, lineas: [entrada] });
          if (!decidida.ok) return decidida;

          const escrita = await escribirDevolucionDeIngresoEnTx(
            tx,
            contexto,
            previo.valor.persona,
            {
              cajaId: entrada.cajaId,
              sucursalDeLaCaja: caja.sucursalId,
              ingresoId: ingreso.id,
              claveDelActo,
              huella,
              motivo: motivo.valor,
              linea,
            },
          );
          if (!escrita.ok) return escrita;
          return ok({
            devolucionId: escrita.valor.movimientoDeDineroId,
            ...escrita.valor,
            quedaPorDevolver: await quedaPorDevolver(),
            yaExistia: false,
          });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DE_LA_DEVOLUCION);
    if (
      !resultado.ok &&
      typeof resultado.error === "object" &&
      "tipo" in resultado.error &&
      resultado.error.tipo === "Check" &&
      resultado.error.restriccion === TOPE_DE_LA_BASE
    ) {
      return err("DEVOLUCION_SUPERA_LO_COBRADO");
    }
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}

/** Un ingreso está anulado cuando todos sus cobros tienen su anulación espejo (se anula entero o nada: `anularIngresoDeDinero`). */
async function ingresoAnulado(
  tx: TxDeCaja,
  contexto: ContextoOperativo,
  ingresoId: string,
): Promise<boolean> {
  const cobros = await tx.cobros.deOrigen(contexto.empresaId, {
    tipo: ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
    id: ingresoId,
  });
  if (cobros.length === 0) return false;
  for (const cobro of cobros) {
    if ((await tx.movimientos.anulacionDe(contexto.empresaId, cobro.cobroId)) === null)
      return false;
  }
  return true;
}
