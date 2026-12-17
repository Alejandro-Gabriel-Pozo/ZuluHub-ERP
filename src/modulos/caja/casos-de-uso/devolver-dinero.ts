import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import {
  importeAJson,
  importeATexto,
  importeCero,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  claveDeLinea,
  decidirDevolucion,
  devolucionRespaldadaPorNota,
  devolucionIdDe,
  huellaDeLaDevolucion,
  validarLineasDeDevolucion,
  type ErrorDeDevolucion,
  type LineaDeDevolucionEntrada,
} from "../dominio/devolucion";
import { decidirPorHuella } from "../dominio/huella";
import { exigirClave, type ErrorDeClave } from "../dominio/idempotencia-de-operacion";
import { motivoObligatorio } from "../dominio/texto";
import type { ErrorAlEgresar } from "../egreso/contrato";
import {
  dejarConstancia,
  exigirAlcance,
  prepararCaso,
  repetirSiOtroGano,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import type { DependenciasDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { escribirDevolucionEnTx, ORIGEN_DE_LA_COBRANZA } from "./devolucion-en-tx";
import { traducirErrores } from "./traducir";

export type EntradaDeDevolverDinero = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, reintento de red) no devuelve la plata dos veces. */
  claveDeIdempotencia: string;
  /** La caja abierta de la sucursal de donde sale la plata. La sucursal sale de la caja, nunca de la pantalla. */
  cajaId: string;
  /** La cobranza del ticket que se devuelve (`ventas.cobranza_de_ticket`). */
  cobranzaId: string;
  /** De 1 a 10 líneas, una por par (medio, cuenta): cada una es un egreso de caja y su acto. Todas o ninguna. */
  lineas: readonly LineaDeDevolucionEntrada[];
  motivo: string;
}>;

export type SalidaDeDevolverDinero = Readonly<{
  devolucionId: string;
  actos: readonly Readonly<{ movimientoDeDineroId: string; movimientoId: string }>[];
  /** Lo que todavía se puede devolver de la cobranza, ya descontado este pedido. */
  quedaPorDevolver: ImporteJson;
  /** `true`: ya se había hecho con esta clave; no se escribió nada. */
  yaExistia: boolean;
}>;

type ErrorPropio =
  | ErrorDeClave
  | ErrorDeDevolucion
  | ErrorAlEgresar
  | "CAJA_NO_ENCONTRADA"
  | "COBRANZA_NO_ENCONTRADA"
  | "COBRANZA_DE_OTRA_SUCURSAL"
  | "SIN_COBRO_PARA_DEVOLVER"
  | "DEVOLUCION_NO_DISPONIBLE"
  /** C2: el ticket está facturado y las notas de crédito AUTORIZADAS no cubren lo ya devuelto más esta devolución. */
  | "DEVOLUCION_REQUIERE_NOTA_DE_CREDITO"
  /** CCB-2 (DEC-CVC-029): un cobro de la cobranza sigue vinculado a un comprobante de venta cargado: primero se desvincula. */
  | "COBRO_CON_FACTURA_VINCULADA"
  | "CLAVE_REUTILIZADA";

export type ErrorAlDevolverDinero =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/** Restricciones que forman parte del contrato (red de seguridad: antes decide el dominio y la base las repite). */
const RESTRICCIONES_ADMITIDAS = [
  "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
  "IMPORTE_INVALIDO",
  "MOTIVO_INVALIDO",
] as const;

/**
 * La restricción con que la base (DM-1, `movimiento_de_dinero_validar_alta`) rechaza una devolución que no cabe en lo cobrado: dos devoluciones a la vez que no caben juntas, la
 * segunda llega acá y es el mismo error que la ayuda temprana. No está en el mapa de `traducirErrores` porque ese mapa es el de las tablas de configuración de caja y su prueba
 * exige que cada nombre exista en ellas.
 */
const TOPE_DE_LA_BASE = "devolucion_supera_lo_cobrado";

