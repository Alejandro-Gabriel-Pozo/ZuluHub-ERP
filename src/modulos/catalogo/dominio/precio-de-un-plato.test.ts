import { describe, expect, it } from "vitest";
import type { GrupoLeido, PrecioLeido, ProductoLeido } from "./carta-publicada";
import { listaDePreciosParaLaCarta } from "./precio-de-un-plato";

/** El precio de un plato en la lista de «Carta en línea» (DEC-CAT-048): el MISMO que la carta pública (DEC-CAT-036), también sin precio. Pura: sin base. */
const empresa = (precio: string | null): PrecioLeido => ({ precio, sucursalId: null });
const producto = (extra: Partial<ProductoLeido> = {}): Omit<ProductoLeido, "seccionId"> => ({
  id: "p",
  nombre: "Plato",
  descripcion: null,
  activo: true,
  precioBase: empresa("1000"),
  grupos: [],
  foto: null,
  fotoVisible: true,
  ...extra,
});
const TAMANO: GrupoLeido = {
  titulo: "Tamaño",
  clase: "VARIANTE",
  esObligatorio: true,
  opciones: [
    { nombre: "Chico", recargoDeLaVersion: "0", precio: empresa("2000") },
    { nombre: "Grande", recargoDeLaVersion: "0", precio: empresa("3000") },
  ],
};
const GUARNICION: GrupoLeido = {
  titulo: "Guarnición",
  clase: "INCLUIDA",
  esObligatorio: true,
  opciones: [{ nombre: "Puré", recargoDeLaVersion: "0", precio: null }],
};

describe("listaDePreciosParaLaCarta", () => {
  it("sin medidas, el precio base; con medidas, el menor y «desde»; una guarnición incluida no agrega «desde»", () => {
    expect(listaDePreciosParaLaCarta(producto())?.precioDeLista).toEqual({
      monto: "1000.00",
      moneda: "ARS",
    });
    const conMedidas = listaDePreciosParaLaCarta(producto({ precioBase: null, grupos: [TAMANO] }));
    expect(conMedidas?.desde).toBe(true);
    expect(conMedidas?.precioDeLista.monto).toBe("2000.00");
    expect(listaDePreciosParaLaCarta(producto({ grupos: [GUARNICION] }))?.desde).toBe(false);
  });

  it("el precio propio de la sucursal llega como precio leído y es el que vale", () => {
    expect(
      listaDePreciosParaLaCarta(producto({ precioBase: { precio: "2500", sucursalId: "s" } }))
        ?.precioDeLista.monto,
    ).toBe("2500.00");
  });

  it("sin precio para la carta (sin fila, precio abierto o medidas sin precio) es `null`: la pantalla dice «Sin precio»", () => {
    expect(listaDePreciosParaLaCarta(producto({ precioBase: null }))).toBeNull();
    expect(listaDePreciosParaLaCarta(producto({ precioBase: empresa(null) }))).toBeNull();
    expect(
      listaDePreciosParaLaCarta(
        producto({
          precioBase: null,
          grupos: [{ ...TAMANO, opciones: TAMANO.opciones.map((o) => ({ ...o, precio: null })) }],
        }),
      ),
    ).toBeNull();
  });
});
