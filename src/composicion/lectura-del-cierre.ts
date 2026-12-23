import {
  cuentaAdmitidaPorMedio,
  TIPOS_DE_CUENTA,
  TIPOS_DE_MEDIO,
  type TipoDeCuenta,
  type TipoDeMedio,
} from "../modulos/caja/publico";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  CierreParaLaPantalla,
  MedioParaCorregir,
} from "../capacidades/experiencia/vista-del-cierre";
import { ARS } from "../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { FECHA_CIVIL_MINIMA } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { cajasDelDia } from "./cajas-del-dia";
import { correrYTraducir } from "./errores-de-cierre";
import type { Web } from "./web";

/**
 * LEER «Cierre del día» (X5; maqueta aceptada `cierre-del-dia.html`, tres pasos; `Pedernal-docs/11-especificaciones/conceptos/pantalla-cierre-del-dia.md`): la jornada con todo lo que muestra
 * la pantalla. Vive acá (no en `apps/web`) para probarse con la base real sin levantar Next: la página resuelve el CONTEXTO (persona, empresa) y la SUCURSAL (la elegida en el dispositivo y
 * validada; llega como argumento, nunca del pedido del navegador), y esta capa une `cierre`, `caja`, `ventas` e `identidad` sin que se importen entre sí. Cada consulta exige SU acción al guard
 * dentro de su transacción: acá no se decide ningún permiso, y cada error sale por `errores-de-cierre.ts` (ADR-016). Las acciones del cierre están en `cierre-del-dia-web.ts`.
 *
 * QUÉ JORNADA SE OPERA (decisión del orquestador, DDD:183, P1): la MÁS VIEJA que no está cerrada, con su fecha; si no hay ninguna, la de hoy (`jornadaDeHoy`). Entre las últimas 100
 * jornadas de la sucursal (el tope de `listarJornadas`): una anterior a esas 100 sin cerrar no se ve desde acá (SUPUESTO DEC-0512; costo de cambiarlo: pedir otro rango).
 *
 * TODO O NADA al leer: cualquier lectura que falle (el guard, un aporte que no respondió, un medio que no existe) hace fallar la pantalla entera con el error ya traducido; nunca se
 * muestra un día a medias.
 *
 * «QUIÉN» ES EL CORREO de la persona (DDD:186, 26A): se pide una vez, con `personasParaMostrar`, para quien cerró, reconoció, corrigió o registró un cobro. Una persona que la consulta
 * no devuelve queda sin nombre (la pantalla no muestra esa línea): nunca se inventa uno.
 */

