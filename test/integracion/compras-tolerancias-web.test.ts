import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cargarLasTolerancias,
  guardarLasTolerancias,
} from "../../src/composicion/tolerancias-de-compras-web";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armar, conDiferencias } from "./compras-diferencias-apoyo";

/**
 * Las tolerancias por la composición web y con base real: el importe se guarda en pesos exactos, guardar dos veces es una sola escritura, de dos cambios a la vez entra uno, lo que entra en el margen queda resuelto al conciliar, y ni quien no
 * tiene permiso ni otra empresa cambian nada.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("tolerancias de compras: composición web", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const dependencias = () => ({
    casosDeUso: () => c.casos,
    consultas: () => c.consultas,
    respuesta: { registrar: () => undefined },
  });
  const pedido = (extra: Record<string, string> = {}) => ({
    version: "0",
    cantidad: "",
    precio: "",
    importe: "",
    recepcion: "",
    ...extra,
  });
  const cambios = (empresa: string) =>
    c.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'TOLERANCIAS_DE_COMPRAS_CAMBIADAS'",
      [empresa],
    );

  it("sin nada guardado todo viene vacío; el importe va y vuelve en pesos exactos; repetir no escribe", async () => {
    const { e } = await armar(c);
    expect(await cargarLasTolerancias(dependencias(), e.gerente)).toMatchObject({
      ok: true,
      dato: { version: 0, cantidad: "", precio: "", importe: "", recepcion: "" },
    });
    const guardar = pedido({ precio: "2.5", importe: "1234.05" });
    const dos = await Promise.all([
      guardarLasTolerancias(dependencias(), e.gerente, guardar),
      guardarLasTolerancias(dependencias(), e.gerente, guardar),
    ]);
    expect(dos.every((r) => r.ok)).toBe(true);
    expect(await guardarLasTolerancias(dependencias(), e.gerente, guardar)).toEqual({
      ok: true,
      dato: { sinCambios: true },
    });
    expect(await cambios(e.empresa)).toBe(1);
    const leidas = await cargarLasTolerancias(dependencias(), e.administrador);
    expect(leidas).toMatchObject({ ok: true, dato: { version: 1, importe: "1234.05" } });
  });

  it("dos personas guardan valores distintos a la vez sobre la misma versión: entra uno", async () => {
    const { e } = await armar(c);
    const dos = await Promise.all([
      guardarLasTolerancias(dependencias(), e.gerente, pedido({ precio: "1" })),
      guardarLasTolerancias(dependencias(), e.administrador, pedido({ precio: "2" })),
    ]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect(await cambios(e.empresa)).toBe(1);
  });

  it("lo que entra en el margen queda resuelto al conciliar y lo que no, abierto", async () => {
    const x = await armar(c);
    // Las dos diferencias del apoyo son de $ 500,00 (cantidad) y $ 480,00 (precio).
    expect(
      (await guardarLasTolerancias(dependencias(), x.e.gerente, pedido({ importe: "480.00" }))).ok,
    ).toBe(true);
    const d = await conDiferencias(x);
    const estado = async (id: string) =>
      (
        await c.filas<{ estado: string }>("select estado from diferencia_de_compra where id = $1", [
          id,
        ])
      )[0]?.estado;
    expect(await estado(d.precio)).toBe("RESUELTA");
    expect(await estado(d.cantidad)).toBe("ABIERTA");
  });

  it("el empleado, otra empresa, un valor fuera de rango o un campo de más no cambian nada", async () => {
    const { e } = await armar(c);
    const otra = await armar(c);
    expect(await cargarLasTolerancias(dependencias(), e.operador)).toMatchObject({
      ok: false,
      error: { codigo: "SIN_PERMISO" },
    });
    for (const [quien, crudo] of [
      [e.operador, pedido({ precio: "1" })],
      [e.gerente, pedido({ precio: "100.0001" })],
      [e.gerente, pedido({ precio: "-1" })],
      [e.gerente, pedido({ importe: "-1.00" })],
      [e.gerente, pedido({ importe: "1,5" })],
      [e.gerente, pedido({ version: "-1" })],
      [e.gerente, { ...pedido(), empresaId: otra.e.empresa }],
    ] as const) {
      expect((await guardarLasTolerancias(dependencias(), quien, crudo)).ok).toBe(false);
    }
    expect(await cambios(e.empresa)).toBe(0);
    expect(await cambios(otra.e.empresa)).toBe(0);
  });
});
