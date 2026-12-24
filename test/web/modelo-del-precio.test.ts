import { describe, expect, it } from "vitest";
import { precioDe } from "../../apps/web/ui/plantillas/reservas/modelo-del-precio";

/**
 * «Poner precio» en la ficha: qué sale según lo que la persona puede y lo que hay. Previene: decirle «No hay una tarifa que sirva» a quien en realidad no puede ver las tarifas, y ofrecer una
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
  const PERMISO: Readonly<Record<string, string>> = {
    "estadias.pactar_precio": "«Pactar el precio con la tarifa»",
    "tarifas.ver": "«Ver las tarifas»",
  };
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
        expect(r).toEqual({
          tipo: "AVISO",
          aviso:
            falta === null
              ? "No hay una tarifa que sirva. La puede cargar alguien con el permiso «Crear tarifas»."
              : `Sin precio. Lo puede cargar alguien con el permiso ${PERMISO[falta] ?? ""}.`,
        });
      }
    },
  );
});
