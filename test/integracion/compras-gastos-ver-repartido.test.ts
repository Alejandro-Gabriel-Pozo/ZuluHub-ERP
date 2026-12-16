import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { sucursalId, type SucursalId } from "../../src/primitivas/identificadores/marca";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Quién VE una factura de gasto repartida entre varias sucursales (DEC-COM-177, dueño 14/12/2026: «Quien la cargo y los administradores. En la practica no deberia de un recepcionista andar cargando esas
 * cosas y si pasa, no la va a ver pero si el administrador/encargado...»), con la base real y los casos de uso reales: la ve quien alcanza TODAS (la administración) y el encargado de cada sucursal incluida en
 * el reparto aunque no alcance a todas; no la ve el encargado de una sucursal NO incluida ni el operador (recepcionista: sin `gastos.ver`); otra empresa nunca. Verla no habilita operarla: el encargado
 * incluido no la ajusta ni la anula (siguen exigiendo todas las sucursales del reparto).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: quién ve un gasto repartido", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa con un gasto de 12.100 repartido 60 % Casa central y 40 % Norte. Las sucursales de la empresa: Casa central, Norte y, para el encargado de una NO incluida, una tercera. */
  const armar = async (): Promise<
    Readonly<{
      e: EscenarioDeCompras;
      gasto: string;
      tercera: SucursalId;
      proveedor: string;
      cuerpo: Record<string, unknown>;
    }>
  > => {
    const e = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Lavandería" }),
    ).rubro.id;
    const cuerpo = {
      tipo: "FACTURA_A",
      puntoDeVenta: 5,
      numero: numeroUnico(),
      fecha: "2026-10-15",
      vencimientoDePago: "2026-11-15",
      renglones: [{ rubroId: rubro, neto: "10000", alicuota: "21" }],
      percepciones: null,
      totalSegunFactura: "12100.00",
      cuitDelProveedor: cuitUnico(),
      imputaciones: [
        { sucursalId: e.sucursal, porcentaje: "60" },
        { sucursalId: e.otraSucursal, porcentaje: "40" },
      ],
    };
    const gasto = valorDe(
      await c.casos.registrarGasto(e.gerente, {
        clave: nuevoId(),
        proveedorId: proveedor,
        gasto: cuerpo,
      }),
    ).comprobanteId;
    // Una sucursal que no está en el reparto: alcanza con un id que la persona tenga en su lista (el alcance se simula; ninguna fila del reparto la nombra).
    return { e, gasto, tercera: sucursalId(randomUUID()), proveedor, cuerpo };
  };

  const listados = async (quien: ContextoOperativo) =>
    valorDe(await c.consultas.listarGastos(quien, {})).filas.map((f) => f.comprobanteId);
  const ficha = (quien: ContextoOperativo, comprobanteId: string) =>
    c.consultas.fichaDeGasto(quien, { comprobanteId });
  /** Corre `prueba` con el alcance de la persona de `quien` limitado a `sucursales`. */
  const conAlcance = async (
    quien: ContextoOperativo,
    sucursales: readonly SucursalId[],
    prueba: () => Promise<void>,
  ) => {
    const persona = quien.personaId as string;
    c.alcances.set(persona, [...sucursales]);
    try {
      await prueba();
    } finally {
      c.alcances.delete(persona);
    }
  };

  it("el encargado de CADA sucursal incluida en el reparto lo ve en la lista y en la ficha, aunque no alcance a todas", async () => {
    const m = await armar();
    for (const sucursal of [m.e.sucursal, m.e.otraSucursal]) {
      await conAlcance(m.e.gerente, [sucursal], async () => {
        expect(await listados(m.e.gerente)).toEqual([m.gasto]);
        const f = valorDe(await ficha(m.e.gerente, m.gasto));
        expect(f?.comprobanteId).toBe(m.gasto);
        // Ve el reparto entero, también la parte de la sucursal que no alcanza.
        expect(f?.imputaciones.map((i) => i.sucursalId).sort()).toEqual(
          [m.e.sucursal, m.e.otraSucursal].sort(),
        );
      });
    }
  });

  it("verlo no habilita operarlo: el encargado incluido no lo ajusta ni lo anula", async () => {
    const m = await armar();
    await conAlcance(m.e.gerente, [m.e.sucursal], async () => {
      expect(
        codigoDe(
          await c.casos.ajustarImputacionDeGasto(m.e.gerente, {
            clave: nuevoId(),
            comprobanteId: m.gasto,
            ajuste: {
              imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
              motivo: "Corresponde todo a Casa central",
              sobreAjuste: 0,
            },
          }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(
        codigoDe(
          await c.casos.anularGasto(m.e.gerente, {
            comprobanteId: m.gasto,
            motivo: "Se cargó dos veces",
          }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    });
  });

  it("el encargado de una sucursal NO incluida no lo ve (ni en la lista ni en la ficha)", async () => {
    const m = await armar();
    await conAlcance(m.e.gerente, [m.tercera], async () => {
      expect(await listados(m.e.gerente)).toEqual([]);
      expect(await ficha(m.e.gerente, m.gasto)).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
    });
  });

  it("el operador (recepcionista) no lo ve: no tiene `gastos.ver`, ni siquiera de su propia sucursal; tampoco puede cargar un gasto", async () => {
    const m = await armar();
    expect(codigoDe(await c.consultas.listarGastos(m.e.operador, {}))).toBe("SIN_PERMISO");
    expect(codigoDe(await ficha(m.e.operador, m.gasto))).toBe("SIN_PERMISO");
    expect(
      codigoDe(
        await c.casos.registrarGasto(m.e.operador, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          // Entrada VÁLIDA y con otro número: lo único que puede rechazarla es el permiso (leer la entrada corre antes que el guard, como en el resto de Compras).
          gasto: { ...m.cuerpo, numero: numeroUnico() },
        }),
      ),
    ).toBe("SIN_PERMISO");
  });

  it("la administración (alcance sobre TODAS) lo ve", async () => {
    const m = await armar();
    expect(await listados(m.e.administrador)).toEqual([m.gasto]);
    expect(valorDe(await ficha(m.e.administrador, m.gasto))?.comprobanteId).toBe(m.gasto);
  });

  it("AISLAMIENTO: otra empresa nunca lo ve, ni con alcance sobre TODAS", async () => {
    const m = await armar();
    const otra = await c.escenario();
    expect(await listados(otra.gerente)).toEqual([]);
    expect(await ficha(otra.gerente, m.gasto)).toEqual({ ok: true, valor: null });
  });
});
