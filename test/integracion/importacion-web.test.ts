import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  confirmarUnLoteDelArchivoDeComprobantes,
  previsualizarElArchivoDeComprobantes,
} from "../../src/composicion/importacion-web";
import type { DependenciasDeVentaSinEmisionWeb } from "../../src/composicion/venta-sin-emision-web";
import {
  armarCsvSintetico,
  armarExcelSintetico,
  type CasoSintetico,
} from "../utilidades/archivo-sintetico-de-arca";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * La frontera web de la IMPORTACIÓN de ARCA (CVC-7b-3) con una base real, archivos sintéticos (CSV y Excel) y los roles reales: el permiso se pide antes de leer el archivo, el CUIT del Excel se compara con el de los
 * emisores de la EMPRESA (un archivo de otro CUIT se rechaza sin escribir), el sha256 sale del archivo que llega (el navegador no lo manda), un archivo ilegible es un rechazo y no un fallo, confirmar vuelve a leer el
 * archivo (otro archivo no confirma), y lo que sale a la pantalla no lleva documentos ni nombres de clientes ni bigint.
 * Previene: un archivo de otra empresa leído como propio, un operador que importa, un lote que se confirma con otro archivo y datos de clientes que viajan de vuelta.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });
const HOY = hoyDeNegocio();
const DOCUMENTO = "20123456786";

const factura = (numeroDesde: number, puntoDeVenta = 3): CasoSintetico => ({
  nombre: `factura A ${String(numeroDesde)}`,
  fecha: HOY,
  codigoDeTipo: 1,
  puntoDeVenta,
  numeroDesde,
  cae: "70000000000001",
  documento: { codigo: 80, numero: DOCUMENTO },
  denominacion: "Cliente de Prueba 001",
  neto21: "1000.00",
  iva21: "210.00",
  netoTotal: "1000.00",
  totalIva: "210.00",
  total: "1210.00",
});

