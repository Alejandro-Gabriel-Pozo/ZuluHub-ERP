import { describe, expect, it } from "vitest";
import {
  armarLaListaDeNotas,
  type ListaDeNotasParaLaLista,
} from "../../apps/web/ui/plantillas/compras/notas/modelo-de-lista-de-notas";
import { textosDeNotas } from "../../apps/web/ui/plantillas/compras/notas/textos-de-notas";

/**
 * El modelo de «Notas de crédito» (lista de la empresa, COM-4): cada fila con proveedor, número de la nota, fecha, factura que corrige e importe; «Anulada» con su motivo; sin dato dice «—», nunca cero; el enlace
 * lleva a «Notas de la factura» de la factura que corrige y la página siguiente conserva el cursor. Previene: una fila que inventa un dato ausente o un cursor que se pierde.
 */
const textos = textosDeNotas();
const FACTURA = "0b0b0b0b-1111-4222-8333-444444444444";
const nota = (cambios: Partial<ListaDeNotasParaLaLista["notas"][number]> = {}) => ({
  comprobanteId: "6e6e6e6e-1111-4222-8333-444444444444",
  proveedor: "Distribuidora Central",
  tipo: "NOTA_CREDITO_A",
  puntoDeVenta: 3,
  numero: 77,
  fechaNegocio: "2026-11-27",
  facturaId: FACTURA,
  facturaTipo: "FACTURA_A",
  facturaPuntoDeVenta: 1,
  facturaNumero: 10,
  total: "100.00",
  estado: "REGISTRADO",
  motivoDeAnulacion: null,
  ...cambios,
});

describe("armarLaListaDeNotas", () => {
  it("una nota vigente: proveedor y número, fecha, factura que corrige e importe, con enlace a las notas de su factura", () => {
    const { filas, vacio } = armarLaListaDeNotas({ notas: [nota()], siguiente: null }, textos);
    expect(vacio).toBeNull();
    expect(filas).toEqual([
      {
        id: "6e6e6e6e-1111-4222-8333-444444444444",
        titulo: "Distribuidora Central · A 0003-00000077",
        segunda: "27/11/2026 · Factura que corrige A 0001-00000010 · $ 100,00",
        anulada: false,
        anulacion: null,
        href: `/compras/facturas/${FACTURA}/notas`,
        nombreAccesible:
          "Distribuidora Central · A 0003-00000077, 27/11/2026 · Factura que corrige A 0001-00000010 · $ 100,00",
      },
    ]);
  });

  it("una nota anulada dice «Anulada» con su motivo; sin motivo, «—» en el nombre accesible", () => {
    const { filas } = armarLaListaDeNotas(
      {
        notas: [
          nota({ estado: "ANULADO", motivoDeAnulacion: "Se cargó mal" }),
          nota({ estado: "ANULADO", motivoDeAnulacion: null }),
        ],
        siguiente: null,
      },
      textos,
    );
    expect(filas[0]?.anulacion).toEqual({ texto: "Anulada", motivo: "Se cargó mal" });
    expect(filas[0]?.nombreAccesible.endsWith(", Anulada, Se cargó mal")).toBe(true);
    expect(filas[1]?.nombreAccesible.endsWith(", Anulada, —")).toBe(true);
  });

  it("lo que falta es «—», nunca cero ni un enlace inventado", () => {
    const { filas } = armarLaListaDeNotas(
      {
        notas: [
          nota({
            proveedor: null,
            facturaId: null,
            facturaTipo: null,
            facturaPuntoDeVenta: null,
            facturaNumero: null,
          }),
        ],
        siguiente: null,
      },
      textos,
    );
    expect(filas[0]?.titulo).toBe("— · A 0003-00000077");
    expect(filas[0]?.segunda).toBe("27/11/2026 · Factura que corrige — · $ 100,00");
    expect(filas[0]?.href).toBeNull();
  });

  it("sin filas dice «Sin notas»; con cursor ofrece la página siguiente con ese cursor y sin él no", () => {
    expect(armarLaListaDeNotas({ notas: [], siguiente: null }, textos)).toEqual({
      filas: [],
      vacio: "Sin notas",
      paginaSiguiente: null,
    });
    const con = armarLaListaDeNotas(
      { notas: [nota()], siguiente: "2026-11-27|6e6e6e6e-1111-4222-8333-444444444444" },
      textos,
    );
    expect(con.paginaSiguiente).toEqual({
      texto: "Página siguiente",
      href: "/compras/notas?despues=2026-11-27%7C6e6e6e6e-1111-4222-8333-444444444444",
    });
  });
});
