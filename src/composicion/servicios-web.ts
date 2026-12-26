import type { SaldadoParaMostrar } from "../modulos/ventas/publico";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  ANCLA_DE_MESA,
  rotuloDeMesa,
  TOPE_DE_CUENTAS_POR_CONSULTA,
} from "../modulos/salon/publico";
import { personaId } from "../primitivas/identificadores/marca";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAbrirServicio,
  entradaDeCerrarServicio,
  entradaDeListaDeServicios,
  entradaDelDetalleDelServicio,
  sinEntrada,
} from "./entradas-de-servicios";
import { accionDeVentas } from "./errores-de-ventas";
import type { Web } from "./web";

/**
 * Las acciones y lecturas de los SERVICIOS de la sucursal para las pantallas (SAL-SRV): abrir y cerrar (la franja de la venta rápida y del salón), la lista por cursor y el detalle de uno. La
 * sucursal la pone el servidor (la elegida en el dispositivo, validada contra el alcance): llega como argumento, nunca del pedido. El permiso (`servicio.abrir`, `servicio.cerrar`, `servicio.ver`) lo decide
 * cada caso de uso o consulta adentro. Todo sale campo por campo (lista de permitidos), con el dinero como texto decimal con moneda (ADR-006) y los instantes en ISO UTC. Los ids de persona NO
 * salen: en su lugar va el correo (`personasParaMostrar`); sin permiso para ver personas, el correo sale en `null` y no se inventa un nombre. Un rechazo de negocio es el genérico, con UNA excepción: cerrar con
 * mesas abiertas devuelve la LISTA de mesas (`cerrado: false`), que es lo que la franja muestra. Chequeo: `test/integracion/servicios-web.test.ts`.
 */

export type DependenciasDeServiciosWeb = Readonly<{
  consultas: () => ReturnType<Web["consultasDeServicio"]>;
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeVentas"]>, "abrirServicio" | "cerrarServicio">;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  consultasDeSalon: () => Pick<ReturnType<Web["consultasDeSalon"]>, "numerosDeMesaDeCuentas">;
  respuesta: DependenciasDeRespuesta;
}>;

type Importe = Readonly<{ moneda: string; monto: string }>;
const importe = (i: Importe): Importe => ({ moneda: i.moneda, monto: i.monto });

const MOTIVOS_DE_RECHAZO: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);

export type ServicioParaLaPantalla = Readonly<{
  servicioId: string;
  numero: number;
  fechaNegocio: string;
  estado: "ABIERTO" | "CERRADO";
  abiertoEn: string;
  /** El correo de quien lo abrió; `null` si no se puede mostrar. */
  abiertoPor: string | null;
  cerradoEn: string | null;
  cerradoPor: string | null;
}>;

export type ServicioAbiertoParaLaPantalla = Readonly<{
  servicioId: string;
  numero: number;
  fechaNegocio: string;
  abiertoEn: string;
  abiertoPor: string | null;
}> | null;

export type CursorDeLaLista = Readonly<{ abiertoEn: string; id: string }>;
export type CursorDelDetalle = Readonly<{ emitidoEn: string; id: string }>;

export type ListaDeServiciosParaLaPantalla = Readonly<{
  servicios: readonly ServicioParaLaPantalla[];
  siguiente: CursorDeLaLista | null;
}>;

export type DetalleDelServicioParaLaPantalla = Readonly<{
  servicio: ServicioParaLaPantalla;
  totalCobrado: Importe;
  tickets: readonly Readonly<{
    ticketId: string;
    numero: number;
    estado: string;
    totalVigente: Importe;
    totalCobrado: Importe;
    emitidoEn: string;
    saldado?: SaldadoParaMostrar;
    cargadoAHabitacion?: Readonly<{ habitacion: string | null }>;
  }>[];
  siguiente: CursorDelDetalle | null;
}>;

export type ResultadoDeAbrirElServicio = Readonly<{
  servicioId: string;
  numero: number;
  /** `true` si ya estaba abierto (un doble toque o alguien lo abrió antes): no es un error. */
  yaExistia: boolean;
}>;

export type ResultadoDeCerrarElServicio =
  | Readonly<{ cerrado: true; yaCerrado: boolean }>
  /** Cerrar se rechazó porque quedan mesas con cuenta abierta: sus rótulos («Mesa 12», la de HOY; «Cuenta 2»), para que la franja las muestre. Nada cambió. */
  | Readonly<{ cerrado: false; mesas: readonly string[] }>;

