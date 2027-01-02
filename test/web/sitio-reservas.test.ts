import { describe, expect, it } from "vitest";
import {
  armarElSitio,
  juntarConLoGuardado,
  type SitioDeLaPantalla,
} from "../../apps/web/ui/plantillas/sitio/modelo-de-sitio";

const dato: SitioDeLaPantalla = {
  sitio: null,
  host: null,
  tarjetasVisibles: 0,
  hayAlojamiento: false,
};

describe("«Sitio»: la parte de habitaciones", () => {
  it("sin Reservas no sale", () => {
    expect(armarElSitio(dato, true, "/p", false).alojamiento).toBeNull();
    expect(armarElSitio(dato, true, "/p", true).alojamiento).not.toBeNull();
  });
});

const recortar = (v: string) => v.trim();
const COMO = { encabezado: recortar, tituloDeSucursales: recortar, texto: recortar };
const base = { encabezado: "Posada", tituloDeSucursales: "", texto: "viejo" };

describe("«Sitio»: lo escrito cuando otra persona guardó", () => {
  it("lo que no toqué toma lo nuevo: mi guardado no puede devolver el texto viejo", () => {
    const nuevo = { ...base, texto: "el texto de B" };
    expect(juntarConLoGuardado(base, base, nuevo, COMO)).toEqual({ escrito: nuevo, chocan: false });
    const mio = { ...base, encabezado: "Posada del Río" };
    expect(juntarConLoGuardado(base, mio, nuevo, COMO)).toEqual({
      escrito: { ...nuevo, encabezado: "Posada del Río" },
      chocan: false,
    });
  });

  it("si los dos cambiamos lo mismo, queda lo mío y se avisa", () => {
    const mio = { ...base, texto: "el mío" };
    expect(juntarConLoGuardado(base, mio, { ...base, texto: "el de B" }, COMO)).toEqual({
      escrito: mio,
      chocan: true,
    });
  });

  it("mi propio guardado, normalizado por el servidor, no es un cambio ajeno", () => {
    const mio = { ...base, texto: "nuevo   " };
    const guardado = { ...base, texto: "nuevo" };
    expect(juntarConLoGuardado(base, mio, guardado, COMO)).toEqual({
      escrito: guardado,
      chocan: false,
    });
  });
});
