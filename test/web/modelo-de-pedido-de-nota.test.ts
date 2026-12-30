import { describe, expect, it } from "vitest";
import {
  MOTIVO_VACIO,
  conElMotivoEscrito,
  conElMotivoPedido,
} from "../../apps/web/ui/plantillas/compras/modelo-del-motivo-de-la-diferencia";
import { ALICUOTAS_PARA_ELEGIR } from "../../apps/web/ui/plantillas/compras/nueva/modelo-de-factura";
import {
  ALICUOTAS_DE_LA_NOTA,
  discriminaIvaLaNota,
  huellaDeLaNota,
  notaVacia,
  armarElPedidoDeNota,
  type NotaEscrita,
} from "../../apps/web/ui/plantillas/compras/notas/modelo-de-pedido-de-nota";

const FACTURA = "0b0b0b0b-1111-4222-8333-444444444444";
const completa = (cambios: Partial<NotaEscrita> = {}): NotaEscrita => ({
  tipo: "NOTA_CREDITO_A",
  puntoDeVenta: "3",
  numero: "77",
  fecha: "2026-11-27",
  periodo: "",
  periodoTocado: false,
  importes: [{ id: 1, alicuota: "21", neto: "100000.00" }],
  totalSegunNota: "121000.00",
  motivo: MOTIVO_VACIO,
  ivaImpreso: { importes: {}, motivo: "" },
  ...cambios,
});