/** Los correos de estas personas, en UNA lectura; sin permiso para ver personas, `null` para todas. Cualquier otro fallo no se esconde. */
async function correosDe(
  d: DependenciasDeServiciosWeb,
  contexto: ContextoOperativo,
  ids: readonly string[],
) {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return ok((): string | null => null);
  const personas = await d.consultasDeIdentidad().personasParaMostrar(contexto, { ids: unicos });
  if (
    !personas.ok &&
    !(typeof personas.error === "string" && MOTIVOS_DE_RECHAZO.has(personas.error))
  ) {
    return personas;
  }
  const correos = personas.ok ? personas.valor : new Map<string, string>();
  return ok((id: string): string | null => correos.get(personaId(id)) ?? null);
}

type CuentaAbiertaDeLaLectura = Readonly<{
  cuentaId: string;
  anclaTipo: string;
  etiqueta: string | null;
}>;

/**
 * Cómo se nombran las cuentas que impiden cerrar. La de una mesa, por la mesa donde está HOY y no por la etiqueta con la que se abrió («Cambiar de mesa» mueve la cuenta y no la etiqueta): se pregunta al
 * salón, con su permiso y su alcance. Si quien cierra no puede ver el salón, esas cuentas no se nombran. Las demás (una cuenta de una división) conservan su etiqueta.
 */
async function rotulosDeLasAbiertas(
  d: DependenciasDeServiciosWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  cuentas: readonly CuentaAbiertaDeLaLectura[],
) {
  const deMesa = cuentas.filter((c) => c.anclaTipo === ANCLA_DE_MESA).map((c) => c.cuentaId);
  const numeros = new Map<string, number>();
  for (let desde = 0; desde < deMesa.length; desde += TOPE_DE_CUENTAS_POR_CONSULTA) {
    const leidos = await d.consultasDeSalon().numerosDeMesaDeCuentas(contexto, {
      sucursalId,
      cuentaIds: deMesa.slice(desde, desde + TOPE_DE_CUENTAS_POR_CONSULTA),
    });
    if (!leidos.ok) {
      const error: unknown = leidos.error;
      const noPuedeVerElSalon =
        typeof error === "string"
          ? MOTIVOS_DE_RECHAZO.has(error)
          : typeof error === "object" &&
            error !== null &&
            "codigo" in error &&
            error.codigo === "FUNCION_NO_INCLUIDA";
      if (noPuedeVerElSalon) break;
      return leidos;
    }
    for (const m of leidos.valor) numeros.set(m.cuentaId, m.numero);
  }
  return ok(
    cuentas.flatMap((c) => {
      if (c.anclaTipo !== ANCLA_DE_MESA) return [c.etiqueta ?? ""];
      const numero = numeros.get(c.cuentaId);
      return numero === undefined ? [] : [rotuloDeMesa(numero)];
    }),
  );
}

type ServicioDeLaLectura = Readonly<{
  servicioId: string;
  numero: number;
  fechaNegocio: string;
  estado: "ABIERTO" | "CERRADO";
  abiertoEn: string;
  abiertoPor: string;
  cerradoEn: string | null;
  cerradoPor: string | null;
}>;

const delServicio = (
  s: ServicioDeLaLectura,
  correoDe: (id: string) => string | null,
): ServicioParaLaPantalla => ({
  servicioId: s.servicioId,
  numero: s.numero,
  fechaNegocio: s.fechaNegocio,
  estado: s.estado,
  abiertoEn: s.abiertoEn,
  abiertoPor: correoDe(s.abiertoPor),
  cerradoEn: s.cerradoEn,
  cerradoPor: s.cerradoPor === null ? null : correoDe(s.cerradoPor),
});

