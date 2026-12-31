import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import type { ImporteJson } from "../../../primitivas/dinero/importe";
import { sucursalId, type SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cajaParaVentas, type ErrorAlConsultarCajasParaCobrar } from "../../caja/publico";
import type { ErrorDeCotizacion } from "../../catalogo/publico";
import {
  aJson,
  calcularLasLineas,
  cuentaId,
  esUuid,
  numeroDeCorreccion,
  unidadDelRenglon,
} from "../casos-de-uso/calculo";
import {
  cotizarVentaRapida,
  type EntradaDeCotizarVentaRapida,
} from "../casos-de-uso/cotizar-venta-rapida";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { CursorDePendientes } from "../persistencia/repositorio-de-lecturas";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";
import { opcionesParaCobrar, type ErrorDeOpcionesParaCobrar } from "./opciones-para-cobrar";
import {
  documentoDelTicket,
  type EntradaDeDocumentoDelTicket,
  type ErrorDeDocumentoDelTicket,
} from "./documento-del-ticket";
import {
  facturarAntesDeCobrarEncendida,
  facturabilidadAhora,
} from "../casos-de-uso/facturar-antes-de-cobrar";
import { exigirPermisoDeFacturarSinCobrar } from "../casos-de-uso/permiso-de-facturar-sin-cobrar";
import { reunirPendientes } from "./pendientes-de-facturar";
import {
  fichaDelTicketDelDia,
  ticketsDelDia,
  type ErrorDeFichaDelTicketDelDia,
  type ErrorDeTicketsDelDia,
} from "./tickets-del-dia";
import type { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";
import { consultaDeInforme, type ErrorDeFiltro } from "./informe-de-anulaciones";
import { ventaDeLaCuenta, type EntradaDeVentaDeLaCuenta } from "./venta-de-la-cuenta";

export type ErrorDeConsultaDeVentas =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeAlcance
  | ErrorDePersistencia
  | ErrorDeCotizacion
  | ErrorAlConsultarCajasParaCobrar
  | ErrorDeOpcionesParaCobrar
  | ErrorDeTicketsDelDia
  | ErrorDeFichaDelTicketDelDia
  | ErrorDeDocumentoDelTicket
  | "IDENTIFICADOR_INVALIDO"
  | "ENTRADA_INVALIDA"
  | "FECHA_INVALIDA"
  | ErrorDeFiltro
  | "CANTIDAD_INVALIDA"
  | "PRODUCTO_SIN_PRECIO"
  | "PRECIO_ABIERTO_NO_PERMITIDO"
  | "IMPORTE_INVALIDO"
  | "CUENTA_NO_ENCONTRADA"
  | "TICKET_NO_ENCONTRADO"
  | "TICKET_NO_FACTURABLE"
  | "SIN_PERMISO_PARA_FACTURAR_SIN_COBRAR"
  | "LIMITE_INVALIDO"
  | "FACTURACION_NO_DISPONIBLE";

type R<S> = Resultado<S, ErrorDeConsultaDeVentas>;

export const MAXIMO_DE_PENDIENTES_POR_PEDIDO = 100;
const PENDIENTES_POR_DEFECTO = 50;
const ACCION: ClaveAccion = "ventas.ver";
const ARS = "ARS";
export type EntradaDeJornadaDeVentas = Readonly<{ sucursalId: string; fechaNegocio: string }>;
export type EntradaDePendientes = Readonly<{
  sucursalId?: string | undefined;
  fechaDesde?: string | undefined;
  fechaHasta?: string | undefined;
  motivo?: "SIN_COMPROBANTE" | "COMPROBANTE_ANULADO" | undefined;
  despuesDe?: CursorDePendientes | undefined;
  limite?: number | undefined;
}>;
export type { EntradaDeCotizarVentaRapida };

type Previo = Readonly<{ alcance: "TODAS" | readonly SucursalId[] }>;

/** El guard (`ventas.ver`), que la empresa opere y el alcance de sucursales de quien pide: lo primero de toda consulta. */
export async function previo(
  tx: TxDeConsultasDeVentas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeConsultasDeVentas,
): Promise<Resultado<Previo, MotivoDeRechazo | EmpresaNoOpera>> {
  const permiso = await exigirAccion(dependencias.reglas, ACCION, () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  return ok({ alcance: await tx.autorizacion.sucursalesDelActor(contexto) });
}

function jornadaDe(entrada: EntradaDeJornadaDeVentas, p: Previo) {
  if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO" as const);
  const fecha = fechaCivilDesdeTexto(entrada.fechaNegocio);
  if (!fecha.ok) return err("FECHA_INVALIDA" as const);
  const sucursal = sucursalId(entrada.sucursalId);
  const alcance = exigirSucursal(p.alcance, sucursal);
  if (!alcance.ok) return alcance;
  return ok({ sucursal, fecha: fecha.valor });
}

function importe(monto: string): ImporteJson {
  return { moneda: ARS, monto };
}

export function crearConsultasDeVentas(dependencias: DependenciasDeConsultasDeVentas) {
  const leer = <T>(
    contexto: ContextoOperativo,
    trabajo: (tx: TxDeConsultasDeVentas, p: Previo) => Promise<R<T>>,
  ) =>
    dependencias.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (tx) => {
        const p = await previo(tx, contexto, dependencias);
        return p.ok ? trabajo(tx, p.valor) : p;
      },
    );

  /** Las consultas de una jornada de una sucursal comparten forma: validan, leen y devuelven filas. */
  const deLaJornada =
    <T>(
      leerFilas: (
        tx: TxDeConsultasDeVentas,
        contexto: ContextoOperativo,
        sucursal: SucursalId,
        fecha: FechaCivil,
      ) => Promise<T>,
    ) =>
    (contexto: ContextoOperativo, entrada: EntradaDeJornadaDeVentas): Promise<R<T>> =>
      leer(contexto, async (tx, p) => {
        const j = jornadaDe(entrada, p);
        if (!j.ok) return j;
        return ok(await leerFilas(tx, contexto, j.valor.sucursal, j.valor.fecha));
      });

  return {
    cotizarVentaRapida: (contexto: ContextoOperativo, entrada: EntradaDeCotizarVentaRapida) =>
      leer(contexto, async (tx, p) => {
        if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
        const alcance = exigirSucursal(p.alcance, sucursalId(entrada.sucursalId));
        if (!alcance.ok) return alcance;
        return cotizarVentaRapida(tx, contexto, entrada);
      }),

    /**
     * Qué mostrar antes de cobrar (E4 §3.11, decisión 145): las cajas activas de la sucursal con su estado (`SIN_SESION`, `ABIERTA`, `EN_CIERRE`) y la
     * jornada de hoy. Lo resuelve caja (`estadoDeCajasParaCobrar`); ventas solo exige `ventas.ver` y la sucursal en el alcance. No escribe.
     */
    estadoDeCajasParaCobrar: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId: string }>,
    ) =>
      leer(contexto, async (tx, p) => {
        if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
        const alcance = exigirSucursal(p.alcance, sucursalId(entrada.sucursalId));
        if (!alcance.ok) return alcance;
        return cajaParaVentas.estadoDeCajasParaCobrar(tx, contexto, entrada.sucursalId);
      }),

    /** Qué ofrecer al cobrar con una caja (K1): medios, cuentas, datos que pide cada medio y marcas. Ver `opciones-para-cobrar.ts`. */
    opcionesParaCobrar: (contexto: ContextoOperativo, entrada: Readonly<{ cajaId: string }>) =>
      leer(contexto, (tx, p) => opcionesParaCobrar(tx, contexto, p.alcance, entrada)),

    ventaDeLaCuenta: (contexto: ContextoOperativo, entrada: EntradaDeVentaDeLaCuenta) =>
      leer(contexto, (tx, p) => ventaDeLaCuenta(tx, contexto, p.alcance, entrada, dependencias)),

    /** El papel del ticket para imprimir (K6). Ver `documento-del-ticket.ts`. */
    documentoDelTicket: (contexto: ContextoOperativo, entrada: EntradaDeDocumentoDelTicket) =>
      leer(contexto, (tx, p) => documentoDelTicket(tx, contexto, p.alcance, entrada, dependencias)),

    fichaDeCuenta: (contexto: ContextoOperativo, entrada: Readonly<{ cuentaId: string }>) =>
      leer(contexto, async (tx, p) => {
        if (!esUuid(entrada.cuentaId)) return err("IDENTIFICADOR_INVALIDO");
        const cuenta = await tx.cuentas.obtener(contexto.empresaId, cuentaId(entrada.cuentaId));
        if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
        const alcance = exigirSucursal(p.alcance, cuenta.sucursalId);
        if (!alcance.ok) return alcance;
        const lineas = await tx.cuentas.lineasDeCuenta(contexto.empresaId, cuenta.id);
        return ok({
          cuentaId: cuenta.id,
          sucursalId: cuenta.sucursalId,
          estado: cuenta.estado,
          etiqueta: cuenta.etiqueta,
          ancla: cuenta.ancla,
          totalProvisorio: aJson(calcularLasLineas(lineas)),
          version: cuenta.version,
          lineas,
        });
      }),

    fichaDeTicket: (contexto: ContextoOperativo, entrada: Readonly<{ ticketId: string }>) =>
      leer(contexto, async (tx, p) => {
        const ficha = await tx.lecturasDeVentas.fichaDeTicket(contexto.empresaId, entrada.ticketId);
        if (ficha === null) return err("TICKET_NO_ENCONTRADO");
        const alcance = exigirSucursal(p.alcance, ficha.ticket.sucursalId);
        if (!alcance.ok) return alcance;
        const t = ficha.ticket;
        return ok({
          ticketId: t.id,
          numero: t.numero,
          numeroDeCorreccion: numeroDeCorreccion(t.ejemplarVigente),
          estado: t.estado,
          fechaNegocio: t.fechaNegocio,
          total: importe(t.total),
          ejemplares: ficha.ejemplares.map((e) => ({
            ejemplarId: e.id,
            tipo: e.tipo,
            numeroDeCorreccion: e.numeroDeEjemplar - 1,
            total: importe(e.total),
            quien: e.creadoPor,
            cuando: e.creadoEn,
            vigente: e.numeroDeEjemplar === t.ejemplarVigente,
          })),
          renglones: ficha.renglonesDelVigente,
          cobranza: ficha.cobranza,
          // Hasta que exista la emisión (E1) todo ticket cobrado está pendiente de facturar (§3.12).
          pendienteDeFacturar: (await facturabilidadAhora(tx, contexto, t)) !== "NO",
        });
      }),

    /** Lo anulado en un período por una sucursal. Permiso propio: ver `informe-de-anulaciones.ts`. */
    informeDeAnulaciones: consultaDeInforme(dependencias),

    ticketsDelDia: (contexto: ContextoOperativo, entrada: Readonly<{ sucursalId: string }>) =>
      leer(contexto, (tx, p) => ticketsDelDia(tx, contexto, dependencias, p.alcance, entrada)),

    fichaDelTicketDelDia: (contexto: ContextoOperativo, entrada: Readonly<{ ticketId: string }>) =>
      leer(contexto, (tx, p) =>
        fichaDelTicketDelDia(tx, contexto, dependencias, p.alcance, entrada),
      ),

    listarTickets: deLaJornada(async (tx, contexto, sucursal, fecha) =>
      (await tx.lecturasDeVentas.ticketsDeLaJornada(contexto.empresaId, sucursal, fecha)).map(
        (t) => ({
          ticketId: t.ticketId,
          cuentaId: t.cuentaId,
          numero: t.numero,
          numeroDeCorreccion: numeroDeCorreccion(t.ejemplarVigente),
          estado: t.estado,
          total: importe(t.totalVigente),
        }),
      ),
    ),

    ticketsDeLaJornada: deLaJornada(async (tx, contexto, sucursal, fecha) =>
      (await tx.lecturasDeVentas.ticketsDeLaJornada(contexto.empresaId, sucursal, fecha)).map(
        (t) => ({
          ...t,
          numeroDeCorreccion: numeroDeCorreccion(t.ejemplarVigente),
        }),
      ),
    ),

    anulacionesDeLaJornada: deLaJornada((tx, contexto, sucursal, fecha) =>
      tx.lecturasDeVentas.anulacionesDeLaJornada(contexto.empresaId, sucursal, fecha),
    ),

    correccionesDeLaJornada: deLaJornada(async (tx, contexto, sucursal, fecha) =>
      (await tx.lecturasDeVentas.correccionesDeLaJornada(contexto.empresaId, sucursal, fecha)).map(
        (c) => ({
          ...c,
          numeroDeCorreccion: numeroDeCorreccion(c.ejemplarVigente),
        }),
      ),
    ),

    cortesiasDeLaJornada: deLaJornada(async (tx, contexto, sucursal, fecha) =>
      (await tx.lecturasDeVentas.cortesiasDeLaJornada(contexto.empresaId, sucursal, fecha)).map(
        (c) => ({
          ...c,
          numeroDeCorreccion: numeroDeCorreccion(c.ejemplarVigente),
        }),
      ),
    ),

    resumenDeVentasDeLaJornada: deLaJornada((tx, contexto, sucursal, fecha) =>
      tx.lecturasDeVentas.resumenDeLaJornada(contexto.empresaId, sucursal, fecha),
    ),

    ticketsPorCobranza: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ cobranzaIds: readonly string[] }>,
    ) =>
      leer(contexto, async (tx, p) => {
        const filas = await tx.lecturasDeVentas.ticketsPorCobranza(
          contexto.empresaId,
          entrada.cobranzaIds,
        );
        // Lo que está fuera del alcance de quien pide no se devuelve (no se distingue de lo inexistente).
        const permitidas = [];
        for (const f of filas) {
          const t = await tx.lecturasDeVentas.fichaDeTicket(contexto.empresaId, f.ticketId);
          if (t !== null && exigirSucursal(p.alcance, t.ticket.sucursalId).ok) {
            permitidas.push({ ...f, numeroDeCorreccion: numeroDeCorreccion(f.ejemplarVigente) });
          }
        }
        return ok(permitidas);
      }),

    ticketsPendientesDeFacturar: (contexto: ContextoOperativo, entrada: EntradaDePendientes) =>
      leer(contexto, async (tx, p) => {
        const limite = entrada.limite ?? PENDIENTES_POR_DEFECTO;
        if (!Number.isInteger(limite) || limite < 1 || limite > MAXIMO_DE_PENDIENTES_POR_PEDIDO) {
          return err("LIMITE_INVALIDO");
        }
        let sucursales: readonly SucursalId[] | null;
        if (entrada.sucursalId !== undefined) {
          if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
          const una = sucursalId(entrada.sucursalId);
          const alcance = exigirSucursal(p.alcance, una);
          if (!alcance.ok) return alcance;
          sucursales = [una];
        } else {
          // Sin sucursal, TODAS las del alcance de quien pide (nunca «todas» si el alcance es una lista).
          sucursales = p.alcance === "TODAS" ? null : p.alcance;
        }
        const desde =
          entrada.fechaDesde === undefined ? null : fechaCivilDesdeTexto(entrada.fechaDesde);
        const hasta =
          entrada.fechaHasta === undefined ? null : fechaCivilDesdeTexto(entrada.fechaHasta);
        if ((desde !== null && !desde.ok) || (hasta !== null && !hasta.ok))
          return err("FECHA_INVALIDA");
        if (
          entrada.despuesDe !== undefined &&
          (!esUuid(entrada.despuesDe.sucursalId) ||
            !fechaCivilDesdeTexto(entrada.despuesDe.fechaNegocio).ok)
        ) {
          return err("IDENTIFICADOR_INVALIDO");
        }
        const base = {
          sucursales,
          fechaDesde: desde === null || !desde.ok ? null : desde.valor,
          fechaHasta: hasta === null || !hasta.ok ? null : hasta.valor,
          conEmitidos: await facturarAntesDeCobrarEncendida(tx, contexto),
        };
        const pagina = await reunirPendientes(tx, contexto, dependencias, base, entrada, limite);
        if (!pagina.ok) return pagina;
        return ok({
          tickets: pagina.valor.tickets.map(({ fila: f, motivo }) => ({
            ticketId: f.ticketId,
            numero: f.numero,
            numeroDeCorreccion: numeroDeCorreccion(f.ejemplarVigente),
            sucursalId: f.sucursalId,
            fechaNegocio: f.fechaNegocio,
            total: importe(f.total),
            cobradoEn: f.cobradoEn,
            motivo,
          })),
          siguiente: pagina.valor.siguiente,
        });
      }),

    ticketParaFacturar: (contexto: ContextoOperativo, entrada: Readonly<{ ticketId: string }>) =>
      leer(contexto, async (tx, p) => {
        const t = await tx.lecturasDeVentas.ticketParaFacturar(
          contexto.empresaId,
          entrada.ticketId,
        );
        if (t === null) return err("TICKET_NO_ENCONTRADO");
        const alcance = exigirSucursal(p.alcance, t.ticket.sucursalId);
        if (!alcance.ok) return alcance;
        // Falla cerrado: cobrado, sí; emitido, con la perilla o como venta a cuenta; de cortesía o anulado, nunca.
        const facturable = await facturabilidadAhora(tx, contexto, t.ticket);
        if (facturable === "NO") return err("TICKET_NO_FACTURABLE");
        if (facturable === "CON_PERMISO_PROPIO") {
          const puede = await exigirPermisoDeFacturarSinCobrar(tx, contexto, dependencias.reglas);
          if (!puede.ok) return puede;
        }
        return ok({
          ticketId: t.ticket.id,
          numero: t.ticket.numero,
          numeroDeCorreccion: numeroDeCorreccion(t.ticket.ejemplarVigente),
          sucursalId: t.ticket.sucursalId,
          clienteParteId: t.ticket.cargadoAParteId,
          ejemplarVigenteId: t.ejemplarVigenteId,
          total: importe(t.total),
          totalVigente: importe(t.total), // `unidadImpresa`, abajo: la unidad que se factura (`null` para la base), como en `emitirComprobanteDeTicket`.
          lineas: t.renglones.map((r) => ({ ...r, unidadImpresa: unidadDelRenglon(r) })),
        });
      }),
  } satisfies Record<keyof typeof DECLARACIONES_DE_CONSULTAS, unknown>;
}

export type ConsultasDeVentas = ReturnType<typeof crearConsultasDeVentas>;
