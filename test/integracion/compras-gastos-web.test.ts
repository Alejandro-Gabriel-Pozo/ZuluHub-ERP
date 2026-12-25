import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { crearConsultasDeIdentidad } from "../../src/modulos/identidad/publico";
import {
  ajustarLaImputacion,
  anularElGasto,
  cotizarElGasto,
  fichaDelGasto,
  listarLosGastos,
  registrarElGasto,
  rubrosParaElegir,
  type DependenciasDeGastosWeb,
} from "../../src/composicion/gastos-web";
import { valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Compras GS-2: «Gastos» para la pantalla, con una base real y la frontera del navegador. Se prueba: lo que sale a la pantalla (nunca quién lo cargó ni ids de persona), que MIRAR no escribe, que sin `costos.ver`
 * (`conImportes: false`) no sale ningún importe, los errores con texto propio (los porcentajes que no suman 100 y la factura repetida) y que todo lo demás es el genérico (permiso, alcance, pedido con claves de más),
 * que repetir el mismo pedido no duplica y que lo que manda el navegador no puede fijar la empresa ni quién actúa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const GENERICO = { ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } };
/** El guard del servidor rechaza con su propio código (sin permiso), que pasa tal cual a la pantalla. */
const SIN_PERMISO = { ok: false, error: { codigo: "SIN_PERMISO" } };

