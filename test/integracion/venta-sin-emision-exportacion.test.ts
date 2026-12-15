import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { armarExportarComprobantes } from "../../src/modulos/venta_sin_emision/casos-de-uso/exportar-comprobantes";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  REGLAS_DE_VENTA_SIN_EMISION,
  sumarPersonaDeVentaSinEmision,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * Exportar los comprobantes cargados (CVC-5; subdiario por sucursal y período) con una base real y los roles reales. Es de LECTURA: cubre el permiso (`ventas_cargadas.exportar`: el operador no exporta), la UNA
 * sucursal (nunca «todas»; fuera de alcance o de otra empresa se rechaza; alcance vacío no exporta nada), el aislamiento por empresa y por sucursal, el período (inclusivo, ambos extremos obligatorios y válidos),
 * el dinero exacto con el signo de la nota de crédito, el tope de filas (rechaza el pedido entero), la auditoría sin datos de clientes y que exportar no cambia ningún comprobante.
 * Previene: un archivo con filas de otra sucursal o empresa, un operador que descarga el subdiario, un archivo cortado en silencio y datos de clientes en la auditoría.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();
const NOMBRE_DEL_CLIENTE = "Cliente Reservado SA";

describe.skipIf(base === null)("venta sin emisión: exportación de comprobantes cargados", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let norte: string;
  let puntoCentro: string;
  let puntoNorte: string;
  let conceptoId: string;
  let numero = 70000;
  let puntoSiguiente = 20;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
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
    puntoCentro = await nuevoPunto(m, m.sucursal);
    puntoNorte = await nuevoPunto(m, norte);
    conceptoId = valor(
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
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  async function nuevoPunto(mundo: MundoDeVentaSinEmision, sucursal: string) {
    return valor(
      await casos.altaDePuntoDeVentaExterno(mundo.ctx(), {
        clave: clave(),
        emisorId: mundo.emisor,
        sucursalId: sucursal,
        numero: puntoSiguiente++,
        numerosIniciales: [],
      }),
    ).punto.id;
  }
  const cargar = async (parcial: Record<string, unknown> = {}, mundo = m) =>
    valor(
      await casos.cargarComprobante(mundo.ctx(), {
        clave: clave(),
        puntoId: puntoCentro,
        tipo: "FACTURA_A",
        numero: numero++,
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        receptorNombre: NOMBRE_DEL_CLIENTE,
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" },
        ...parcial,
      }),
    ).comprobante;
  const exportar = (entrada: Record<string, unknown> = {}, ctx = m.ctx()) =>
    casos.exportarComprobantesCargados(ctx, {
      sucursalElegida: m.sucursal,
      desde: HOY,
      hasta: HOY,
      ...entrada,
    });
  const conteos = async () =>
    (
      await dueno.query<{ comprobantes: string; cambios: string }>(
        `select count(*)::text as comprobantes, coalesce(sum(version), 0)::text as cambios
           from comprobante_de_venta_cargado where empresa_id = $1`,
        [m.empresa],
      )
    ).rows[0];
  const auditorias = async () =>
    (
      await dueno.query<{ despues: Record<string, unknown> }>(
        "select despues from auditoria_empresa where empresa_id = $1 and accion = 'COMPROBANTES_DE_VENTA_CARGADOS_EXPORTADOS' order by creado_en",
        [m.empresa],
      )
    ).rows;

  it("trae solo los de la sucursal elegida, ordenados, con el dinero exacto y la nota de crédito en negativo", async () => {
    const factura = await cargar({ numero: 71000 });
    const nota = await cargar({
      tipo: "NOTA_CREDITO_A",
      numero: 71001,
      facturaAsociadaId: factura.id,
      lineas: [{ conceptoId, alicuota: "21", importe: "100.00" }],
      total: "121.00",
    });
    const enNorte = await cargar({ puntoId: puntoNorte, numero: 71002 });
    const r = valor(await exportar());
    expect(r.sucursal.id).toBe(m.sucursal);
    const ids = r.filas.map((f) => f.id);
    expect(ids).toContain(factura.id);
    expect(ids).toContain(nota.id);
    expect(ids).not.toContain(enNorte.id);
    expect(r.filas.find((f) => f.id === factura.id)?.importe).toBe("1210.00");
    expect(r.filas.find((f) => f.id === nota.id)?.importe).toBe("-121.00");
    // El orden es el de la lista: la factura antes que su nota (mismo día, mismo punto, número menor).
    expect(ids.indexOf(factura.id)).toBeLessThan(ids.indexOf(nota.id));
    expect(valor(await exportar({ sucursalElegida: norte })).filas.map((f) => f.id)).toContain(
      enNorte.id,
    );
  });

  it("nunca «todas»: sin sucursal elegida y con dos abiertas no hay archivo; una ajena o inventada no se reemplaza", async () => {
    expect(error(await exportar({ sucursalElegida: undefined }))).toBe("SUCURSAL_NO_ELEGIDA");
    expect(error(await exportar({ sucursalElegida: otra.sucursal }))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    expect(error(await exportar({ sucursalElegida: randomUUID() }))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    expect(error(await exportar({ sucursalElegida: "no-es-un-id" }))).toBe(
      "IDENTIFICADOR_INVALIDO",
    );
  });

  it("el operador no exporta (solo gerente y administrador), con o sin sucursal en su alcance", async () => {
    const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
    expect(error(await exportar({}, operador()))).toBe("SIN_PERMISO");
    const administrador = await sumarPersonaDeVentaSinEmision(dueno, m, "ADMINISTRADOR");
    expect(valor(await exportar({}, administrador())).sucursal.id).toBe(m.sucursal);
  });

  it("otra empresa no ve los comprobantes de esta ni los de esta salen en la suya", async () => {
    const conceptoAjeno = valor(
      await casos.crearConceptoDeVentaCargada(otra.ctx(), {
        clave: clave(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
    const puntoAjeno = await nuevoPunto(otra, otra.sucursal);
    const ajeno = await cargar(
      {
        puntoId: puntoAjeno,
        numero: 72000,
        lineas: [{ conceptoId: conceptoAjeno, alicuota: "21", importe: "1000.00" }],
      },
      otra,
    );
    const propio = await cargar({ numero: 72001 });
    const filasPropias = valor(await exportar()).filas.map((f) => f.id);
    const filasAjenas = valor(
      await casos.exportarComprobantesCargados(otra.ctx(), {
        sucursalElegida: otra.sucursal,
        desde: HOY,
        hasta: HOY,
      }),
    ).filas.map((f) => f.id);
    expect(filasPropias).toContain(propio.id);
    expect(filasPropias).not.toContain(ajeno.id);
    expect(filasAjenas).toContain(ajeno.id);
    expect(filasAjenas).not.toContain(propio.id);
  });

  it("el período es obligatorio, inclusivo en los dos extremos y válido", async () => {
    const ayer = new Date(Date.parse(`${HOY}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const delDia = await cargar({ numero: 73000 });
    const deAyer = await cargar({ numero: 73001, fecha: ayer });
    const soloHoy = valor(await exportar({ desde: HOY, hasta: HOY })).filas.map((f) => f.id);
    expect(soloHoy).toContain(delDia.id);
    expect(soloHoy).not.toContain(deAyer.id);
    const ambos = valor(await exportar({ desde: ayer, hasta: HOY })).filas.map((f) => f.id);
    expect(ambos).toContain(delDia.id);
    expect(ambos).toContain(deAyer.id);
    expect(error(await exportar({ desde: HOY, hasta: ayer }))).toBe("FILTRO_INVALIDO");
    expect(error(await exportar({ desde: "2026-02-30", hasta: HOY }))).toBe("FILTRO_INVALIDO");
    expect(error(await exportar({ desde: "ayer", hasta: HOY }))).toBe("FILTRO_INVALIDO");
  });

  it("los anulados salen con su estado y su motivo; nada se borra", async () => {
    const c = await cargar({ numero: 74000 });
    valor(
      await casos.anularComprobante(m.ctx(), {
        comprobanteId: c.id,
        versionEsperada: c.version,
        motivo: "Se cargó dos veces",
      }),
    );
    const fila = valor(await exportar()).filas.find((f) => f.id === c.id);
    expect(fila?.estado).toBe("ANULADO");
    expect(fila?.motivoDeAnulacion).toBe("Se cargó dos veces");
  });

  it("exportar dos veces el mismo período da las mismas filas, deja dos registros de auditoría sin los datos y no cambia ningún comprobante", async () => {
    await cargar({ numero: 75000 });
    const antes = await conteos();
    const registrosAntes = (await auditorias()).length;
    const primera = valor(await exportar());
    const segunda = valor(await exportar());
    expect(segunda.filas).toEqual(primera.filas);
    expect(await conteos()).toEqual(antes);
    const registros = await auditorias();
    expect(registros.length - registrosAntes).toBe(2);
    const ultimo = registros[registros.length - 1]?.despues ?? {};
    expect(Object.keys(ultimo).sort()).toEqual(["desde", "filas", "hasta"]);
    expect(ultimo["filas"]).toBe(primera.filas.length);
    // Ni el nombre ni el documento de ningún cliente quedan en ninguna constancia.
    const texto = JSON.stringify(registros);
    expect(texto.includes(NOMBRE_DEL_CLIENTE)).toBe(false);
  });

  it("dos exportaciones a la vez dan lo mismo y cada una deja su registro", async () => {
    const antes = (await auditorias()).length;
    const [a, b] = await Promise.all([exportar(), exportar()]);
    expect(valor(a).filas).toEqual(valor(b).filas);
    expect((await auditorias()).length - antes).toBe(2);
  });

  it("por encima del tope rechaza el pedido entero (nunca un archivo cortado) y no deja registro", async () => {
    const total = valor(await exportar()).filas.length;
    expect(total).toBeGreaterThan(2);
    const antes = (await auditorias()).length;
    const conTope = armarExportarComprobantes(
      { transacciones: entorno, reglas: REGLAS_DE_VENTA_SIN_EMISION },
      total - 1,
    );
    expect(
      error(await conTope(m.ctx(), { sucursalElegida: m.sucursal, desde: HOY, hasta: HOY })),
    ).toBe("EXPORTACION_DEMASIADO_GRANDE");
    expect((await auditorias()).length).toBe(antes);
    const justo = armarExportarComprobantes(
      { transacciones: entorno, reglas: REGLAS_DE_VENTA_SIN_EMISION },
      total,
    );
    expect(
      valor(await justo(m.ctx(), { sucursalElegida: m.sucursal, desde: HOY, hasta: HOY })).filas,
    ).toHaveLength(total);
  });

  it("si el registro de auditoría falla no sale ningún archivo", async () => {
    const roto = crearEntornoDeVentaSinEmision(propia.base, 4, (tx) => ({
      ...tx,
      auditoria: { registrar: () => Promise.reject(new Error("falla de la auditoría")) },
    }));
    try {
      const casosRotos = armarCasosDeVentaSinEmision(roto);
      await expect(
        casosRotos.exportarComprobantesCargados(m.ctx(), {
          sucursalElegida: m.sucursal,
          desde: HOY,
          hasta: HOY,
        }),
      ).rejects.toThrow("falla de la auditoría");
    } finally {
      await roto.cerrar();
    }
  });
});
