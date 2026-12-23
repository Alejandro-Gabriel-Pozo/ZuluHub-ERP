import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { huellaDeAnulacion } from "./huella-de-anulacion";

const base = {
  ticketId: "t",
  ejemplarBaseId: "b",
  ejemplarNuevoId: "n",
  motivo: "Error del cajero",
};

describe("huella de una anulación", () => {
  it("es un sha256 en hexadecimal y es estable", () => {
    expect(huellaDeAnulacion(base)).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDeAnulacion({ ...base })).toBe(huellaDeAnulacion(base));
  });
  it("cualquier cambio del pedido cambia la huella", () => {
    const h = huellaDeAnulacion(base);
    expect(huellaDeAnulacion({ ...base, ticketId: "x" })).not.toBe(h);
    expect(huellaDeAnulacion({ ...base, ejemplarBaseId: "x" })).not.toBe(h);
    expect(huellaDeAnulacion({ ...base, ejemplarNuevoId: "x" })).not.toBe(h);
    expect(huellaDeAnulacion({ ...base, motivo: "x" })).not.toBe(h);
  });
  it("la caja (VFCP-9) cambia la huella, y sin caja es la de siempre: una clave usada antes de este cambio sigue dando la misma", () => {
    const h = huellaDeAnulacion(base);
    expect(huellaDeAnulacion({ ...base, cajaId: undefined })).toBe(h);
    expect(huellaDeAnulacion({ ...base, cajaId: "caja-1" })).not.toBe(h);
    expect(huellaDeAnulacion({ ...base, cajaId: "caja-1" })).not.toBe(
      huellaDeAnulacion({ ...base, cajaId: "caja-2" }),
    );
    // La huella de antes de VFCP-9, calculada a mano: sha256 de los cuatro campos y nada más.
    expect(h).toBe(
      createHash("sha256")
        .update(JSON.stringify(["t", "b", "n", "Error del cajero"]))
        .digest("hex"),
    );
  });
  it("no confunde campos contiguos (cada uno es un elemento aparte)", () => {
    expect(
      huellaDeAnulacion({ ticketId: "ab", ejemplarBaseId: "c", ejemplarNuevoId: "n", motivo: "m" }),
    ).not.toBe(
      huellaDeAnulacion({ ticketId: "a", ejemplarBaseId: "bc", ejemplarNuevoId: "n", motivo: "m" }),
    );
  });
});

describe("huella con cambio de medio (DEC-VEN-120)", () => {
  const conCaja = { ...base, cajaId: "caja-1" };
  const efectivo = { medioDePagoId: "ef", cuentaDeCobroId: null };
  const tarjeta = { medioDePagoId: "tj", cuentaDeCobroId: "posnet-1" };
  const transferencia = { medioDePagoId: "tr", cuentaDeCobroId: null };
  const h = (cambiosDeMedio: Parameters<typeof huellaDeAnulacion>[0]["cambiosDeMedio"]) =>
    huellaDeAnulacion({ ...conCaja, cambiosDeMedio });

  it("sin cambios, o con un cambio que no cambia nada, es la de siempre", () => {
    const siempre = huellaDeAnulacion(conCaja);
    expect(h(undefined)).toBe(siempre);
    expect(h([])).toBe(siempre);
    expect(h([{ de: tarjeta, a: { ...tarjeta } }])).toBe(siempre);
  });
  it("cambia con el origen, el destino o la cuenta, y no con el orden", () => {
    const uno = h([{ de: tarjeta, a: efectivo }]);
    expect(uno).not.toBe(huellaDeAnulacion(conCaja));
    expect(h([{ de: tarjeta, a: transferencia }])).not.toBe(uno);
    expect(h([{ de: efectivo, a: tarjeta }])).not.toBe(uno);
    expect(h([{ de: tarjeta, a: { ...tarjeta, cuentaDeCobroId: "posnet-2" } }])).not.toBe(
      huellaDeAnulacion(conCaja),
    );
    const dos = [
      { de: tarjeta, a: efectivo },
      { de: efectivo, a: transferencia },
    ];
    expect(h(dos)).toBe(h([...dos].reverse()));
  });
});