/** Las restricciones únicas con las que chocan dos pedidos con la misma clave a la vez: la del egreso y la del acto. */
const UNICAS_DE_LA_DEVOLUCION = [
  "movimiento_caja_clave_uk",
  "movimiento_de_dinero_clave_uk",
  "movimiento_de_dinero_movimiento_uk",
] as const;

/**
 * Devolver dinero de un ticket cobrado, por el medio que corresponde (decisiones del dueño del 26/11/2026 sobre la devolución con medio; DEC-VEN-004). En UNA transacción
 * serializable, con el orden fijo: guard `devoluciones.registrar` y que la empresa opere, la caja y el alcance de su sucursal, validación (clave, motivo, forma de las líneas),
 * idempotencia por clave y huella ANTES de mirar el estado de la sesión o lo devolvible (repetir un pedido ya hecho devuelve lo hecho aunque el tope se haya consumido con él
 * mismo; otra huella con la misma clave → `CLAVE_REUTILIZADA`), la cobranza (existe en la empresa, es de la sucursal de la caja, algo para devolver y la suma no lo supera:
 * ayuda temprana, la cerradura es la base de DM-1) y, por cada línea EN ORDEN, el egreso (`registrarEgresoEnTx`: sesión y jornada abiertas, medio y cuenta válidos) y su acto.
 * Todas las líneas, su auditoría `DEVOLUCION_REGISTRADA` (sin nombres ni datos de tarjeta) o nada. Una línea en efectivo que dejaría el efectivo esperado de la sesión por debajo de cero BLOQUEA toda la devolución (`CAJA_SIN_EFECTIVO_SUFICIENTE`, DEC-CAJ-103; el cliente
 * recupera su plata por otro medio, que no se mide) y no se escribe ninguna línea. C2 (dueño, 17/12/2026; supera a «NO consulta Facturación»): con el ticket FACTURADO, lo ya devuelto con respaldo más esta devolución no puede superar lo acreditado por notas de crédito AUTORIZADAS (`DEVOLUCION_REQUIERE_NOTA_DE_CREDITO`); la excepción exige `sinNotaDeCredito`, el permiso `devoluciones.registrar_sin_nota_de_credito` y el motivo, y deja la constancia `devolucion_sin_nota_de_credito` y su auditoría en la misma transacción. Ticket sin factura: sin cambios.
 */
