import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  anularLaMarca,
  marcarLaSalida,
  salidasDeUnGasto,
  type DependenciasDeSalidasDeUnGastoWeb,
} from "../../src/composicion/salidas-de-un-gasto-web";
import { crearConsultasDeIdentidad } from "../../src/modulos/identidad/publico";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Compras GS-MARCA, «Esa salida ya tiene factura» para la pantalla, con una base real y la frontera del navegador: lo que sale (candidatas y marcas SIN importes, SIN nombres de terceros y con el correo de quien marcó,
 * nunca su id de persona), que mirar no escribe, que un pedido con claves de más o sin clave es el rechazo de la entrada, que sin permiso o con un error de negocio (también «ya marcada») sale el genérico y que repetir
 * el mismo envío (doble toque) no marca dos veces.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const GENERICO = { ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } };
const SIN_PERMISO = { ok: false, error: { codigo: "SIN_PERMISO" } };

describe.skipIf(base === null)("composición web: salidas de un gasto (GS-MARCA)", () => {
  let c: MontajeDeCompras;
  let d: DependenciasDeSalidasDeUnGastoWeb;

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
      respuesta: { registrar: () => undefined },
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
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Limpieza" }),
    ).rubro.id;
    const { cajaId, sesionId } = await c.cajaAbierta(e, "100000.00");
    const medioDePagoId = (
      await c.filas<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
        [e.empresa],
      )
    )[0]?.id as string;
    const fecha = (
      await c.filas<{ f: string }>(
        "select fecha_negocio::text as f from sesion_caja where id = $1",
        [sesionId],
      )
    )[0]?.f as string;
    const salida = valorDe(
      await c.cajaCasos.registrarSalidaDeDinero(e.gerente, {
        claveDeIdempotencia: nuevoId(),
        cajaId,
        medioDePagoId,
        cuentaDeCobroId: null,
        categoria: "GASTO_MENOR",
        importe: { moneda: "ARS", monto: "12100.00" },
        motivo: "Limpieza general",
        tercero: { nombre: "Pérez" },
        rubroId: rubro,
        sucursalImputadaId: null,
      }),
    ).movimientoDeDineroId;
    const gasto = valorDe(
      await c.casos.registrarGasto(e.gerente, {
        clave: nuevoId(),
        proveedorId: proveedor,
        gasto: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha,
          vencimientoDePago: null,
          renglones: [{ rubroId: rubro, neto: "10000", alicuota: "21" }],
          percepciones: null,
          totalSegunFactura: "12100.00",
          cuitDelProveedor: cuitUnico(),
          imputaciones: [{ sucursalId: e.sucursal, porcentaje: "100" }],
        },
      }),
    ).comprobanteId;
    return { e, salida, gasto };
  };
  const marcas = (empresa: string) =>
    c.contar("select count(*) as n from salida_de_dinero_con_gasto where empresa_id = $1", [
      empresa,
    ]);

  it("lista las candidatas sin importes ni nombres de terceros; marcar la mueve a «marcadas» con el correo de quien marcó (no su id) y repetir el envío no marca dos veces", async () => {
    const m = await armar();
    const antes = await salidasDeUnGasto(d, m.e.gerente, m.gasto);
    expect(antes).toEqual({
      ok: true,
      dato: {
        candidatas: [
          {
            salidaId: m.salida,
            fechaNegocio: expect.any(String) as string,
            motivo: "Limpieza general",
          },
        ],
        marcadas: [],
      },
    });
    expect(Object.keys((antes.ok ? antes.dato.candidatas[0] : {}) ?? {}).sort()).toEqual([
      "fechaNegocio",
      "motivo",
      "salidaId",
    ]);
    expect(await marcas(m.e.empresa)).toBe(0);

    const pedido = {
      clave: nuevoId(),
      salidaId: m.salida,
      comprobanteId: m.gasto,
      motivo: "Ya llegó la factura",
    };
    const r = await marcarLaSalida(d, m.e.gerente, pedido);
    expect(r).toEqual({
      ok: true,
      dato: { marcaId: expect.any(String) as string, yaExistia: false },
    });
    const otra = await marcarLaSalida(d, m.e.gerente, pedido);
    expect(otra).toMatchObject({ ok: true, dato: { yaExistia: true } });
    expect(await marcas(m.e.empresa)).toBe(1);

    const despues = await salidasDeUnGasto(d, m.e.gerente, m.gasto);
    expect(despues.ok && despues.dato.candidatas).toEqual([]);
    expect(despues.ok && despues.dato.marcadas).toEqual([
      {
        marcaId: expect.any(String) as string,
        salida: { fechaNegocio: expect.any(String) as string, motivo: "Limpieza general" },
        motivoDeLaMarca: "Ya llegó la factura",
        registradoPor: expect.stringContaining("@") as string,
        registradoEn: expect.any(String) as string,
      },
    ]);
    expect(JSON.stringify(despues)).not.toContain(m.e.personaDelGerente);
    expect(JSON.stringify(despues)).not.toContain("Pérez");
  });

  it("lo que manda el navegador: claves de más, sin clave o sin motivo son el rechazo de la entrada y no escriben; la empresa y la persona no se leen del pedido", async () => {
    const m = await armar();
    const valido = {
      clave: nuevoId(),
      salidaId: m.salida,
      comprobanteId: m.gasto,
      motivo: "Ya llegó la factura",
    };
    for (const roto of [
      { ...valido, empresaId: randomUUID() },
      { ...valido, personaId: randomUUID() },
      { ...valido, importe: "1.00" },
      { salidaId: m.salida, comprobanteId: m.gasto, motivo: "x" },
      { ...valido, salidaId: "no-es-un-id" },
      { ...valido, motivo: "   " },
    ]) {
      const r = await marcarLaSalida(d, m.e.gerente, roto);
      expect(r.ok, JSON.stringify(Object.keys(roto))).toBe(false);
    }
    expect(await marcas(m.e.empresa)).toBe(0);
  });

  it("sin permiso sale el rechazo del guard (el operador); una salida que no corresponde, ya marcada o una marca inexistente salen como el genérico; anular la marca la devuelve a las candidatas", async () => {
    const m = await armar();
    const pedido = {
      clave: nuevoId(),
      salidaId: m.salida,
      comprobanteId: m.gasto,
      motivo: "Ya llegó la factura",
    };
    expect(await marcarLaSalida(d, m.e.operador, pedido)).toMatchObject(SIN_PERMISO);
    expect(await salidasDeUnGasto(d, m.e.operador, m.gasto)).toMatchObject(SIN_PERMISO);
    expect(
      await marcarLaSalida(d, m.e.gerente, { ...pedido, salidaId: randomUUID() }),
    ).toMatchObject(GENERICO);
    expect(await marcas(m.e.empresa)).toBe(0);

    const hecha = await marcarLaSalida(d, m.e.gerente, pedido);
    expect(hecha.ok).toBe(true);
    // Ya marcada (con otra clave): el genérico, no un texto propio ni el id de la ganadora.
    expect(await marcarLaSalida(d, m.e.gerente, { ...pedido, clave: nuevoId() })).toMatchObject(
      GENERICO,
    );
    const marcaId = hecha.ok ? hecha.dato.marcaId : "";
    expect(
      await anularLaMarca(d, m.e.operador, { clave: nuevoId(), marcaId, motivo: "Me equivoqué" }),
    ).toMatchObject(SIN_PERMISO);
    expect(
      await anularLaMarca(d, m.e.gerente, {
        clave: nuevoId(),
        marcaId: randomUUID(),
        motivo: "Me equivoqué",
      }),
    ).toMatchObject(GENERICO);
    const clave = nuevoId();
    const anulada = await anularLaMarca(d, m.e.gerente, { clave, marcaId, motivo: "Me equivoqué" });
    expect(anulada).toEqual({ ok: true, dato: { yaExistia: false } });
    expect(await anularLaMarca(d, m.e.gerente, { clave, marcaId, motivo: "Me equivoqué" })).toEqual(
      {
        ok: true,
        dato: { yaExistia: true },
      },
    );
    expect(
      await anularLaMarca(d, m.e.gerente, { clave: nuevoId(), marcaId, motivo: "Me equivoqué" }),
    ).toMatchObject(GENERICO);
    const vuelta = await salidasDeUnGasto(d, m.e.gerente, m.gasto);
    expect(vuelta.ok && vuelta.dato.candidatas.map((s) => s.salidaId)).toEqual([m.salida]);
    expect(vuelta.ok && vuelta.dato.marcadas).toEqual([]);
  });

  it("un gasto que no existe o es de otra empresa sale como el genérico de la ficha (no existe)", async () => {
    const m = await armar();
    const otra = await armar();
    const r = await salidasDeUnGasto(d, m.e.gerente, otra.gasto);
    expect(r.ok).toBe(false);
    const inexistente = await salidasDeUnGasto(d, m.e.gerente, randomUUID());
    expect(inexistente.ok).toBe(false);
    expect(await marcas(m.e.empresa)).toBe(0);
  });
});
