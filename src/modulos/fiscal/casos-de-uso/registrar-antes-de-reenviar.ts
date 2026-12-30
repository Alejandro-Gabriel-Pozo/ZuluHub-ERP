import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { ok, err, type Resultado } from "../../../primitivas/resultado/resultado";
import { solicitudId, type ComprobanteId } from "../dominio/identificadores";
import type { ContextoDeSistema } from "./contrato";
import {
  contextoDeSistema,
  opcionesDe,
  type DependenciasDeFacturacion,
} from "./contrato-de-facturacion";
import type { ErrorDeEmision } from "./emision-electronica";
import {
  cerrarEnTx,
  reservarEnTx,
  type ErrorPropioAlCerrar,
  type ErrorPropioAlReservar,
} from "./numeracion-en-tx";
import {
  autorizarElPropioEnTx,
  consultarLosIntentados,
  guardarLasConsultas,
  losPropios,
  numerosDelComprobante,
} from "./resincronizar-registrando";

/**
 * Antes de volver a enviar un comprobante que ya se había pedido, se pregunta a ARCA (dueño, 29/12/2026: «el automático y el botón consultan
 * primero en ARCA y usan la misma clave: nunca dos comprobantes»). Si ARCA lo tiene como nuestro, se registra y no se envía.
 */

export type PasoPrevio =
  | Readonly<{ tipo: "SEGUIR" | "OCUPADA" | "BLOQUEADA" }>
  | Readonly<{ tipo: "REGISTRADO"; numero: bigint }>;

export type ErrorAlRegistrarAntes =
  | ErrorDeEmision
  | EmpresaNoOpera
  | ErrorPropioAlCerrar
  | Exclude<ErrorPropioAlReservar, "SERIE_OCUPADA" | "SERIE_BLOQUEADA">
  | "VERSION_DESACTUALIZADA"
  | ErrorDePersistencia;

export async function registrarSiArcaYaLoTiene(
  dependencias: DependenciasDeFacturacion,
  contexto: ContextoDeSistema,
  comprobanteId: ComprobanteId,
): Promise<Resultado<PasoPrevio, ErrorAlRegistrarAntes>> {
  const { transacciones, emision, reloj } = dependencias;
  const { empresaId } = contexto;

  const lectura = await transacciones.ejecutar({ contexto, soloLectura: true }, async (tx) => {
    const c = await tx.comprobantes.obtener(empresaId, comprobanteId);
    // Lo que no está pendiente lo resuelve la toma (o la reconciliación): acá no hay nada que preguntar.
    if (c === null || c.estado !== "PENDIENTE") return ok(null);
    const intentados = await numerosDelComprobante(tx, contexto, c);
    return ok(intentados.length === 0 ? null : { comprobante: c, intentados });
  });
  if (!lectura.ok) throw new Error("la lectura de los intentos no puede fallar");
  if (lectura.valor === null) return ok({ tipo: "SEGUIR" });
  const { comprobante, intentados } = lectura.valor;

  const consultados = await consultarLosIntentados(
    emision.para(empresaId, comprobante.emisorId, comprobante.ambiente),
    { cuit: comprobante.emisor.cuit, numero: comprobante.emisor.puntoDeVentaNumero },
    comprobante.tipo,
    intentados,
    opcionesDe(dependencias).tiempos,
    () => reloj.ahora(),
  );
  if (!consultados.ok) return consultados;

  const contextoDelRegistro: ContextoDeSistema = {
    ...contextoDeSistema(empresaId, reloj.ahora()),
    personaId: null,
  };
  return transacciones.ejecutar(
    { contexto: contextoDelRegistro },
    async (tx): Promise<Resultado<PasoPrevio, Exclude<ErrorAlRegistrarAntes, ErrorDeEmision>>> => {
      await guardarLasConsultas(tx, empresaId, consultados.valor);
      const [encontrado] = await losPropios(tx, empresaId, consultados.valor);
      if (encontrado === undefined) return ok({ tipo: "SEGUIR" });
      const { numero, propio } = encontrado;
      const actual = await tx.comprobantes.obtener(empresaId, comprobanteId);
      // Cambió mientras se preguntaba: no se envía ni se registra sobre lo viejo; se reintenta.
      if (actual === null || actual.version !== comprobante.version) return ok({ tipo: "OCUPADA" });
      const deLaSerie = {
        puntoDeVentaId: actual.puntoDeVentaId,
        tipo: actual.tipo,
        ambiente: actual.ambiente,
      };
      const serie = await tx.series.obtener(
        empresaId,
        deLaSerie.puntoDeVentaId,
        deLaSerie.tipo,
        deLaSerie.ambiente,
      );
      if (serie === null) throw new Error("un comprobante con intentos sin su serie");
      if (serie.estado === "BLOQUEADA") return ok({ tipo: "BLOQUEADA" });
      // Si la serie todavía no llegó a ese número, se reserva y se cierra como cualquier autorización.
      const hayQueAvanzar = serie.ultimoNumero < numero;
      const solicitud = solicitudId(actual.id);
      if (hayQueAvanzar) {
        const reserva = await reservarEnTx(
          tx,
          contextoDelRegistro,
          { ...deLaSerie, solicitud },
          null,
          opcionesDe(dependencias).numeracion,
        );
        if (!reserva.ok) {
          if (reserva.error === "SERIE_OCUPADA") return ok({ tipo: "OCUPADA" });
          if (reserva.error === "SERIE_BLOQUEADA") return ok({ tipo: "BLOQUEADA" });
          return err(reserva.error);
        }
        if (reserva.valor.tipo === "FALTA_LA_SERIE" || reserva.valor.salida.numero !== numero) {
          throw new Error(
            "la serie no puede quedar a más de un número de un comprobante ya pedido",
          );
        }
      }
      const registrado = await autorizarElPropioEnTx(
        tx,
        contextoDelRegistro,
        actual,
        numero,
        propio,
      );
      if (!registrado.ok) return registrado;
      if (hayQueAvanzar) {
        const cierre = await cerrarEnTx(tx, contextoDelRegistro, {
          ...deLaSerie,
          solicitud,
          numero,
          resultado: {
            tipo: "AUTORIZADO",
            codigo: propio.codigo,
            vence: propio.vence,
            fecha: propio.datos.fecha,
            observaciones: [],
          },
        });
        if (!cierre.ok) return cierre;
      }
      return ok({ tipo: "REGISTRADO", numero });
    },
  );
}
