import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EstadoDeGasto } from "../modulos/compras/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeCotizarFactura } from "./entradas-de-comprar";
import { entradaDeFichaDeFactura, entradaDeListarFacturas } from "./entradas-de-facturas";
import { entradaDeRegistrarGasto } from "./entradas-de-gastos";
import { accionDeCompras } from "./errores-de-compras";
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

export type DependenciasDeGastosWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "listarGastos" | "fichaDeGasto" | "listarRubrosParaGasto" | "cotizarGasto"
  >;
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "registrarGasto">;
  respuesta: DependenciasDeRespuesta;
}>;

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
  imputaciones: readonly Readonly<{
    sucursalId: string | null;
    porcentaje: string;
    importe: string | null;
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
      return ok(ficha.valor);
    },
    (f) => ({
      comprobanteId: f.comprobanteId,
      proveedor: f.proveedorNombre,
      tipo: f.tipo,
      puntoDeVenta: f.puntoDeVenta,
      numero: f.numero,
      fechaDelComprobante: f.fechaDelComprobante,
      fechaDeVencimientoDePago: f.fechaDeVencimientoDePago,
      periodo: f.periodo,
      estado: f.estado,
      renglones: f.renglones.map((r) => ({
        numero: r.numero,
        rubro: r.rubro,
        alicuota: r.alicuota,
        netoDeLinea: r.netoDeLinea,
        ivaDeLinea: r.ivaDeLinea,
      })),
      imputaciones: f.imputaciones.map((i) => ({ ...i })),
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
): Promise<Respuesta<FacturaCotizadaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeCotizarFactura,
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