describe("el pedido de «Cargar una nota del proveedor»", () => {
  it("las devoluciones tildadas salen en el pedido; sin ninguna, no va la clave", () => {
    expect(armarElPedidoDeNota(FACTURA, completa(), ["d1", "d2"])?.devoluciones).toEqual([
      "d1",
      "d2",
    ]);
    expect(armarElPedidoDeNota(FACTURA, completa())).not.toHaveProperty("devoluciones");
  });

  it("propone la alícuota única de la factura; con varias o ninguna, sin elegir y no se puede enviar", () => {
    for (const alicuota of ["21", "10.5", "27", "0"]) {
      expect(notaVacia([alicuota]).importes).toEqual([{ id: 1, alicuota, neto: "" }]);
    }
    for (const alicuotas of [["10.5", "21"], []]) {
      const vacia = notaVacia(alicuotas);
      expect(vacia.importes).toEqual([{ id: 1, alicuota: "", neto: "" }]);
      const sinElegir = completa({ importes: [{ id: 1, alicuota: "", neto: "10.00" }] });
      expect(armarElPedidoDeNota(FACTURA, sinElegir)).toBeNull();
    }
  });

  it("la nota vacía arranca con un solo importe a la alícuota de la factura y no se puede enviar", () => {
    expect(notaVacia(["21"])).toEqual({
      tipo: "",
      puntoDeVenta: "",
      numero: "",
      fecha: "",
      periodo: "",
      periodoTocado: false,
      importes: [{ id: 1, alicuota: "21", neto: "" }],
      totalSegunNota: "",
      motivo: MOTIVO_VACIO,
      ivaImpreso: { importes: {}, motivo: "" },
    });
    expect(armarElPedidoDeNota(FACTURA, notaVacia(["21"]))).toBeNull();
  });

  it("la lista de alícuotas es la de la factura (una regla, un lugar)", () => {
    expect(ALICUOTAS_DE_LA_NOTA).toBe(ALICUOTAS_PARA_ELEGIR);
  });

  it("completo, sale la factura de la ruta y la nota tal cual se escribió, con los importes como texto y sin ninguna cuenta", () => {
    expect(armarElPedidoDeNota(FACTURA, completa())).toEqual({
      facturaId: FACTURA,
      nota: {
        tipo: "NOTA_CREDITO_A",
        puntoDeVenta: "3",
        numero: "77",
        fecha: "2026-11-27",
        periodo: null,
        importes: [{ alicuota: "21", neto: "100000.00" }],
        totalSegunNota: "121000.00",
      },
    });
  });

  it("el período sale como el mes (AAAA-MM) que eligió la persona o la pantalla precargó; vacío es null (el mes de la fecha); no es obligatorio", () => {
    expect(armarElPedidoDeNota(FACTURA, completa({ periodo: "2026-12-01" }))?.nota.periodo).toBe(
      "2026-12",
    );
    expect(armarElPedidoDeNota(FACTURA, completa({ periodo: "2026-09-17" }))?.nota.periodo).toBe(
      "2026-09",
    );
    expect(armarElPedidoDeNota(FACTURA, completa({ periodo: "" }))?.nota.periodo).toBeNull();
    expect(armarElPedidoDeNota(FACTURA, completa({ periodoTocado: true }))).not.toBeNull();
  });

  it("solo una nota A discrimina IVA: una B o C sale SIN alícuota (null) aunque la fila tenga una, y no la exige", () => {
    expect(discriminaIvaLaNota("NOTA_CREDITO_A")).toBe(true);
    expect(discriminaIvaLaNota("NOTA_DEBITO_A")).toBe(true);
    for (const tipo of ["NOTA_CREDITO_B", "NOTA_CREDITO_C", "NOTA_DEBITO_B", "NOTA_DEBITO_C", ""]) {
      expect(discriminaIvaLaNota(tipo)).toBe(false);
    }
    const sinAlicuota = armarElPedidoDeNota(
      FACTURA,
      completa({ tipo: "NOTA_CREDITO_C", importes: [{ id: 1, alicuota: "", neto: "50.00" }] }),
    );
    expect(sinAlicuota?.nota.importes).toEqual([{ alicuota: null, neto: "50.00" }]);
    const conAlicuotaDeSobra = armarElPedidoDeNota(
      FACTURA,
      completa({ tipo: "NOTA_DEBITO_B", importes: [{ id: 1, alicuota: "21", neto: "50.00" }] }),
    );
    expect(conAlicuotaDeSobra?.nota.importes).toEqual([{ alicuota: null, neto: "50.00" }]);
    // En una A la alícuota sí se exige.
    expect(
      armarElPedidoDeNota(
        FACTURA,
        completa({ tipo: "NOTA_CREDITO_A", importes: [{ id: 1, alicuota: "", neto: "50.00" }] }),
      ),
    ).toBeNull();
  });

  it("el id interno de la fila del importe no sale", () => {
    const p = armarElPedidoDeNota(FACTURA, completa());
    expect(Object.keys(p?.nota.importes[0] ?? {}).sort()).toEqual(["alicuota", "neto"]);
  });

  it("falta cualquiera de los campos y el botón queda apagado (null), uno por uno", () => {
    for (const campo of ["tipo", "puntoDeVenta", "numero", "fecha", "totalSegunNota"] as const) {
      expect(armarElPedidoDeNota(FACTURA, completa({ [campo]: "" }))).toBeNull();
    }
    expect(armarElPedidoDeNota(FACTURA, completa({ importes: [] }))).toBeNull();
    expect(
      armarElPedidoDeNota(FACTURA, completa({ importes: [{ id: 1, alicuota: "21", neto: "" }] })),
    ).toBeNull();
    expect(
      armarElPedidoDeNota(FACTURA, completa({ importes: [{ id: 1, alicuota: "", neto: "5" }] })),
    ).toBeNull();
  });

  it("con varios importes sale cada uno, en su orden; basta que uno esté incompleto para no enviar", () => {
    const dos = completa({
      importes: [
        { id: 1, alicuota: "21", neto: "100.00" },
        { id: 2, alicuota: "10.5", neto: "50.00" },
      ],
    });
    expect(armarElPedidoDeNota(FACTURA, dos)?.nota.importes).toEqual([
      { alicuota: "21", neto: "100.00" },
      { alicuota: "10.5", neto: "50.00" },
    ]);
    expect(
      armarElPedidoDeNota(
        FACTURA,
        completa({
          importes: [
            { id: 1, alicuota: "21", neto: "100.00" },
            { id: 2, alicuota: "10.5", neto: "" },
          ],
        }),
      ),
    ).toBeNull();
  });

  it("no valida ni calcula nada: lo escrito sale como se escribió (lo valida el servidor)", () => {
    const raro = armarElPedidoDeNota(
      FACTURA,
      completa({ totalSegunNota: "abc", importes: [{ id: 1, alicuota: "21", neto: "-5" }] }),
    );
    expect(raro?.nota.totalSegunNota).toBe("abc");
    expect(raro?.nota.importes).toEqual([{ alicuota: "21", neto: "-5" }]);
  });
});