function armarLaDevolucion({ transacciones, reglas }: DependenciasDeCaja, sinNota: boolean) {
  return async function devolverDinero(
    contexto: ContextoOperativo,
    entrada: EntradaDeDevolverDinero,
  ): Promise<Resultado<SalidaDeDevolverDinero, ErrorAlDevolverDinero>> {
    const { empresaId } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<
            SalidaDeDevolverDinero,
            ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
          >
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            sinNota
              ? DECLARACIONES.devolverDineroSinNotaDeCredito.accion
              : DECLARACIONES.devolverDinero.accion,
          );
          if (!previo.ok) return previo;
          // C2: la variante «sin nota de crédito» pide además el permiso de devolver de siempre (el mínimo privilegio no se salta lo común).
          if (sinNota) {
            const comun = await exigirAccion(reglas, DECLARACIONES.devolverDinero.accion, () =>
              tx.autorizacion.delActor(contexto),
            );
            if (!comun.ok) return comun;
          }
          if (!esUuidCanonico(entrada.cajaId)) return err("CAJA_NO_ENCONTRADA");
          const caja = await tx.cajas.obtener(empresaId, entrada.cajaId);
          if (caja === null) return err("CAJA_NO_ENCONTRADA");
          const alcance = await exigirAlcance(tx, contexto, caja.sucursalId);
          if (!alcance.ok) return alcance;
          const clave = exigirClave(entrada.claveDeIdempotencia);
          if (!clave.ok) return clave;
          const motivo = motivoObligatorio(entrada.motivo);
          if (!motivo.ok) return motivo;
          const forma = validarLineasDeDevolucion(entrada.lineas);
          if (!forma.ok) return forma;
          if (!esUuidCanonico(entrada.cobranzaId)) return err("COBRANZA_NO_ENCONTRADA");

          const devolucionId = devolucionIdDe(clave.valor);
          const huella = huellaDeLaDevolucion({
            cobranzaId: entrada.cobranzaId,
            // La sesión todavía no se conoce al buscar por clave: la huella lleva la caja que pidió quien devuelve.
            sesionId: entrada.cajaId,
            lineas: forma.valor.lineas,
            motivo: motivo.valor,
            sinNotaDeCredito: sinNota,
          });
          const previa = await tx.movimientosDeDinero.porClave(
            empresaId,
            claveDeLinea(clave.valor, 1),
          );
          if (previa !== null) {
            if (decidirPorHuella(previa.huella, huella) === "CLAVE_REUTILIZADA") {
              return err("CLAVE_REUTILIZADA");
            }
            const hechos = await tx.movimientosDeDinero.deLaDevolucion(empresaId, devolucionId);
            return ok({
              devolucionId,
              actos: hechos.map((a) => ({
                movimientoDeDineroId: a.id,
                movimientoId: a.movimientoId as string,
              })),
              quedaPorDevolver: importeAJson(
                await tx.movimientosDeDinero.devolvibleDeOrigen(
                  empresaId,
                  ORIGEN_DE_LA_COBRANZA,
                  entrada.cobranzaId,
                ),
              ),
              yaExistia: true,
            });
          }

          // El ticket de la cobranza se toma `FOR UPDATE` ANTES de calcular lo devolvible (VFCP-10): dos devoluciones del mismo ticket se turnan y la segunda ve lo que dejó la primera. La base
          // (`devolucion_supera_lo_cobrado`) sigue de respaldo. Sin ticket con esa cobranza (`false`) no hay nada que tomar; sin la lectura de la transacción, falla cerrado.
          if (tx.bloquearTicketDeLaCobranza === undefined) return err("DEVOLUCION_NO_DISPONIBLE");
          await tx.bloquearTicketDeLaCobranza(empresaId, entrada.cobranzaId);

          // La cobranza: sin cobros de la empresa no existe (otra empresa es inexistente para esta); con cobros de otra sucursal, no es de esta caja.
          const cobros = await tx.cobros.deOrigen(empresaId, {
            tipo: ORIGEN_DE_LA_COBRANZA,
            id: entrada.cobranzaId,
          });
          if (cobros.length === 0) return err("COBRANZA_NO_ENCONTRADA");
          for (const sesionDelCobro of new Set(cobros.map((c) => c.sesionId))) {
            const sesion = await tx.sesiones.obtener(empresaId, sesionDelCobro);
            if (sesion === null) throw new Error("invariante rota: un cobro sin su sesión");
            if (sesion.sucursalId !== caja.sucursalId) return err("COBRANZA_DE_OTRA_SUCURSAL");
          }
          const devolvible = await tx.movimientosDeDinero.devolvibleDeOrigen(
            empresaId,
            ORIGEN_DE_LA_COBRANZA,
            entrada.cobranzaId,
          );
          if (devolvible.unidades <= 0n) return err("SIN_COBRO_PARA_DEVOLVER");
          const decidida = decidirDevolucion({ devolvible, lineas: entrada.lineas });
          if (!decidida.ok) return decidida;

          // C2: un ticket facturado solo devuelve lo que sus notas de crédito AUTORIZADAS respaldan; lo demás, con el permiso explícito. Sin las lecturas que trae la composición, falla cerrado.
          if (tx.facturacionDeLaCobranza === undefined || tx.devolucionesSinNota === undefined) {
            return err("DEVOLUCION_NO_DISPONIBLE");
          }
          const facturacion = await tx.facturacionDeLaCobranza(empresaId, entrada.cobranzaId);
          if (facturacion === null) return err("COBRANZA_NO_ENCONTRADA");
          let sinNotaUsada = false;
          if (facturacion.facturado) {
            const hechas = (
              await tx.movimientosDeDinero.deDevolucionesDeOrigen(
                empresaId,
                ORIGEN_DE_LA_COBRANZA,
                entrada.cobranzaId,
              )
            ).filter((a) => !a.anulada);
            const conExcepcion = await tx.devolucionesSinNota.deLasDevoluciones(empresaId, [
              ...new Set(
                hechas.flatMap((a) =>
                  a.devuelveOrigen === null ? [] : [a.devuelveOrigen.devolucionId],
                ),
              ),
            ]);
            // Lo ya devuelto CON respaldo: las devoluciones hechas por la excepción no gastan el respaldo de las notas.
            let yaDevueltoConRespaldo = importeCero(ARS);
            for (const acto of hechas) {
              if (
                acto.devuelveOrigen !== null &&
                conExcepcion.has(acto.devuelveOrigen.devolucionId)
              ) {
                continue;
              }
              yaDevueltoConRespaldo = sumar(yaDevueltoConRespaldo, acto.importe);
            }
            const respaldada = devolucionRespaldadaPorNota({
              facturado: true,
              acreditadoFirme: facturacion.acreditadoFirme,
              yaDevueltoConRespaldo,
              estaDevolucion: decidida.valor.total,
            });
            if (!respaldada) {
              if (!sinNota) return err("DEVOLUCION_REQUIERE_NOTA_DE_CREDITO");
              sinNotaUsada = true;
            }
          }

          const escrita = await escribirDevolucionEnTx(tx, contexto, previo.valor.persona, {
            cajaId: entrada.cajaId,
            sucursalDeLaCaja: caja.sucursalId,
            cobranzaId: entrada.cobranzaId,
            claveDelPedido: clave.valor,
            devolucionId,
            huella,
            motivo: motivo.valor,
            lineas: decidida.valor.lineas,
            total: decidida.valor.total,
          });
          if (!escrita.ok) return escrita;
          const { actos } = escrita.valor;
          if (sinNotaUsada && tx.devolucionesSinNota !== undefined) {
            await tx.devolucionesSinNota.insertar({
              empresa: empresaId,
              devolucionId,
              cobranzaId: entrada.cobranzaId,
              importe: decidida.valor.total,
              motivo: motivo.valor,
              autorizadaPor: previo.valor.persona,
              autorizadaEn: contexto.ahora,
            });
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "DEVOLUCION_SIN_NOTA_DE_CREDITO",
              entidad: "movimiento_de_dinero",
              entidadId: (actos[0] as (typeof actos)[number]).movimientoDeDineroId,
              despues: {
                devolucionId,
                cobranzaId: entrada.cobranzaId,
                importeTotal: importeATexto(decidida.valor.total),
                motivo: motivo.valor,
              },
            });
          }
          return ok({
            devolucionId,
            actos,
            quedaPorDevolver: importeAJson(
              await tx.movimientosDeDinero.devolvibleDeOrigen(
                empresaId,
                ORIGEN_DE_LA_COBRANZA,
                entrada.cobranzaId,
              ),
            ),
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

export function armarDevolverDinero(dependencias: DependenciasDeCaja) {
  return armarLaDevolucion(dependencias, false);
}

/**
 * C2 (dueño, 17/12/2026; DEC-VEN-112): la MISMA devolución, pero que sigue aunque el ticket facturado no tenga la nota de crédito que respalde la plata. Exige `devoluciones.registrar_sin_nota_de_credito`
 * (solo gerente por defecto) Y `devoluciones.registrar`; el motivo es obligatorio como siempre y, si la excepción hizo falta, deja la constancia `devolucion_sin_nota_de_credito` (quién, cuándo, cuánto) y
 * la auditoría `DEVOLUCION_SIN_NOTA_DE_CREDITO` en la misma transacción. Si no hizo falta (ticket sin factura o ya respaldado), es una devolución común y no deja constancia.
 */
export function armarDevolverDineroSinNotaDeCredito(dependencias: DependenciasDeCaja) {
  return armarLaDevolucion(dependencias, true);
}
