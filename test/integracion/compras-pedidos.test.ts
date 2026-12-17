import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo } from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Compras, el pedido de pago a Administración por correo (0196, DEC-COM-196): el destinatario, el pedido, su anulación y su envío, por los casos de uso reales sobre la base real. Las acciones `pedidos_de_pago.*`
 * nacen CERRADAS en la matriz real (nadie las trae por defecto); esta prueba inyecta reglas que se las dan al gerente y al administrador para ejercitar los casos de uso. Cubre: I1 (configurar dos veces, también a la vez),
 * la dirección con acento como error controlado (nunca un 23514), el permiso, el alcance y el aislamiento entre empresas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    catalogo: { ...CATALOGO_DE_MODULOS.catalogo, estado: "disponible" },
    stock: { ...CATALOGO_DE_MODULOS.stock, estado: "disponible" },
    compras: { ...CATALOGO_DE_MODULOS.compras, estado: "disponible" },
    caja: { ...CATALOGO_DE_MODULOS.caja, estado: "disponible" },
  },
  permisos: {
    ...PERMISOS_DE_EMPRESA,
    "pedidos_de_pago.enviar": ["GERENTE", "ADMINISTRADOR"],
    "pedidos_de_pago.ver": ["GERENTE", "ADMINISTRADOR"],
    "pedidos_de_pago.anular": ["GERENTE", "ADMINISTRADOR"],
    "pedidos_de_pago.configurar": ["GERENTE", "ADMINISTRADOR"],
  },
};

describe.skipIf(base === null)("compras: pedido de pago a Administración", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base, { reglas: REGLAS });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const versiones = (empresa: string) =>
    c.contar("select count(*) as n from destinatario_de_pedidos where empresa_id = $1", [empresa]);

  it("I1: configurar dos veces la misma dirección (también a la vez) deja una sola versión y devuelve yaExistia; con otra dirección agrega la versión siguiente", async () => {
    const m = await armarMundo(c);
    const primera = valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "  Administracion@Hotel.COM ",
      }),
    );
    expect(primera).toEqual({
      version: 1,
      direccion: "administracion@hotel.com",
      yaExistia: false,
    });
    const repetida = valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.com",
      }),
    );
    expect(repetida).toEqual({
      version: 1,
      direccion: "administracion@hotel.com",
      yaExistia: true,
    });
    expect(await versiones(m.e.empresa)).toBe(1);
    expect(await c.auditoria(m.e.empresa, "DESTINATARIO_DE_PEDIDOS_CONFIGURADO")).toHaveLength(1);

    // A la vez, la misma dirección nueva: una sola versión.
    const dos = await Promise.all([
      c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "pagos@hotel.com" }),
      c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "pagos@hotel.com" }),
    ]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(dos.map((r) => valorDe(r).version)).toEqual([2, 2]);
    expect(dos.filter((r) => valorDe(r).yaExistia)).toHaveLength(1);
    expect(await versiones(m.e.empresa)).toBe(2);

    // A la vez, dos distintas: dos versiones, sin chocar por el número.
    const distintas = await Promise.all([
      c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "uno@hotel.com" }),
      c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "dos@hotel.com" }),
    ]);
    expect(distintas.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(distintas.map((r) => valorDe(r).version).sort()).toEqual([3, 4]);
    expect(await versiones(m.e.empresa)).toBe(4);
  });

  it("una dirección con acento o inválida es un error controlado (DESTINATARIO_INVALIDO) y no escribe nada", async () => {
    const m = await armarMundo(c);
    for (const direccion of [
      "ñandú@hotel.com",
      "administración@hotel.com",
      "sin-arroba",
      "",
      "a@b c",
    ]) {
      const r = await c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion });
      expect(codigoDe(r), direccion).toBe("DESTINATARIO_INVALIDO");
    }
    expect(await versiones(m.e.empresa)).toBe(0);
  });

  it("sin permiso (operador) no configura, y la otra empresa no ve ni mezcla el destinatario", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    expect(
      codigoDe(
        await c.casos.configurarDestinatarioDePedidos(m.e.operador, { direccion: "a@hotel.com" }),
      ),
    ).toBe("SIN_PERMISO");
    expect(await versiones(m.e.empresa)).toBe(0);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "a@hotel.com" }),
    );
    expect(await versiones(otra.e.empresa)).toBe(0);
    const propia = valorDe(
      await c.casos.configurarDestinatarioDePedidos(otra.e.gerente, { direccion: "a@hotel.com" }),
    );
    expect(propia.version).toBe(1);
    expect(await versiones(m.e.empresa)).toBe(1);
  });
});