describe("la huella de la nota y el motivo de la diferencia (COM-02b)", () => {
  it("la huella es exactamente lo que entra en la cuenta: tipo, importes (alícuota y neto, sin el id) y total", () => {
    expect(huellaDeLaNota(completa())).toBe(
      JSON.stringify({
        tipo: "NOTA_CREDITO_A",
        importes: [{ alicuota: "21", neto: "100000.00" }],
        totalSegunNota: "121000.00",
      }),
    );
  });

  it("cambia si cambia la alícuota, el neto, el tipo o el total, y no si cambia lo que no entra en la cuenta", () => {
    const base = huellaDeLaNota(completa());
    expect(
      huellaDeLaNota(completa({ importes: [{ id: 1, alicuota: "10.5", neto: "100000.00" }] })),
    ).not.toBe(base);
    expect(
      huellaDeLaNota(completa({ importes: [{ id: 1, alicuota: "21", neto: "100001.00" }] })),
    ).not.toBe(base);
    expect(huellaDeLaNota(completa({ tipo: "NOTA_DEBITO_A" }))).not.toBe(base);
    expect(huellaDeLaNota(completa({ totalSegunNota: "121001.00" }))).not.toBe(base);
    expect(
      huellaDeLaNota(completa({ importes: [{ id: 9, alicuota: "21", neto: "100000.00" }] })),
    ).toBe(base);
    expect(huellaDeLaNota(completa({ numero: "78", fecha: "2026-11-28" }))).toBe(base);
  });

  it("el motivo sale en el pedido solo si el servidor lo pidió para este contenido y se escribió; sin motivo el pedido no lleva ni la clave", () => {
    const huella = huellaDeLaNota(completa());
    const pedida = conElMotivoEscrito(
      conElMotivoPedido(MOTIVO_VACIO, huella),
      huella,
      "  El papel está mal sumado  ",
    );
    const con = armarElPedidoDeNota(FACTURA, completa({ motivo: pedida }));
    expect(con?.nota.motivoDeLaDiferencia).toBe("El papel está mal sumado");
    expect(Object.keys(con?.nota ?? {})).toContain("motivoDeLaDiferencia");
    const sin = armarElPedidoDeNota(FACTURA, completa());
    expect(Object.keys(sin?.nota ?? {})).not.toContain("motivoDeLaDiferencia");
    // Pedido pero en blanco, o escrito sin que el servidor lo pidiera: tampoco sale.
    const enBlanco = conElMotivoEscrito(conElMotivoPedido(MOTIVO_VACIO, huella), huella, "   ");
    expect(
      Object.keys(armarElPedidoDeNota(FACTURA, completa({ motivo: enBlanco }))?.nota ?? {}),
    ).not.toContain("motivoDeLaDiferencia");
    const sinPedir = conElMotivoEscrito(MOTIVO_VACIO, huella, "No lo pidió el servidor");
    expect(
      Object.keys(armarElPedidoDeNota(FACTURA, completa({ motivo: sinPedir }))?.nota ?? {}),
    ).not.toContain("motivoDeLaDiferencia");
  });
});