export type DependenciasDeLaLecturaDelCierre = Readonly<{
  consultasDeCierre: () => Pick<
    ReturnType<Web["consultasDeCierre"]>,
    "jornadaDeHoy" | "listarJornadas" | "estadoDeJornada" | "controlesDeLaJornada"
  >;
  consultasDeCaja: () => Pick<
    ReturnType<Web["consultasDeCaja"]>,
    | "cobrosDeLaJornada"
    | "conciliacionDeLaJornada"
    | "listarMediosDePago"
    | "listarCuentasDeCobro"
    | "movimientosManualesDeLaJornada"
    | "sesionesDeLaJornada"
  >;
  consultasDeRubros: () => Pick<ReturnType<Web["consultasDeCompras"]>, "listarNombresDeRubros">;
  consultasDeVentas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "listarTickets">;
  consultasDeSalon: () => Pick<ReturnType<Web["consultasDeSalon"]>, "numerosDeMesaDeCuentas">;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Un rechazo de una lectura: corta la carga entera y sale traducido, nunca un día a medias. */
class Rechazo extends Error {
  constructor(readonly causa: unknown) {
    // Stryker disable next-line StringLiteral: el mensaje solo sirve para depurar; nadie lo lee (la causa viaja en `causa`).
    super("rechazo de una lectura del cierre");
  }
}

const exigir = <T>(resultado: Resultado<T, unknown>): T => {
  if (!resultado.ok) throw new Rechazo(resultado.error);
  return resultado.valor;
};

/** Un importe en ARS como texto decimal; otra moneda es un defecto (v1 solo pesos): lanza y sale como inesperado. */
const monto = (importe: Readonly<{ moneda: string; monto: string }>): string => {
  if (importe.moneda !== ARS) throw new RangeError("el cierre del día solo muestra pesos");
  return importe.monto;
};

const MAXIMO_DE_PERSONAS = 200;

/** Los correos de las personas pedidas, de a `MAXIMO_DE_PERSONAS` por consulta (el tope de la consulta). */
async function correosDe(
  d: DependenciasDeLaLecturaDelCierre,
  contexto: ContextoOperativo,
  ids: ReadonlySet<string>,
): Promise<ReadonlyMap<string, string>> {
  const todos = [...ids];
  const correos = new Map<string, string>();
  for (let desde = 0; desde < todos.length; desde += MAXIMO_DE_PERSONAS) {
    const pagina = exigir(
      await d
        .consultasDeIdentidad()
        .personasParaMostrar(contexto, { ids: todos.slice(desde, desde + MAXIMO_DE_PERSONAS) }),
    );
    for (const [id, correo] of pagina) correos.set(String(id), correo);
  }
  return correos;
}

/** La jornada más vieja que no está cerrada entre las últimas 100, o la de hoy si no hay ninguna. */
async function jornadaAOperar(
  d: DependenciasDeLaLecturaDelCierre,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<string> {
  const hoy = exigir(await d.consultasDeCierre().jornadaDeHoy(contexto, { sucursalId }));
  const lista = exigir(
    await d.consultasDeCierre().listarJornadas(contexto, {
      sucursalId,
      desde: FECHA_CIVIL_MINIMA,
      hasta: hoy.fechaDeNegocio,
    }),
  );
  // `AAAA-MM-DD` de ancho fijo: el orden del texto es el del calendario.
  const abiertas = lista.filter((j) => j.estado !== "CERRADA").map((j) => j.fechaDeNegocio);
  if (abiertas.length === 0) return hoy.fechaDeNegocio;
  // Stryker disable next-line EqualityOperator: no hay dos jornadas con la misma fecha (clave única), así que con `<=` o `<` se elige la misma.
  return abiertas.reduce((a, b) => (b < a ? b : a));
}

/**
 * Los medios de pago activos y, de cada uno, las cuentas activas de la sucursal que admite. Lo usan «Corregir medio» del cierre del día e «Ingreso de dinero»: una sola regla para lo que se ofrece (lo que se
 * PERMITE: un tipo de medio o de cuenta que no se conoce no se ofrece). El servidor vuelve a validar el par al escribir.
 */
type ConsultasDeMedios = Pick<
  ReturnType<Web["consultasDeCaja"]>,
  "listarMediosDePago" | "listarCuentasDeCobro"
>;

const esTipoDeMedio = (tipo: string): tipo is TipoDeMedio =>
  (TIPOS_DE_MEDIO as readonly string[]).includes(tipo);
const esTipoDeCuenta = (tipo: string): tipo is TipoDeCuenta =>
  (TIPOS_DE_CUENTA as readonly string[]).includes(tipo);

export async function mediosParaElegir(
  consultas: ConsultasDeMedios,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<readonly MedioParaCorregir[], unknown>> {
  const listaDeMedios = await consultas.listarMediosDePago(contexto, {});
  if (!listaDeMedios.ok) return err(listaDeMedios.error);
  const listaDeCuentas = await consultas.listarCuentasDeCobro(contexto, { sucursalId });
  if (!listaDeCuentas.ok) return err(listaDeCuentas.error);
  return ok(
    listaDeMedios.valor.medios.flatMap((medio) => {
      if (!medio.activo || !esTipoDeMedio(medio.tipo)) return [];
      const tipoDeMedio = medio.tipo;
      return [
        {
          medioDePagoId: medio.id,
          tipo: medio.tipo,
          nombre: medio.nombre,
          cuentas: listaDeCuentas.valor.cuentas
            .filter(
              (cuenta) =>
                cuenta.activa &&
                esTipoDeCuenta(cuenta.tipo) &&
                cuentaAdmitidaPorMedio(tipoDeMedio, cuenta.tipo),
            )
            .map((cuenta) => ({ cuentaDeCobroId: cuenta.id, nombre: cuenta.nombre })),
        },
      ];
    }),
  );
}

/** Las salidas de plata de una jornada cerrada. El nombre del rubro es un rótulo: sin permiso de verlo la salida queda sin rubro y nada falla. */
async function salidasDe(
  d: DependenciasDeLaLecturaDelCierre,
  contexto: ContextoOperativo,
  entrada: Readonly<{ sucursalId: string; fechaDeNegocio: string }>,
): Promise<CierreParaLaPantalla["salidas"]> {
  const leido = exigir(await d.consultasDeCaja().movimientosManualesDeLaJornada(contexto, entrada));
  const egresos = leido.movimientos.filter((m) => m.clase === "EGRESO_MANUAL");
  if (egresos.length === 0) return null;
  const nombres = new Map<string, string>();
  if (egresos.some((m) => m.rubroId !== null)) {
    const rubros = await d.consultasDeRubros().listarNombresDeRubros(contexto);
    if (rubros.ok) for (const r of rubros.valor) nombres.set(r.id, r.nombre);
  }
  return {
    total: monto(leido.totalDeEgresos),
    salidas: egresos.map((m) => ({
      id: m.id,
      nombre: m.nombre,
      rubro: m.rubroId === null ? null : (nombres.get(m.rubroId) ?? null),
      motivo: m.motivo,
      medioTipo: m.medioTipo,
      medioNombre: m.medioNombre,
      cuentaNombre: m.cuentaNombre,
      importe: monto(m.importe),
      anulada: m.anulado,
    })),
  };
}

async function cargar(
  d: DependenciasDeLaLecturaDelCierre,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<CierreParaLaPantalla> {
  const fechaDeNegocio = await jornadaAOperar(d, contexto, sucursalId);
  const entrada = { sucursalId, fechaDeNegocio };
  const [estadoLeido, controlesLeidos] = await Promise.all([
    d.consultasDeCierre().estadoDeJornada(contexto, entrada),
    d.consultasDeCierre().controlesDeLaJornada(contexto, entrada),
  ]);
  const jornada = exigir(estadoLeido);
  const controles = exigir(controlesLeidos);
  const conDetalle = jornada.estado === "EN_AUDITORIA" || jornada.estado === "CERRADA";

  const [conciliacionLeida, cobrosLeidos] = conDetalle
    ? await Promise.all([
        d.consultasDeCaja().conciliacionDeLaJornada(contexto, entrada),
        d.consultasDeCaja().cobrosDeLaJornada(contexto, entrada),
      ])
    : [null, null];
  const conciliacion = conciliacionLeida === null ? null : exigir(conciliacionLeida);
  const cobros = cobrosLeidos === null ? null : exigir(cobrosLeidos);

  // El número de cada ticket de «Cobrado contra el ticket»: se une con la lista de tickets de la jornada de ventas; sin esa fila, no hay nada que unir ni que pedir.
  const numerosDeTicket = new Map<string, number>();
  // De una anulación de una MESA (SAL-F): el número de la mesa del ticket anulado, para decir «Diferencia por anulación de la mesa N». Es un dato de más: si salón no lo da (sin permiso de ver mesas, sin la perilla, una cuenta que no es de una mesa) el
  // ticket queda como «Ticket N» y NADA falla; una consulta distinta no hace caer el cierre del día por un rótulo.
  const mesasDeTicket = new Map<string, number>();
  if (conciliacion !== null && conciliacion.cobradoContraTicket.length > 0) {
    const tickets = exigir(
      await d
        .consultasDeVentas()
        .listarTickets(contexto, { sucursalId, fechaNegocio: fechaDeNegocio }),
    );
    for (const ticket of tickets) numerosDeTicket.set(ticket.ticketId, ticket.numero);
    const conDiferencia = new Set(conciliacion.cobradoContraTicket.map((t) => t.ticketId));
    const anulados = tickets.filter((t) => t.estado === "ANULADO" && conDiferencia.has(t.ticketId));
    if (anulados.length > 0) {
      const mesas = await d.consultasDeSalon().numerosDeMesaDeCuentas(contexto, {
        sucursalId,
        cuentaIds: anulados.map((t) => t.cuentaId),
      });
      if (mesas.ok) {
        const porCuenta = new Map(mesas.valor.map((m) => [m.cuentaId, m.numero]));
        for (const t of anulados) {
          const numero = porCuenta.get(t.cuentaId);
          if (numero !== undefined) mesasDeTicket.set(t.ticketId, numero);
        }
      }
    }
  }

  const cajas =
    jornada.estado === "CERRADA"
      ? exigir(await cajasDelDia(d.consultasDeCaja(), contexto, entrada))
      : [];
  // Los medios se ofrecen para «Corregir medio» (en cierre, con algún cobro corregible) y para «Registrar diferencia» (cerrada, con alguna caja).
  const conCobroCorregible =
    jornada.estado === "EN_AUDITORIA" &&
    // Stryker disable next-line ConditionalExpression: con la jornada en cierre los cobros siempre se leen (`conDetalle`); la comprobación solo estrecha el tipo.
    cobros !== null &&
    cobros.cobros.some((c) => c.correccionPosible);
  const paraElegir =
    conCobroCorregible || cajas.length > 0
      ? exigir(await mediosParaElegir(d.consultasDeCaja(), contexto, sucursalId))
      : [];

  const personas = new Set<string>();
  const sumar = (id: string | null): void => {
    if (id !== null) personas.add(id);
  };
  sumar(jornada.cerradaPor);
  for (const control of controles.controles) sumar(control.reconocidoPor ?? null);
  for (const correccion of conciliacion?.correccionesPosteriores ?? [])
    sumar(correccion.registradoPor);
  for (const cobro of cobros?.cobros ?? []) {
    sumar(cobro.registradoPor);
    for (const correccion of cobro.correcciones) sumar(correccion.corregidaPor);
  }
  const correos = await correosDe(d, contexto, personas);
  const quien = (id: string | null): string | null =>
    // Stryker disable next-line ConditionalExpression: sin persona no hay clave en el mapa, así que preguntarle igual da `null` (solo estrecha el tipo para `get`).
    id === null ? null : (correos.get(id) ?? null);

  const salidas = jornada.estado === "CERRADA" ? await salidasDe(d, contexto, entrada) : null;

  return {
    salidas,
    fechaDeNegocio,
    estado: jornada.estado,
    cerradaPor: quien(jornada.cerradaPor),
    cerradaEn: jornada.cerradaEn === null ? null : jornada.cerradaEn.toISOString(),
    huella: controles.huella,
    controles: controles.controles.map((c) => ({
      modulo: c.modulo,
      clave: c.clave,
      severidad: c.severidad,
      cantidad: c.cantidad,
      reconocido: c.reconocido === true,
      reconocidoPor: quien(c.reconocidoPor ?? null),
      reconocidoEn:
        c.reconocidoEn === undefined || c.reconocidoEn === null
          ? null
          : c.reconocidoEn.toISOString(),
      texto: c.texto ?? null,
    })),
    conciliacion:
      conciliacion === null
        ? null
        : {
            enVivo: conciliacion.enVivo,
            lineas: conciliacion.lineas.map((l) => ({
              medioDePagoId: l.medioDePagoId,
              cuentaDeCobroId: l.cuentaDeCobroId,
              medioTipo: l.medioTipo,
              medioNombre: l.medioNombre,
              cuentaNombre: l.cuentaNombre,
              registrado: monto(l.registrado),
              correcciones: monto(l.correcciones),
              declarado: l.declarado === null ? null : monto(l.declarado),
              estadoDeConteo: l.estadoDeConteo,
              diferencia: l.diferencia === null ? null : monto(l.diferencia),
            })),
            cobradoContraTicket: conciliacion.cobradoContraTicket.map((t) => ({
              ticketNumero: numerosDeTicket.get(t.ticketId) ?? null,
              mesaAnulada: mesasDeTicket.get(t.ticketId) ?? null,
              diferencia: monto(t.diferencia),
            })),
          },
    cobros:
      cobros === null
        ? null
        : {
            cobros: cobros.cobros.map((c) => {
              const ultima = c.correcciones[c.correcciones.length - 1];
              return {
                cobroId: c.cobroId,
                importe: monto(c.importe),
                medioDePagoId: c.vigente.medioDePagoId,
                cuentaDeCobroId: c.vigente.cuentaDeCobroId,
                medioTipo: c.vigente.medioTipo,
                medioNombre: c.vigente.medioNombre,
                cuentaNombre: c.vigente.cuentaNombre,
                registradoPor: quien(c.registradoPor),
                correccionPosible: c.correccionPosible,
                anulado: c.anulado,
                ingreso: c.ingreso,
                ultimaCorreccion:
                  ultima === undefined
                    ? null
                    : {
                        por: quien(ultima.corregidaPor),
                        en: ultima.corregidaEn,
                        motivo: ultima.motivo,
                      },
              };
            }),
            hayMas: cobros.siguiente !== null,
          },
    medios: paraElegir,
    cajasDelDia: cajas,
    correccionesPosteriores: (conciliacion?.correccionesPosteriores ?? []).map((c) => ({
      id: c.id,
      importe: monto(c.importe),
      cajaNombre: c.cajaNombre,
      medioTipo: c.medioTipo,
      medioNombre: c.medioNombre,
      cuentaNombre: c.cuentaNombre,
      motivo: c.motivo,
      registradoPor: quien(c.registradoPor),
      registradoEn: c.registradoEn,
    })),
  };
}

/** La jornada que se opera y todo lo que la pantalla muestra. Es una LECTURA: no escribe ni audita. Todo o nada. */
export function cargarElCierre(
  d: DependenciasDeLaLecturaDelCierre,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<CierreParaLaPantalla>> {
  return correrYTraducir(
    d.respuesta,
    async () => {
      try {
        return ok(await cargar(d, contexto, sucursalId));
      } catch (excepcion) {
        if (excepcion instanceof Rechazo) return err(excepcion.causa);
        throw excepcion;
      }
    },
    (cierre) => cierre,
  );
}