/** El servicio abierto de la sucursal que fija el servidor, o `null` si no hay: lo que muestra la franja. */
export function servicioAbiertoParaLaPantalla(
  d: DependenciasDeServiciosWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<ServicioAbiertoParaLaPantalla>> {
  return accionDeVentas(
    d.respuesta,
    {},
    sinEntrada,
    async () => {
      const abierto = await d.consultas().servicioAbierto(contexto, { sucursalId });
      if (!abierto.ok) return abierto;
      if (abierto.valor === null) return ok(null);
      const correos = await correosDe(d, contexto, [abierto.valor.abiertoPor]);
      if (!correos.ok) return correos;
      return ok({ servicio: abierto.valor, correoDe: correos.valor });
    },
    (leido) =>
      leido === null
        ? null
        : {
            servicioId: leido.servicio.servicioId,
            numero: leido.servicio.numero,
            fechaNegocio: leido.servicio.fechaNegocio,
            abiertoEn: leido.servicio.abiertoEn.toISOString(),
            abiertoPor: leido.correoDe(leido.servicio.abiertoPor),
          },
  );
}

/** Una página de la lista de servicios de la sucursal que fija el servidor (el más reciente primero). */
export function serviciosParaLaPantalla(
  d: DependenciasDeServiciosWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ListaDeServiciosParaLaPantalla>> {
  return accionDeVentas(
    d.respuesta,
    crudo,
    entradaDeListaDeServicios,
    async (entrada) => {
      const pagina = await d
        .consultas()
        .serviciosDeLaSucursal(contexto, { sucursalId, despuesDe: entrada.despuesDe });
      if (!pagina.ok) return pagina;
      const correos = await correosDe(
        d,
        contexto,
        pagina.valor.servicios.flatMap((s) =>
          s.cerradoPor === null ? [s.abiertoPor] : [s.abiertoPor, s.cerradoPor],
        ),
      );
      if (!correos.ok) return correos;
      return ok({ pagina: pagina.valor, correoDe: correos.valor });
    },
    ({ pagina, correoDe }) => ({
      servicios: pagina.servicios.map((s) => delServicio(s, correoDe)),
      siguiente:
        pagina.siguiente === null
          ? null
          : { abiertoEn: pagina.siguiente.abiertoEn, id: pagina.siguiente.id },
    }),
  );
}

/** El detalle de un servicio: SOLO sus tickets (por cursor) y el total cobrado que calcula el servidor. */
export function detalleDelServicioParaLaPantalla(
  d: DependenciasDeServiciosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<DetalleDelServicioParaLaPantalla>> {
  return accionDeVentas(
    d.respuesta,
    crudo,
    entradaDelDetalleDelServicio,
    async (entrada) => {
      const detalle = await d.consultas().detalleDelServicio(contexto, entrada);
      if (!detalle.ok) return detalle;
      const s = detalle.valor.servicio;
      const correos = await correosDe(
        d,
        contexto,
        s.cerradoPor === null ? [s.abiertoPor] : [s.abiertoPor, s.cerradoPor],
      );
      if (!correos.ok) return correos;
      return ok({ detalle: detalle.valor, correoDe: correos.valor });
    },
    ({ detalle, correoDe }) => ({
      servicio: delServicio(detalle.servicio, correoDe),
      totalCobrado: importe(detalle.totalCobrado),
      tickets: detalle.tickets.map((t) => ({
        ticketId: t.ticketId,
        numero: t.numero,
        estado: t.estado,
        totalVigente: importe(t.totalVigente),
        totalCobrado: importe(t.totalCobrado),
        emitidoEn: t.emitidoEn,
        ...(t.saldado === undefined ? {} : { saldado: t.saldado }),
        ...(t.cargadoAHabitacion === undefined
          ? {}
          : { cargadoAHabitacion: { habitacion: t.cargadoAHabitacion.habitacion } }),
      })),
      siguiente:
        detalle.siguiente === null
          ? null
          : { emitidoEn: detalle.siguiente.emitidoEn, id: detalle.siguiente.id },
    }),
  );
}

/**
 * Abrir el servicio de la sucursal que fija el servidor. La clave del intento ES el id del servicio: repetirla (doble clic, reintento de red) devuelve el mismo (`yaExistia`). Con otro servicio ya
 * abierto devuelve ESE. El permiso (`servicio.abrir`), la jornada abierta y que ninguna caja se esté cerrando los decide el caso de uso.
 */
export function abrirElServicio(
  d: DependenciasDeServiciosWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeAbrirElServicio>> {
  return accionDeVentas(
    d.respuesta,
    crudo,
    entradaDeAbrirServicio,
    (entrada) =>
      d
        .casosDeUso()
        .abrirServicio(contexto, { servicioId: entrada.claveDeIdempotencia, sucursalId }),
    (salida) => ({
      servicioId: salida.servicioId,
      numero: salida.numero,
      yaExistia: salida.yaExistia,
    }),
  );
}

/**
 * Cerrar un servicio. Con mesas abiertas NO es un error de la pantalla: se rechaza y se devuelven los rótulos de las mesas (`cerrado: false`) para que la franja las muestre. Repetirlo
 * devuelve `yaCerrado`. La sucursal del servicio la valida el caso de uso contra el alcance de quien pide.
 */
export function cerrarElServicio(
  d: DependenciasDeServiciosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeCerrarElServicio>> {
  return accionDeVentas(
    d.respuesta,
    crudo,
    entradaDeCerrarServicio,
    async (entrada) => {
      const cierre = await d.casosDeUso().cerrarServicio(contexto, entrada);
      if (cierre.ok)
        return ok<ResultadoDeCerrarElServicio>({
          cerrado: true,
          yaCerrado: cierre.valor.yaCerrado,
        });
      const error = cierre.error;
      if (
        typeof error === "object" &&
        "error" in error &&
        error.error === "SERVICIO_CON_MESAS_ABIERTAS"
      ) {
        const { sucursalId, mesas } = error;
        const rotulos = await rotulosDeLasAbiertas(d, contexto, sucursalId, mesas);
        if (!rotulos.ok) return rotulos;
        return ok<ResultadoDeCerrarElServicio>({ cerrado: false, mesas: rotulos.valor });
      }
      return cierre;
    },
    (salida) => salida,
  );
}
