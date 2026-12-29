import { describe, expect, it } from "vitest";
import {
  loQueSePuedeConElPrecio,
  precioDe,
} from "../../apps/web/ui/plantillas/reservas/modelo-del-precio";

/**
 * «Poner precio» en la ficha: qué sale según lo que la persona puede y lo que hay. Previene: nombrar un permiso que no alcanza para cargar el precio, y ofrecer una
 * ventana sin nada para elegir.
 */
const RACK = { tarifaId: "t1", nombre: "Rack", noches: [], total: "1.00" };
type Falta = "estadias.pactar_precio" | "tarifas.ver" | null;

const poner = (falta: Falta, ajustar: boolean, hayConcepto: boolean, hayTarifas: boolean) =>
  precioDe(
    {
      noches: [{ noche: "2026-12-12", total: null, regalable: true, conceptos: [] }],
      total: null,
      // El servidor no manda tarifas a quien le falta un permiso.
      opciones: {
        faltaParaLasTarifas: falta,
        tarifas: falta === null && hayTarifas ? [RACK] : [],
        hayConcepto,
      },
    },
    { ajustar, copiar: falta !== "estadias.pactar_precio", cortesia: false, abierta: true },
    {},
  )?.poner;

describe("«Poner precio»: cada combinación de permisos y tarifas", () => {
  const casos = ([null, "estadias.pactar_precio", "tarifas.ver"] as const).flatMap((falta) =>
    [true, false].flatMap((ajustar) =>
      [true, false].flatMap((hayConcepto) =>
        [true, false].map((hayTarifas) => ({ falta, ajustar, hayConcepto, hayTarifas })),
      ),
    ),
  );

  it.each(casos)(
    "falta $falta, ajustar $ajustar, concepto $hayConcepto, tarifas $hayTarifas",
    ({ falta, ajustar, hayConcepto, hayTarifas }) => {
      const r = poner(falta, ajustar, hayConcepto, hayTarifas);
      const conTarifa = falta === null && hayTarifas;
      const aMano = ajustar && hayConcepto;
      if (conTarifa || aMano) {
        expect(r).toMatchObject({ tipo: "VENTANA", aMano });
        expect(r?.tipo === "VENTANA" ? r.tarifas.length : -1).toBe(conTarifa ? 1 : 0);
      } else {
        // El permiso que se nombra alcanza por sí solo; sin concepto, o viendo las tarifas, falta una tarifa.
        expect(r).toEqual({
          tipo: "AVISO",
          aviso:
            falta !== null && hayConcepto
              ? "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Ajustar el precio pactado»."
              : "No hay una tarifa que sirva para estas noches. Pedile a alguien con el permiso «Crear tarifas» que la cargue.",
        });
      }
    },
  );
});

describe("«Poner precio»: la nota de la ventana y el total en $ 0", () => {
  const nota = (r: ReturnType<typeof poner>) => (r?.tipo === "VENTANA" ? r.nota : undefined);

  it("sin tarifa que sirva y pudiendo escribirlo, lo dice y que se puede a mano", () => {
    expect(nota(poner(null, true, true, false))).toBe(
      "No hay una tarifa que sirva para estas noches. Pedile a alguien con el permiso «Crear tarifas» que la cargue. También podés escribir el precio a mano.",
    );
  });

  it("sin ver las tarifas y pudiendo escribirlo, no habla de tarifas", () => {
    expect(nota(poner("tarifas.ver", true, true, false))).toBeNull();
  });

  it("usando tarifas, pueda o no escribirlo, no se anota nada al lado de «Guardar»", () => {
    expect(nota(poner(null, false, true, true))).toBeNull();
    expect(nota(poner(null, true, true, true))).toBeNull();
  });

  it("el total en $ 0 manda a la cortesía; sin ese permiso, dice cuál hace falta", () => {
    const con = (cortesia: boolean) => {
      const r = precioDe(
        {
          noches: [{ noche: "2026-12-12", total: null, regalable: true, conceptos: [] }],
          total: null,
          opciones: { faltaParaLasTarifas: null, tarifas: [], hayConcepto: true },
        },
        { ajustar: true, copiar: true, cortesia, abierta: true },
        {},
      )?.poner;
      return r?.tipo === "VENTANA" ? r.cero : undefined;
    };
    expect(con(true)).toBe("Para dejarlo en $ 0 usá «Dar una noche de cortesía».");
    expect(con(false)).toBe(
      "No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Dar una noche de cortesía».",
    );
  });
});

describe("después de la salida (DEC-RES-123 y 124)", () => {
  const PRECIO = {
    noches: [
      {
        noche: "2026-12-12",
        total: "100.00",
        regalable: true,
        conceptos: [{ id: "c", producto: "Alojamiento", importe: "100.00" }],
      },
      { noche: "2026-12-13", total: null, regalable: true, conceptos: [] },
    ],
    total: "100.00",
    opciones: { faltaParaLasTarifas: null, tarifas: [], hayConcepto: true },
  };
  const ver = (ofertas: Parameters<typeof loQueSePuedeConElPrecio>[1]) =>
    precioDe(PRECIO, loQueSePuedeConElPrecio("FINALIZADA", ofertas), {});
  const TODO = { ajustarPrecio: true, copiarPrecio: true, darCortesia: true };

  it("ofrece editar y cortesía en la noche con precio y «Poner precio» con motivo; no quitar ni copiar", () => {
    const r = ver(TODO);
    expect(r?.noches.map((n) => [n.editar, n.quitar, n.copiar, n.cortesia])).toEqual([
      [true, false, false, true],
      [false, false, false, false],
    ]);
    expect(r?.poner).toMatchObject({ tipo: "VENTANA", pideMotivo: true });
  });

  it("si nunca tuvo precio no se ofrece cargarlo después de la salida (dueño, 29/12: A)", () => {
    const r = precioDe(
      { ...PRECIO, opciones: { ...PRECIO.opciones, hayConcepto: false, sinProductoPropio: true } },
      loQueSePuedeConElPrecio("FINALIZADA", TODO),
      {},
    );
    expect(r?.poner).toBeNull();
  });

  it("sin permiso de ajustar no hay editar ni «Poner precio» a mano", () => {
    const r = ver({ ajustarPrecio: false });
    expect(r?.noches.every((n) => !n.editar && !n.cortesia)).toBe(true);
    expect(r?.poner?.tipo).toBe("AVISO");
  });

  it("en una abierta no se pide motivo y una cancelada no ofrece nada", () => {
    const abierta = precioDe(PRECIO, loQueSePuedeConElPrecio("EN_CASA", TODO), {});
    expect(abierta?.poner).not.toHaveProperty("pideMotivo");
    const cancelada = precioDe(PRECIO, loQueSePuedeConElPrecio("CANCELADA", TODO), {});
    expect(cancelada?.poner).toBeNull();
    expect(cancelada?.noches.every((n) => !n.editar && !n.cortesia)).toBe(true);
  });
});
