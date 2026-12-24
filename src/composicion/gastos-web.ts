import type { ErrorPublico, Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EstadoDeGasto } from "../modulos/compras/publico";
import { personaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeCotizarGasto } from "./entradas-de-comprar";
import { entradaDeFichaDeFactura, entradaDeListarFacturas } from "./entradas-de-facturas";
import {
  entradaDeAjustarImputacion,
  entradaDeAnularGasto,
  entradaDeRegistrarGasto,
} from "./entradas-de-gastos";
import { accionDeCompras, rechazoDeCompras } from "./errores-de-compras";
import type { FacturaCotizadaParaLaPantalla } from "./comprar-web";
import type { Web } from "./web";

/**
 * Las pantallas de «Gastos» (Compras GS-2, la factura de un servicio o consumo): la lista, la ficha, los rubros para elegir, las cuentas antes de guardar y «Nuevo gasto». Cada una es una LECTURA (no escribe ni audita)
 * o `registrarGasto`, que ya trae su permiso, su alcance de sucursales, su idempotencia y su transacción. Acá solo se arma el pedido:
 *  - **La empresa y la persona salen del contexto.** El gasto es de la empresa y se reparte entre sucursales por porcentaje; el alcance de quien pide lo aplica el servidor (hasta GS-3, solo quien tiene alcance sobre TODAS).
 *  - Todo sale campo por campo (lista de permitidos). Los importes y los porcentajes viajan como texto. Los ids de persona NO salen.
 *  - **Sin `costos.ver` nada de dinero sale**: la lista y la ficha se piden con importes solo si la persona puede verlos (`conImportes`).
 *  - Los errores de negocio salen como el genérico (`errores-de-compras.ts`).
 * Previene: un gasto repetido por doble toque o reintento, y un gasto con la empresa o la persona que diga el navegador. Chequeo: `test/integracion/compras-gastos-web.test.ts`.
 */

/** Los rechazos del guard que no impiden mostrar la ficha: sin permiso para ver personas, el «quién» sale en `null`. */
const MOTIVOS_DE_RECHAZO: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);

export type DependenciasDeGastosWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "listarGastos" | "fichaDeGasto" | "listarRubrosParaGasto" | "cotizarGasto"
  >;
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "registrarGasto" | "anularGasto" | "ajustarImputacionDeGasto"
  >;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

/** La cotización de un gasto: la de la factura más, si repartido no se puede guardar, el rechazo tal como lo diría el alta. */
export type GastoCotizadoParaLaPantalla = FacturaCotizadaParaLaPantalla &
  Readonly<{ rechazo: ErrorPublico | null }>;

export type ListaDeGastosParaLaPantalla = Readonly<{
  gastos: readonly Readonly<{
    comprobanteId: string;
    /** El nombre del proveedor; `null` si no se puede mostrar (parte anonimizada). */
    proveedor: string | null;
    tipo: string | null;
    puntoDeVenta: number | null;
    numero: number | null;
    fechaNegocio: string;
    periodo: string | null;
    rubros: readonly string[];
    /** `null` sin `costos.ver`. */
    totalSegunFactura: string | null;
    estado: EstadoDeGasto;
  }>[];
  /** El cursor de la página que sigue; `null` en la última. */
  siguiente: string | null;
}>;

/** Los gastos de la empresa, del más nuevo al más viejo; `conImportes` solo si la persona puede ver costos (la consulta lo vuelve a exigir). */
export function listarLosGastos(
  d: DependenciasDeGastosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  conImportes: boolean,
): Promise<Respuesta<ListaDeGastosParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeListarFacturas,
    (entrada) =>
      d.consultas().listarGastos(contexto, {
        ...(entrada.despuesDe === null ? {} : { despuesDe: entrada.despuesDe }),
        conImportes,
      }),
    (pagina) => ({
      gastos: pagina.filas.map((f) => ({
        comprobanteId: f.comprobanteId,
        proveedor: f.proveedorNombre,
        tipo: f.tipo,
        puntoDeVenta: f.puntoDeVenta,
        numero: f.numero,
        fechaNegocio: f.fechaNegocio,
        periodo: f.periodo,
        rubros: f.rubros,
        totalSegunFactura: f.totalSegunFactura,
        estado: f.estado,
      })),
      siguiente: pagina.siguiente,
    }),
  );
}

