import { describe, expect, it } from "vitest";
import { huellaDelPedido } from "./huella";

describe("huella del pedido", () => {
  it("es sha256 en hexadecimal y es función pura del contenido", () => {
    const h = huellaDelPedido(["a", 1, null, true, [["x", "1.00"]]]);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDelPedido(["a", 1, null, true, [["x", "1.00"]]])).toBe(h);
  });

  it("cualquier dato distinto, o el mismo en otra posición, da otra huella", () => {
    const base = huellaDelPedido(["a", "b"]);
    expect(huellaDelPedido(["a", "c"])).not.toBe(base);
    expect(huellaDelPedido(["b", "a"])).not.toBe(base);
    expect(huellaDelPedido(["a", null])).not.toBe(huellaDelPedido(["a", "null"]));
    expect(huellaDelPedido(["1"])).not.toBe(huellaDelPedido([1]));
  });
});
