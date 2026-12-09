import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  leerElDetalleDelComprobanteCargado,
  leerLaListaDeComprobantesCargados,
  type DependenciasDeComprobantesCargadosWeb,
} from "../../src/composicion/comprobantes-cargados-web";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { err, ok } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * La frontera web de la LISTA y del DETALLE de los comprobantes cargados (CVC-3b-2) con una base real: de lo que manda el navegador a la consulta del módulo y el código público que vuelve. La lista sale con el más
 * nuevo primero; sin sucursal elegida (con dos abiertas) vuelve el código de «Elegí una sucursal.»; el detalle trae los correos de quienes cargaron y anularon (nunca sus ids) y, sin permiso para ver personas, `null`;
 * un id de otra empresa es el genérico; nunca salen la clave de idempotencia ni la huella ni claves de más. Previene: que el navegador fije la empresa, una sucursal ajena o el orden, y que se filtre un id de persona.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });
const GENERICO = { ok: false, error: { codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA" } };
const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();

function clavesDe(valor: unknown, acumulado: Set<string> = new Set()): Set<string> {
  if (Array.isArray(valor)) for (const v of valor) clavesDe(v, acumulado);
  else if (typeof valor === "object" && valor !== null) {
    for (const [k, v] of Object.entries(valor)) {
      acumulado.add(k);
      clavesDe(v, acumulado);
    }
  }
  return acumulado;
}

describe.skipIf(base === null)("venta sin emisión: frontera web de la lista y el detalle", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let norte: string;
  let punto: string;
  let concepto: string;
  let verPersonas = true;
  let d: DependenciasDeComprobantesCargadosWeb;
  let numero = 70000;
  let puntoSiguiente = 10;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    const consultas = armarConsultasDeVentaSinEmision(entorno);
    d = {
      consultas: () => consultas,
      consultasDeIdentidad: () =>
        ({
          personasParaMostrar: (_c: unknown, { ids }: { ids: readonly string[] }) =>
            Promise.resolve(
              verPersonas
                ? ok(new Map(ids.map((id) => [id, `${id.slice(0, 8)}@prueba.test`])))
                : err("SIN_PERMISO"),
            ),
        }) as never,
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otra = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    punto = valor(
      await casos.altaDePuntoDeVentaExterno(m.ctx(), {
        clave: clave(),
        emisorId: m.emisor,
        sucursalId: m.sucursal,
        numero: puntoSiguiente++,
        numerosIniciales: [],
      }),
    ).punto.id;
    concepto = valor(
      await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: clave(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  function valor<T, E>(r: Resultado<T, E>): T {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  }
  function dato<T>(r: { ok: boolean; dato?: T; error?: unknown }): T {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.dato as T;
  }
  const cargar = async (parcial: Record<string, unknown> = {}) =>
    valor(
      await casos.cargarComprobante(m.ctx(), {
        clave: clave(),
        puntoId: punto,
        tipo: "FACTURA_A",
        numero: numero++,
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" },
        ...parcial,
      }),
    ).comprobante;

  it("la lista sale con el más nuevo primero y sin sucursal elegida (dos abiertas) vuelve el código de «Elegí una sucursal.»", async () => {
    const primero = await cargar({ fecha: "2026-01-05" });
    const segundo = await cargar({ fecha: "2026-01-06" });
    expect(await leerLaListaDeComprobantesCargados(d, m.ctx(), {})).toMatchObject({
      ok: false,
      error: {
        codigo: "VENTA_SIN_EMISION_SUCURSAL_NO_ELEGIDA",
        clave: "error.fiscal_sucursal_no_elegida",
      },
    });
    const lista = dato(
      await leerLaListaDeComprobantesCargados(d, m.ctx(), { sucursalElegida: m.sucursal }),
    );
    const ids = lista.filas.map((f) => f.id);
    expect(ids.indexOf(segundo.id)).toBeLessThan(ids.indexOf(primero.id));
    expect(lista.sucursal.id).toBe(m.sucursal);
    expect(lista.sucursalesParaElegir.map((s) => s.id).sort()).toEqual([m.sucursal, norte].sort());
    // Pedir el orden de la pantalla a mano no cambia las reglas: el ascendente también es válido y es el inverso.
    const asc = dato(
      await leerLaListaDeComprobantesCargados(d, m.ctx(), {
        sucursalElegida: m.sucursal,
        orden: "ASCENDENTE",
      }),
    );
    expect(asc.filas.map((f) => f.id)).toEqual([...ids].reverse());
  });

  it("una sucursal de otra empresa, un campo de más o un valor mal formado son el genérico (la empresa nunca viaja en el pedido)", async () => {
    expect(
      await leerLaListaDeComprobantesCargados(d, m.ctx(), { sucursalElegida: otra.sucursal }),
    ).toMatchObject(GENERICO);
    expect(
      await leerLaListaDeComprobantesCargados(d, m.ctx(), { empresaId: otra.empresa }),
    ).toMatchObject(GENERICO);
    expect(
      await leerLaListaDeComprobantesCargados(d, m.ctx(), {
        sucursalElegida: m.sucursal,
        estado: "OTRO",
      }),
    ).toMatchObject(GENERICO);
    expect(
      await leerLaListaDeComprobantesCargados(d, m.ctx(), {
        sucursalElegida: m.sucursal,
        desde: "01/01/2026",
      }),
    ).toMatchObject(GENERICO);
  });

  it("el detalle trae los correos (nunca los ids de las personas) y, sin permiso para ver personas, null", async () => {
    const c = await cargar({ cae: "70123456789012", caeVencimiento: "2026-12-31" });
    verPersonas = true;
    const detalle = dato(
      await leerElDetalleDelComprobanteCargado(d, m.ctx(), { comprobanteId: c.id }),
    );
    expect(detalle.registradoPor).toBe(`${m.persona.slice(0, 8)}@prueba.test`);
    expect(detalle.registradoEn).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    expect(detalle.cae).toBe("70123456789012");
    expect(JSON.stringify(detalle)).not.toContain(m.persona);
    verPersonas = false;
    const sinPermiso = dato(
      await leerElDetalleDelComprobanteCargado(d, m.ctx(), { comprobanteId: c.id }),
    );
    expect(sinPermiso.registradoPor).toBeNull();
    verPersonas = true;
  });

  it("el detalle de otra empresa, de un id inventado o con campos de más es el genérico", async () => {
    const c = await cargar();
    expect(
      await leerElDetalleDelComprobanteCargado(d, otra.ctx(), { comprobanteId: c.id }),
    ).toMatchObject(GENERICO);
    expect(
      await leerElDetalleDelComprobanteCargado(d, m.ctx(), { comprobanteId: randomUUID() }),
    ).toMatchObject(GENERICO);
    expect(
      await leerElDetalleDelComprobanteCargado(d, m.ctx(), { comprobanteId: c.id, empresaId: "x" }),
    ).toMatchObject(GENERICO);
    expect(
      await leerElDetalleDelComprobanteCargado(d, m.ctx(), { comprobanteId: "x" }),
    ).toMatchObject(GENERICO);
  });

  it("nunca salen la clave de idempotencia, la huella ni los ids de quien cargó", async () => {
    const c = await cargar();
    const lista = dato(
      await leerLaListaDeComprobantesCargados(d, m.ctx(), { sucursalElegida: m.sucursal }),
    );
    const detalle = dato(
      await leerElDetalleDelComprobanteCargado(d, m.ctx(), { comprobanteId: c.id }),
    );
    for (const salida of [lista, detalle]) {
      const claves = clavesDe(salida);
      for (const prohibida of [
        "claveDeIdempotencia",
        "clave_idempotencia",
        "huella",
        "clave",
        "creadoPor",
        "registradoPorId",
      ]) {
        expect(claves.has(prohibida), prohibida).toBe(false);
      }
    }
  });
});