export type FichaDeGastoParaLaPantalla = Readonly<{
  comprobanteId: string;
  proveedor: string | null;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fechaDelComprobante: string | null;
  fechaDeVencimientoDePago: string | null;
  periodo: string | null;
  estado: EstadoDeGasto;
  renglones: readonly Readonly<{
    numero: number;
    rubro: string;
    alicuota: string | null;
    netoDeLinea: string | null;
    ivaDeLinea: string | null;
  }>[];
  /** El motivo de la anulación; `null` si no está anulado. */
  motivoDeAnulacion: string | null;
  /** La imputación VIGENTE (la del último ajuste, o la original). */
  imputaciones: readonly Readonly<{
    sucursalId: string | null;
    porcentaje: string;
    importe: string | null;
  }>[];
  /** El número del ajuste cuya imputación rige (0 = la original): lo manda quien ajusta para detectar que alguien ajustó antes. */
  ajusteVigente: number;
  /** La imputación original (número 0) y cada ajuste con quién (el correo; `null` si no se puede mostrar), cuándo y por qué. */
  historial: readonly Readonly<{
    numero: number;
    motivo: string | null;
    registradoPor: string | null;
    registradoEn: string | null;
    imputaciones: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
  }>[];
  totales: Readonly<{
    netoGravado: string;
    noGravado: string;
    exento: string;
    iva: string;
    tributosTotal: string;
    totalCalculado: string;
    totalSegunFactura: string;
  }> | null;
}>;

/** La ficha de un gasto; uno que no existe, es de otra empresa o no es un gasto es indistinguible (el genérico). */
export function fichaDelGasto(
  d: DependenciasDeGastosWeb,
  contexto: ContextoOperativo,
  comprobanteId: string,
  conImportes: boolean,
): Promise<Respuesta<FichaDeGastoParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { comprobanteId },
    entradaDeFichaDeFactura,
    async (entrada) => {
      const ficha = await d.consultas().fichaDeGasto(contexto, { ...entrada, conImportes });
      if (!ficha.ok) return ficha;
      if (ficha.valor === null) return err("COMPROBANTE_NO_ENCONTRADO");
      // Quién ajustó: el correo (los ids de persona NO salen). Sin permiso para ver personas, `null`; cualquier otro fallo no se esconde.
      const ids = [
        ...new Set(
          ficha.valor.historial.flatMap((h) => (h.registradoPor === null ? [] : [h.registradoPor])),
        ),
      ];
      const personas =
        ids.length === 0
          ? null
          : await d.consultasDeIdentidad().personasParaMostrar(contexto, { ids });
      if (
        personas !== null &&
        !personas.ok &&
        !(typeof personas.error === "string" && MOTIVOS_DE_RECHAZO.has(personas.error))
      ) {
        return err(personas.error);
      }
      const correos = personas?.ok === true ? personas.valor : new Map<string, string>();
      return ok({
        ficha: ficha.valor,
        correoDe: (id: string | null) =>
          id === null ? null : (correos.get(personaId(id)) ?? null),
      });
    },
    ({ ficha: f, correoDe }) => ({
      comprobanteId: f.comprobanteId,
      proveedor: f.proveedorNombre,
      tipo: f.tipo,
      puntoDeVenta: f.puntoDeVenta,
      numero: f.numero,
      fechaDelComprobante: f.fechaDelComprobante,
      fechaDeVencimientoDePago: f.fechaDeVencimientoDePago,
      periodo: f.periodo,
      estado: f.estado,
      motivoDeAnulacion: f.motivoDeAnulacion,
      renglones: f.renglones.map((r) => ({
        numero: r.numero,
        rubro: r.rubro,
        alicuota: r.alicuota,
        netoDeLinea: r.netoDeLinea,
        ivaDeLinea: r.ivaDeLinea,
      })),
      imputaciones: f.imputaciones.map((i) => ({ ...i })),
      ajusteVigente: f.ajusteVigente,
      historial: f.historial.map((h) => ({
        numero: h.numero,
        motivo: h.motivo,
        registradoPor: correoDe(h.registradoPor),
        registradoEn: h.registradoEn,
        imputaciones: h.imputaciones.map((i) => ({ ...i })),
      })),
      totales: f.totales === null ? null : { ...f.totales },
    }),
  );
}

export type RubroParaElegirEnLaPantalla = Readonly<{ id: string; nombre: string }>;

