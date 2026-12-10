import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  leerElTopeDelComprobante,
  leerLasFacturasParaUnaNota,
  leerLosDatosParaCargar,
  type DependenciasDeDatosParaCargarWeb,
} from "../../src/composicion/datos-para-cargar-web";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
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
 * La frontera web de las lecturas del formulario de carga (CVC-3c-1) con una base real: de lo que manda el navegador a la consulta del módulo y lo que vuelve. Cubre: una clave de más (`empresaId`) o un id mal
 * formado no llegan (el genérico); sin sucursal elegida con dos abiertas vuelve el código de «Elegí una sucursal.»; salen solo los campos de la lista de permitidos (nunca la clave de idempotencia, la versión ni quién creó
 * un concepto); el tope informa y no muestra su monto. Previene: que el navegador fije la empresa o la sucursal y que se filtre un campo interno.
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

describe.skipIf(base === null)("venta sin emisión: frontera web de las lecturas de carga", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let d: DependenciasDeDatosParaCargarWeb;
  let punto: string;
  let concepto: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    const consultas = armarConsultasDeVentaSinEmision(entorno);
    d = { consultas: () => consultas, respuesta: { registrar: () => undefined } };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    await dueno.query("insert into sucursal (empresa_id, nombre) values ($1, 'Norte')", [
      m.empresa,
    ]);
    punto = valor(
      await casos.altaDePuntoDeVentaExterno(m.ctx(), {
        clave: clave(),
        emisorId: m.emisor,
        sucursalId: m.sucursal,
        numero: 11,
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

  it("los datos salen campo por campo y solo de la sucursal elegida; sin elegir, el código de «Elegí una sucursal.»", async () => {
    const r = await leerLosDatosParaCargar(d, m.ctx(), { sucursalElegida: m.sucursal });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.dato.puntos.map((p) => p.id)).toEqual([punto]);
    expect(r.dato.conceptos.map((c) => c.id)).toEqual([concepto]);
    expect([...clavesDe(r.dato)].sort()).toEqual(
      [
        "activa",
        "alicuotaPorDefecto",
        "fecha",
        "id",
        "letrasPermitidas",
        "letrasVerificables",
        "nombre",
        "numero",
        "puntos",
        "conceptos",
        "medios",
        "siguientes",
        "sucursal",
        "sucursalesParaElegir",
        "tipo",
      ].sort(),
    );
    const sinElegir = await leerLosDatosParaCargar(d, m.ctx(), {});
    expect(sinElegir).toMatchObject({ ok: false, error: { codigo: "FISCAL_SUCURSAL_NO_ELEGIDA" } });
  });

  it("una clave de más, un id mal formado o una fecha mal escrita no llegan a la consulta: el genérico", async () => {
    expect(await leerLosDatosParaCargar(d, m.ctx(), { empresaId: randomUUID() })).toMatchObject(
      GENERICO,
    );
    expect(await leerLosDatosParaCargar(d, m.ctx(), { sucursalElegida: "x" })).toMatchObject(
      GENERICO,
    );
    expect(
      await leerLosDatosParaCargar(d, m.ctx(), { sucursalElegida: m.sucursal, fecha: "ayer" }),
    ).toMatchObject(GENERICO);
    expect(await leerLasFacturasParaUnaNota(d, m.ctx(), { empresaId: randomUUID() })).toMatchObject(
      GENERICO,
    );
    expect(
      await leerLasFacturasParaUnaNota(d, m.ctx(), { sucursalElegida: m.sucursal, numero: "1.5" }),
    ).toMatchObject(GENERICO);
    expect(await leerElTopeDelComprobante(d, m.ctx(), { fecha: HOY })).toMatchObject(GENERICO);
    expect(
      await leerElTopeDelComprobante(d, m.ctx(), { fecha: HOY, total: "1.00", x: 1 }),
    ).toMatchObject(GENERICO);
  });

  it("las facturas salen solo con los campos permitidos y el tope no muestra su monto", async () => {
    const f = valor(
      await casos.cargarComprobante(m.ctx(), {
        clave: clave(),
        puntoId: punto,
        tipo: "FACTURA_A",
        numero: 5,
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" },
      }),
    ).comprobante;
    const r = await leerLasFacturasParaUnaNota(d, m.ctx(), {
      sucursalElegida: m.sucursal,
      numero: "5",
    });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(r.dato.map((x) => x.id)).toEqual([f.id]);
    expect(Object.keys(r.dato[0] ?? {}).sort()).toEqual(
      [
        "clienteId",
        "fecha",
        "id",
        "numero",
        "puntoId",
        "puntoNumero",
        "receptorDocumento",
        "receptorNombre",
        "saldo",
        "tipo",
        "total",
      ].sort(),
    );
    const tope = await leerElTopeDelComprobante(d, m.ctx(), { fecha: HOY, total: "10000000.00" });
    expect(tope).toEqual({ ok: true, dato: { estado: "HAY_QUE_IDENTIFICAR" } });
  });
});
