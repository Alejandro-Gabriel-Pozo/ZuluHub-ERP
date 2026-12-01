import { describe, expect, it } from "vitest";
import {
  TOPE_DE_ELEMENTOS_DEL_PORTAL_POR_PEDIDO,
  leerElPedidoDeGuardarElPortal,
} from "./entradas-de-portal";

const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const SUC = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const base = { portalId: ID, versionEsperada: null, variante: "A", logoVisible: true };
const invalido = { ok: false, error: "PEDIDO_INVALIDO" };

describe("leerElPedidoDeGuardarElPortal (lista de permitidos)", () => {
  it("lee solo lo declarado: la empresa, la persona, el código y la versión de una tarjeta se descartan", () => {
    const r = leerElPedidoDeGuardarElPortal({
      ...base,
      empresaId: "otra",
      personaId: "otra",
      codigo: "robado",
      version: 99,
      tarjetas: [{ sucursalId: SUC, orden: 0, visible: true, version: 7, empresaId: "otra" }],
    });
    expect(r).toEqual({
      ok: true,
      valor: {
        portalId: ID,
        versionEsperada: null,
        portal: {
          variante: "A",
          logoVisible: true,
          tarjetas: [{ sucursalId: SUC, orden: 0, visible: true }],
        },
      },
    });
  });

  it("lo ausente no viaja (se conserva) y lo vacío o null sí viaja (lo quita)", () => {
    const sin = leerElPedidoDeGuardarElPortal(base);
    expect(sin.ok && Object.keys(sin.valor.portal).sort()).toEqual(["logoVisible", "variante"]);
    const con = leerElPedidoDeGuardarElPortal({ ...base, imagen: null, titulo: "" });
    expect(con.ok && con.valor.portal).toEqual({
      variante: "A",
      logoVisible: true,
      imagen: null,
      titulo: "",
    });
  });

  it("variante fuera de la lista cerrada, identificador que no es UUID, versión negativa, booleano que no lo es: PEDIDO_INVALIDO", () => {
    for (const mal of [
      { ...base, variante: "C" },
      { ...base, portalId: "no-es-uuid" },
      { ...base, versionEsperada: -1 },
      { ...base, versionEsperada: "1.5" },
      { ...base, logoVisible: "true" },
      { ...base, titulo: 5 },
      { ...base, titulo: "x".repeat(1001) },
      { ...base, zonas: [{ id: ID, sucursalId: SUC, x: "1", y: "1", ancho: "1", alto: "1" }] },
      null,
      "texto",
      [],
    ])
      expect(leerElPedidoDeGuardarElPortal(mal)).toEqual(invalido);
  });

  it("la cantidad de tarjetas y de zonas está acotada", () => {
    const tarjeta = { sucursalId: SUC, orden: 0, visible: true };
    const zona = {
      id: ID,
      sucursalId: SUC,
      x: "0",
      y: "0",
      ancho: "10",
      alto: "10",
      visible: true,
    };
    const justo = TOPE_DE_ELEMENTOS_DEL_PORTAL_POR_PEDIDO;
    expect(
      leerElPedidoDeGuardarElPortal({ ...base, tarjetas: Array(justo).fill(tarjeta) }).ok,
    ).toBe(true);
    expect(
      leerElPedidoDeGuardarElPortal({ ...base, tarjetas: Array(justo + 1).fill(tarjeta) }),
    ).toEqual(invalido);
    expect(leerElPedidoDeGuardarElPortal({ ...base, zonas: Array(justo).fill(zona) }).ok).toBe(
      true,
    );
    expect(leerElPedidoDeGuardarElPortal({ ...base, zonas: Array(justo + 1).fill(zona) })).toEqual(
      invalido,
    );
  });
});