/** Los rubros ACTIVOS para elegir en un gasto (guard `gastos.registrar`). */
export function rubrosParaElegir(
  d: DependenciasDeGastosWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly RubroParaElegirEnLaPantalla[]>> {
  return accionDeCompras(
    d.respuesta,
    {},
    () => ok(null),
    () => d.consultas().listarRubrosParaGasto(contexto),
    (rubros) => rubros.map((r) => ({ id: r.id, nombre: r.nombre })),
  );
}

/**
 * Las cuentas del gasto mientras se carga y ANTES de guardarlo: la misma función del dominio que el alta (`calcularComprobante`) con cada renglón como una línea de cantidad 1; la pantalla solo muestra (nunca suma
 * ni redondea). Es una LECTURA: no escribe, no audita, no bloquea. Pide `gastos.registrar` dentro de su transacción.
 */
export function cotizarElGasto(
  d: DependenciasDeGastosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<GastoCotizadoParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeCotizarGasto,
    (entrada) => d.consultas().cotizarGasto(contexto, entrada),
    (c) => ({
      lineas: c.lineas.map((l) => ({ netoDeLinea: l.netoDeLinea, ivaDeLinea: l.ivaDeLinea })),
      importesPorAlicuota: c.importesPorAlicuota.map((i) => ({
        alicuota: i.alicuota,
        neto: i.neto,
        iva: i.iva,
      })),
      netoGravado: c.netoGravado,
      iva: c.iva,
      tributosTotal: c.tributosTotal,
      totalCalculado: c.totalCalculado,
      totalSegunFactura: c.totalSegunFactura,
      totalCoincide: c.totalCoincide,
      diferenciaDelTotal: {
        estado: c.diferenciaDelTotal.estado,
        diferencia: c.diferenciaDelTotal.diferencia,
        tope: c.diferenciaDelTotal.tope,
      },
      rechazo:
        c.rechazoPorRepartirse === null
          ? null
          : rechazoDeCompras(d.respuesta, c.rechazoPorRepartirse),
    }),
  );
}

export type GastoRegistradoParaLaPantalla = Readonly<{
  comprobanteId: string;
  /** `true`: era el mismo gasto de un envío anterior (doble toque, reintento): no se escribió ni se auditó nada de nuevo. */
  yaExistia: boolean;
  /** Si ya hay un gasto del mismo proveedor por el mismo total en ±7 días: el id del primero (no bloquea). */
  repetidoDe: string | null;
}>;

/**
 * «Nuevo gasto»: registra el gasto con `registrarGasto`, una transacción que ya trae la idempotencia (la misma clave con el mismo contenido devuelve el gasto hecho; el mismo comprobante del mismo proveedor con
 * otra clave se rechaza). **No toca stock.** El permiso (`gastos.registrar`), el alcance, las cuentas, el CUIT y el reparto los decide el caso de uso adentro.
 */
export function registrarElGasto(
  d: DependenciasDeGastosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<GastoRegistradoParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeRegistrarGasto,
    (entrada) =>
      d.casosDeUso().registrarGasto(contexto, {
        clave: entrada.clave,
        proveedorId: entrada.proveedorId,
        gasto: entrada.gasto,
      }),
    (salida) => ({
      comprobanteId: salida.comprobanteId,
      yaExistia: salida.yaExistia,
      repetidoDe:
        salida.avisos.find(
          (a): a is Extract<(typeof salida.avisos)[number], { tipo: "GASTO_REPETIDO" }> =>
            a.tipo === "GASTO_REPETIDO",
        )?.comprobanteId ?? null,
    }),
  );
}

export type GastoAjustadoParaLaPantalla = Readonly<{
  comprobanteId: string;
  /** El número del ajuste (el que rige ahora si `yaEstaba`). */
  numero: number;
  /** El mismo ajuste de un envío anterior (doble toque, reintento): no se escribió ni se auditó de nuevo. */
  yaExistia: boolean;
  /** El reparto pedido ya era el vigente: no se escribió nada. */
  yaEstaba: boolean;
}>;

/**
 * «Ajustar imputación» (GS-3): corrige el reparto por sucursal de un gasto ya guardado con `ajustarImputacionDeGasto`, que trae su permiso (`gastos.ajustar_imputacion`), su alcance, su motivo obligatorio, su
 * idempotencia y su transacción. NO toca el cargo, el IVA ni la deuda por sucursal. Un ajuste hecho mientras la persona miraba es `IMPUTACION_CAMBIO` (el genérico): la pantalla recarga la vigente.
 */
export function ajustarLaImputacion(
  d: DependenciasDeGastosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<GastoAjustadoParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAjustarImputacion,
    (entrada) =>
      d.casosDeUso().ajustarImputacionDeGasto(contexto, {
        clave: entrada.clave,
        comprobanteId: entrada.comprobanteId,
        ajuste: {
          imputaciones: entrada.imputaciones,
          motivo: entrada.motivo,
          sobreAjuste: entrada.sobreAjuste,
        },
      }),
    (salida) => ({
      comprobanteId: salida.comprobanteId,
      numero: salida.numero,
      yaExistia: salida.yaExistia,
      yaEstaba: salida.yaEstaba,
    }),
  );
}

/** «Anular» un gasto (GS-3): `anularGasto` trae su permiso (`gastos.anular`), su alcance, el motivo obligatorio y el orden (primero se anulan los pagos). Quién anula lo decide el servidor. */
export function anularElGasto(
  d: DependenciasDeGastosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ anulada: true }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularGasto,
    (entrada) =>
      d.casosDeUso().anularGasto(contexto, {
        comprobanteId: entrada.comprobanteId,
        motivo: entrada.motivo,
      }),
    () => ({ anulada: true }) as const,
  );
}