describe.skipIf(base === null)("venta sin emisión: frontera web de la importación", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let m: MundoDeVentaSinEmision;
  let d: DependenciasDeVentaSinEmisionWeb;
  let cuitDeLaEmpresa: string;
  let ctxOperador: () => ReturnType<MundoDeVentaSinEmision["ctx"]>;
  let numero = 7000;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    const casos = armarCasosDeVentaSinEmision(entorno);
    const consultas = armarConsultasDeVentaSinEmision(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    ctxOperador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
    // El emisor principal no guarda su CUIT: es el de la empresa.
    cuitDeLaEmpresa = (
      await dueno.query<{ cuit: string }>("select cuit from empresa where id = $1", [m.empresa])
    ).rows[0]?.cuit as string;
    const alta = await casos.altaDePuntoDeVentaExterno(m.ctx(), {
      clave: randomUUID(),
      emisorId: m.emisor,
      sucursalId: m.sucursal,
      numero: 3,
      numerosIniciales: [],
    });
    expect(alta.ok).toBe(true);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const comprobantes = () =>
    contar("select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1", [
      m.empresa,
    ]);
  const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  const csv = (...casos: CasoSintetico[]) => armarCsvSintetico(casos);
  const excel = (cuit: string, ...casos: CasoSintetico[]) => armarExcelSintetico(cuit, casos);
  const vista = (archivo: Uint8Array, ctx = m.ctx()) =>
    previsualizarElArchivoDeComprobantes(d, ctx, { sucursalElegida: m.sucursal, archivo });
  const confirmar = (importacionId: string, archivo: Uint8Array, puntoDeVenta = 3, ctx = m.ctx()) =>
    confirmarUnLoteDelArchivoDeComprobantes(d, ctx, {
      sucursalElegida: m.sucursal,
      importacionId,
      puntoDeVenta,
      archivo,
    });

  it("un CSV y un Excel con las mismas filas dan la misma vista previa; el sha256 sale del archivo y la salida no lleva documentos ni nombres", async () => {
    const a = factura(numero++);
    const deCsv = await vista(csv(a));
    const deExcel = await vista(excel(cuitDeLaEmpresa, a));
    for (const r of [deCsv, deExcel]) {
      expect(r.ok).toBe(true);
      if (r.ok && r.dato.archivo === "LEIDO") {
        expect(r.dato.grupos.find((g) => g.puntoDeVenta === 3)).toMatchObject({
          estado: "DE_LA_SUCURSAL",
          nuevas: 1,
        });
      } else {
        throw new Error(`se esperaba un archivo leído: ${JSON.stringify(r)}`);
      }
    }
    const texto = JSON.stringify(deCsv);
    expect(texto.includes(DOCUMENTO)).toBe(false);
    expect(texto.includes("Cliente de Prueba")).toBe(false);
    // Una sola importación por archivo: el mismo CSV otra vez devuelve la misma.
    const otra = await vista(csv(a));
    expect(otra.ok && otra.dato.archivo === "LEIDO" && otra.dato.importacionId).toBe(
      deCsv.ok && deCsv.dato.archivo === "LEIDO" && deCsv.dato.importacionId,
    );
    expect(
      await contar(
        "select count(*) as n from importacion_de_comprobantes where empresa_id = $1 and sha256 = $2",
        [m.empresa, sha(csv(a))],
      ),
    ).toBe(1);
  });

  it("un Excel de OTRO CUIT se rechaza sin escribir; un archivo ilegible y uno vacío son rechazos con su motivo, no fallos", async () => {
    const antes = await contar(
      "select count(*) as n from importacion_de_comprobantes where empresa_id = $1",
      [m.empresa],
    );
    const deOtroCuit = await vista(excel("20111111112", factura(numero++)));
    expect(deOtroCuit).toMatchObject({
      ok: true,
      dato: { archivo: "RECHAZADO", error: { codigo: "ARCHIVO_DE_OTRO_CUIT" } },
    });
    const ilegible = await vista(new TextEncoder().encode("esto no es un reporte de ARCA"));
    expect(ilegible.ok && ilegible.dato.archivo).toBe("RECHAZADO");
    const vacio = await previsualizarElArchivoDeComprobantes(d, m.ctx(), {
      archivo: new Uint8Array(),
    });
    expect(vacio.ok).toBe(false);
    expect(
      await contar("select count(*) as n from importacion_de_comprobantes where empresa_id = $1", [
        m.empresa,
      ]),
    ).toBe(antes);
  });

  it("la entrada es cerrada: ni empresa ni sha256 ni estado los decide el navegador", async () => {
    const archivo = csv(factura(numero++));
    for (const extra of [
      { empresaId: randomUUID() },
      { sha256: "a".repeat(64) },
      { estado: "CONFIRMADA" },
    ]) {
      const r = await previsualizarElArchivoDeComprobantes(d, m.ctx(), {
        sucursalElegida: m.sucursal,
        archivo,
        ...extra,
      });
      expect(r.ok).toBe(false);
    }
  });

  it("el operador no importa: SIN_PERMISO antes de leer nada, y no deja ninguna importación", async () => {
    const archivo = csv(factura(numero++));
    const r = await vista(archivo, ctxOperador());
    expect(r.ok).toBe(false);
    expect(
      await contar(
        "select count(*) as n from importacion_de_comprobantes where empresa_id = $1 and sha256 = $2",
        [m.empresa, sha(archivo)],
      ),
    ).toBe(0);
  });

  it("confirmar un lote vuelve a leer el archivo: el mismo archivo confirma (y repetir no duplica); otro archivo no confirma", async () => {
    const archivo = csv(factura(numero++), factura(numero++));
    const previa = await vista(archivo);
    if (!previa.ok || previa.dato.archivo !== "LEIDO")
      throw new Error("se esperaba un archivo leído");
    const { importacionId } = previa.dato;
    // Otro archivo (otras filas) con la importación vista: el sha256 no coincide.
    const otro = await confirmar(importacionId, csv(factura(numero++)));
    expect(otro.ok).toBe(false);
    expect(await comprobantes()).toBe(0);
    const una = await confirmar(importacionId, archivo);
    expect(una).toMatchObject({ ok: true, dato: { archivo: "LEIDO", nuevas: 2, yaEstaba: false } });
    const dos = await confirmar(importacionId, archivo);
    expect(dos).toMatchObject({ ok: true, dato: { archivo: "LEIDO", nuevas: 2, yaEstaba: true } });
    expect(await comprobantes()).toBe(2);
    // Un punto que el archivo no trae no confirma nada.
    const sinFilas = await confirmar(importacionId, archivo, 4);
    expect(sinFilas.ok).toBe(false);
  });

  it("un operador no confirma un lote ni con la importación de otro", async () => {
    const archivo = csv(factura(numero++));
    const previa = await vista(archivo);
    if (!previa.ok || previa.dato.archivo !== "LEIDO")
      throw new Error("se esperaba un archivo leído");
    const r = await confirmar(previa.dato.importacionId, archivo, 3, ctxOperador());
    expect(r.ok).toBe(false);
    expect(await comprobantes()).toBe(2);
  });
});
