import { describe, expect, it } from "vitest";
import { textosDeAnulaciones } from "../../apps/web/ui/plantillas/anulaciones/textos-de-anulaciones";
import { armarLaFichaDeFamilia } from "../../apps/web/ui/plantillas/catalogo/modelo-de-familia";
import { armarElMenu, FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";

/** Un negocio sin vidriera ni salón: no ve encabezados, columnas ni casillas de carta o mesa; las filas que usa, sí. */
const acciones = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
const grupoDeSecciones = (modulos: string[]) =>
  armarElMenu(
    FILAS_DEL_MENU,
    { acciones, modulos: { activos: modulos, enSoloLectura: [] }, funcionesEncendidas: [] },
    null,
  )
    .flatMap((a) => a.grupos)
    .find((g) => g.items.some((i) => i.clave === "secciones"));

describe("menú y columnas según los módulos", () => {
  it("Secciones y Familias siguen sin la vidriera, sin el encabezado «Carta»", () => {
    const sin = grupoDeSecciones(["administracion", "catalogo"]);
    expect(sin?.etiqueta).toBeNull();
    expect(sin?.items.map((i) => i.clave)).toEqual(
      expect.arrayContaining(["secciones", "familias"]),
    );
    expect(grupoDeSecciones(["administracion", "catalogo", "vidriera"])?.etiqueta).toBe(
      "navegacion.grupo.carta",
    );
  });

  it("sin salón la columna del informe de anulaciones es «Ticket»", () => {
    expect(textosDeAnulaciones(false).mesaOTicket).toBe("Ticket");
  });

  it("sin vidriera la familia no muestra lo de la carta pero conserva lo guardado", () => {
    const familia = armarLaFichaDeFamilia(
      {
        id: "f",
        nombre: "Cortes",
        activa: true,
        version: 1,
        agruparEnCarta: true,
        agruparEnPos: true,
        mayorPrecioPrimero: false,
        formaElegida: "TABLA",
        miembros: [],
      } as unknown as Parameters<typeof armarLaFichaDeFamilia>[0],
      true,
      {},
      false,
    );
    expect(familia.interruptores.carta).toMatchObject({ visible: false, marcada: true });
    expect(familia.interruptores.forma).toMatchObject({ visible: false, elegida: "TABLA" });
    expect(familia.interruptores.pos.marcada).toBe(true);
  });
});