describe.skipIf(base === null)("composición web: gastos", () => {
  let c: MontajeDeCompras;
  let d: DependenciasDeGastosWeb;
  const registrados: string[] = [];

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    const identidad = crearConsultasDeIdentidad({
      transacciones: c.entorno,
      reglas: REGLAS_DE_EMPRESA,
    });
    d = {
      casosDeUso: () => c.casos,
      consultas: () => c.consultas,
      consultasDeIdentidad: () => identidad,
      respuesta: { registrar: (x) => registrados.push(x) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Electricidad" }),
    ).rubro.id;
    return { e, proveedor, rubro, cuit: cuitUnico() };
  };
  type M = Awaited<ReturnType<typeof armar>>;
  const pedido = (m: M, cambios: Record<string, unknown> = {}, clave: string = randomUUID()) => ({
    clave,
    proveedorId: m.proveedor,
    gasto: {
      tipo: "FACTURA_A",
      puntoDeVenta: 5,
      numero: numeroUnico(),
      fecha: "2026-10-15",
      renglones: [{ rubroId: m.rubro, neto: "10000.00", alicuota: "21" }],
      totalSegunFactura: "12100.00",
      cuitDelProveedor: m.cuit,
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
      ...cambios,
    },
  });
  const cuantos = (m: M) =>
    c.contar(
      "select count(*) as n from comprobante_de_proveedor where empresa_id = $1 and naturaleza = 'GASTO'",
      [m.e.empresa],
    );

  it("registrar devuelve solo el id, si ya existía y si hay un gasto parecido; repetir el mismo pedido (doble toque) no duplica", async () => {
    const m = await armar();
    const p = pedido(m);
    const r = await registrarElGasto(d, m.e.gerente, p);
    expect(r).toEqual({
      ok: true,
      dato: { comprobanteId: expect.any(String) as string, yaExistia: false, repetidoDe: null },
    });
    const otra = await registrarElGasto(d, m.e.gerente, p);
    expect(otra).toMatchObject({ ok: true, dato: { yaExistia: true } });
    expect(await cuantos(m)).toBe(1);
    // Un gasto parecido (mismo total y proveedor a 7 días) avisa con el id del primero.
    const parecido = await registrarElGasto(d, m.e.gerente, pedido(m, { fecha: "2026-10-18" }));
    expect(parecido).toMatchObject({
      ok: true,
      dato: { repetidoDe: r.ok ? r.dato.comprobanteId : null },
    });
  });

  it("la lista y la ficha salen sin ids de persona; con importes solo si se piden; mirar no escribe", async () => {
    const m = await armar();
    const hecho = await registrarElGasto(d, m.e.gerente, pedido(m));
    if (!hecho.ok) throw new Error("tenía que registrarse");
    const antes = await cuantos(m);
    const lista = await listarLosGastos(d, m.e.gerente, {}, true);
    expect(lista).toMatchObject({ ok: true, dato: { siguiente: null } });
    const fila = lista.ok ? lista.dato.gastos[0] : undefined;
    expect(Object.keys(fila ?? {}).sort()).toEqual(
      [
        "comprobanteId",
        "estado",
        "fechaNegocio",
        "numero",
        "periodo",
        "proveedor",
        "puntoDeVenta",
        "rubros",
        "tipo",
        "totalSegunFactura",
      ].sort(),
    );
    expect(fila).toMatchObject({
      rubros: ["Electricidad"],
      totalSegunFactura: "12100.00",
      estado: "A_PAGAR",
    });
    const sin = await listarLosGastos(d, m.e.gerente, {}, false);
    expect(sin.ok && sin.dato.gastos[0]?.totalSegunFactura).toBeNull();
    const ficha = await fichaDelGasto(d, m.e.gerente, hecho.dato.comprobanteId, true);
    expect(ficha).toMatchObject({
      ok: true,
      dato: {
        estado: "A_PAGAR",
        periodo: "2026-10-01",
        totales: { totalSegunFactura: "12100.00" },
      },
    });
    expect(JSON.stringify(ficha)).not.toContain(m.e.personaDelGerente);
    const fichaSin = await fichaDelGasto(d, m.e.gerente, hecho.dato.comprobanteId, false);
    expect(fichaSin.ok && fichaSin.dato.totales).toBeNull();
    expect(await cuantos(m)).toBe(antes);
  });

  it("los porcentajes que no suman 100 y la factura repetida tienen su texto; el resto es el genérico", async () => {
    const m = await armar();
    const suma99 = pedido(m, {
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "39" },
      ],
    });
    expect(await registrarElGasto(d, m.e.gerente, suma99)).toEqual({
      ok: false,
      error: expect.objectContaining({ codigo: "COMPRAS_GASTO_IMPUTACION_INVALIDA" }) as unknown,
    });
    expect(await cuantos(m)).toBe(0);
    const p = pedido(m);
    valorDe(
      await c.casos.registrarGasto(m.e.gerente, {
        clave: p.clave,
        proveedorId: p.proveedorId,
        gasto: p.gasto,
      }),
    );
    const repetida = await registrarElGasto(d, m.e.gerente, { ...p, clave: randomUUID() });
    expect(repetida).toMatchObject({ ok: false, error: { codigo: "COMPRAS_FACTURA_REPETIDA" } });
    expect(await registrarElGasto(d, m.e.operador, pedido(m))).toMatchObject(SIN_PERMISO);
    expect(await listarLosGastos(d, m.e.operador, {}, false)).toMatchObject(SIN_PERMISO);
    expect(await fichaDelGasto(d, m.e.operador, randomUUID(), false)).toMatchObject(SIN_PERMISO);
    expect(await fichaDelGasto(d, m.e.gerente, randomUUID(), true)).toMatchObject(GENERICO);
    expect(await fichaDelGasto(d, m.e.gerente, "no-es-uuid", true)).toMatchObject(GENERICO);
    expect(await listarLosGastos(d, m.e.gerente, { despues: "roto" }, false)).toMatchObject(
      GENERICO,
    );
    expect(await rubrosParaElegir(d, m.e.operador)).toMatchObject(SIN_PERMISO);
    expect(await cotizarElGasto(d, m.e.operador, {})).toMatchObject(GENERICO);
  });

  it("lo que manda el navegador no puede fijar la empresa, la persona ni el estado: un pedido con claves de más es el genérico y no escribe nada", async () => {
    const m = await armar();
    const ajena = await armar();
    for (const extra of [
      { empresaId: ajena.e.empresa },
      { personaId: ajena.e.personaDelGerente },
      { estado: "ANULADO" },
      { registradoPor: ajena.e.personaDelGerente },
    ]) {
      expect(await registrarElGasto(d, m.e.gerente, { ...pedido(m), ...extra })).toMatchObject(
        GENERICO,
      );
    }
    expect(
      await registrarElGasto(d, m.e.gerente, pedido(m, { sucursalId: m.e.sucursal })),
    ).toMatchObject(GENERICO);
    expect(await cuantos(m)).toBe(0);
    expect(await cuantos(ajena)).toBe(0);
  });

  it("los rubros para elegir son solo los activos de la empresa; la cotización usa la misma cuenta del alta (una línea de cantidad 1)", async () => {
    const m = await armar();
    expect(await rubrosParaElegir(d, m.e.gerente)).toEqual({
      ok: true,
      dato: [{ id: m.rubro, nombre: "Electricidad" }],
    });
    const cotizada = await cotizarElGasto(d, m.e.gerente, {
      tipo: "FACTURA_A",
      lineas: [{ cantidadFacturada: "1", precioNeto: "10000.00", alicuota: "21" }],
      totalSegunFactura: "12100.00",
    });
    expect(cotizada).toMatchObject({
      ok: true,
      dato: {
        lineas: [{ netoDeLinea: "10000.00", ivaDeLinea: "2100.00" }],
        totalCalculado: "12100.00",
        totalCoincide: true,
        diferenciaDelTotal: { estado: "IGUAL", diferencia: "0.00", tope: "1.00" },
      },
    });
    expect(await cuantos(m)).toBe(0);
  });

  it("repartido y fuera del tope, la cotización anticipa el MISMO rechazo que el alta (código, texto e importe); con una sola parte, ninguno", async () => {
    const m = await armar();
    const cotizar = async (seReparte: boolean) => {
      const r = await cotizarElGasto(d, m.e.gerente, {
        tipo: "FACTURA_A",
        lineas: [{ cantidadFacturada: "1", precioNeto: "10000.00", alicuota: "21" }],
        totalSegunFactura: "12102.50",
        seReparte,
      });
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      return r.dato.rechazo;
    };
    expect(await cotizar(false)).toBeNull();
    const anticipado = await cotizar(true);
    expect(anticipado).toMatchObject({
      codigo: "COMPRAS_DIFERENCIA_NO_SE_REPARTE",
      parametros: { importe: "2.50" },
    });
    const alta = await registrarElGasto(
      d,
      m.e.gerente,
      pedido(m, {
        totalSegunFactura: "12102.50",
        motivoDeLaDiferencia: "Redondeo del proveedor",
      }),
    );
    expect(alta).toEqual({ ok: false, error: anticipado });
    expect(await cuantos(m)).toBe(0);
  });

  it("ajustar y anular para la pantalla: el pedido sale por lista de permitidos, el ajuste muestra el historial con el correo de quien ajustó (nunca su id) y anular deja el gasto «Anulado» con su motivo", async () => {
    const m = await armar();
    const hecho = await registrarElGasto(d, m.e.gerente, pedido(m));
    if (!hecho.ok) throw new Error("tenía que registrarse");
    const id = hecho.dato.comprobanteId;
    const ajuste = (extra: Record<string, unknown> = {}, clave: string = randomUUID()) => ({
      clave,
      comprobanteId: id,
      sobreAjuste: 0,
      motivo: "El medidor es compartido",
      imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
      ...extra,
    });
    // Claves de más (la empresa, el cargo, quién ajusta) no se leen: el pedido se rechaza entero (el genérico).
    expect(
      await ajustarLaImputacion(d, m.e.gerente, { ...ajuste(), empresaId: randomUUID() }),
    ).toMatchObject(GENERICO);
    expect(
      await ajustarLaImputacion(d, m.e.gerente, { ...ajuste(), importe: "1.00" }),
    ).toMatchObject(GENERICO);
    const clave = randomUUID();
    const hecha = await ajustarLaImputacion(d, m.e.gerente, ajuste({}, clave));
    expect(hecha).toEqual({
      ok: true,
      dato: { comprobanteId: id, numero: 1, yaExistia: false, yaEstaba: false },
    });
    // Repetir (doble toque) no duplica.
    expect(await ajustarLaImputacion(d, m.e.gerente, ajuste({}, clave))).toMatchObject({
      ok: true,
      dato: { yaExistia: true },
    });
    const ficha = await fichaDelGasto(d, m.e.gerente, id, true);
    if (!ficha.ok) throw new Error("la ficha tenía que salir");
    expect(ficha.dato.ajusteVigente).toBe(1);
    expect(ficha.dato.imputaciones).toEqual([
      { sucursalId: m.e.sucursal, porcentaje: "100.00", importe: "12100.00" },
    ]);
    expect(ficha.dato.historial.map((h) => [h.numero, h.motivo])).toEqual([
      [0, null],
      [1, "El medidor es compartido"],
    ]);
    const correo = ficha.dato.historial[1]?.registradoPor;
    expect(typeof correo).toBe("string");
    expect(JSON.stringify(ficha)).not.toContain(m.e.personaDelGerente);
    // Sin permiso para ver personas, el «quién» sale en null y la ficha sale igual.
    const sinPersonas: DependenciasDeGastosWeb = {
      ...d,
      consultasDeIdentidad: () => ({
        personasParaMostrar: () => Promise.resolve({ ok: false, error: "SIN_PERMISO" }),
      }),
    };
    const sinCorreo = await fichaDelGasto(sinPersonas, m.e.gerente, id, true);
    expect(sinCorreo.ok && sinCorreo.dato.historial[1]?.registradoPor).toBeNull();
    // El operador no ajusta ni anula (el guard lo rechaza con su propio código).
    expect(await ajustarLaImputacion(d, m.e.operador, ajuste())).toMatchObject(SIN_PERMISO);
    expect(
      await anularElGasto(d, m.e.operador, { comprobanteId: id, motivo: "Se cargó mal" }),
    ).toMatchObject(SIN_PERMISO);
    // Anular: sin motivo no; con motivo queda «Anulado» con su motivo; dos veces, el genérico.
    expect(await anularElGasto(d, m.e.gerente, { comprobanteId: id, motivo: "" })).toMatchObject({
      ok: false,
    });
    expect(
      await anularElGasto(d, m.e.gerente, { comprobanteId: id, motivo: "Se cargó mal", otro: 1 }),
    ).toMatchObject(GENERICO);
    expect(
      await anularElGasto(d, m.e.gerente, { comprobanteId: id, motivo: "Se cargó mal" }),
    ).toEqual({ ok: true, dato: { anulada: true } });
    const anulado = await fichaDelGasto(d, m.e.gerente, id, true);
    expect(anulado).toMatchObject({
      ok: true,
      dato: { estado: "ANULADO", motivoDeAnulacion: "Se cargó mal" },
    });
    expect(
      await anularElGasto(d, m.e.gerente, { comprobanteId: id, motivo: "Se cargó mal" }),
    ).toMatchObject(GENERICO);
    // Un gasto anulado no se ajusta.
    expect(await ajustarLaImputacion(d, m.e.gerente, ajuste({ sobreAjuste: 1 }))).toMatchObject(
      GENERICO,
    );
  });
});
