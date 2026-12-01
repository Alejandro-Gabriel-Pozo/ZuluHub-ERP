import { describe, expect, it } from "vitest";
import {
  armarElPortal,
  type PortalDeLaPantalla,
} from "../../apps/web/ui/plantillas/portal/modelo-de-portal";

/**
 * El modelo de vista de «Portal» (maqueta aprobada `portal-de-la-empresa.html`): solo textos del catálogo, todo apagado sin permiso (lo que no sea exactamente `true` cierra), sin portal arranca con la A y
 * lo de la empresa, y cada color y la imagen muestran lo guardado.
 */
const PORTAL: PortalDeLaPantalla = {
  id: "p-1",
  version: 4,
  variante: "B",
  lineaSuperior: "Nuestros locales",
  titulo: "Elegí dónde ir",
  colorEncabezado: "#1f4e79",
  colorPagina: null,
  colorDetras: "#abc123",
  logoVisible: false,
  imagen: "https://res.cloudinary.com/demo/image/upload/v1700000000/portal/fondo.jpg",
};

describe("armarElPortal", () => {
  it("con permiso: los textos del catálogo y lo guardado en cada campo", () => {
    const m = armarElPortal(PORTAL, { guardar: true });
    expect(m.existe).toBe(true);
    const f = m.formulario;
    expect(f.apagado).toBe(false);
    expect(f.puedeGuardar).toBe(true);
    expect(f.variante).toMatchObject({
      etiqueta: "Portal",
      valorInicial: "B",
      opciones: [
        { valor: "A", etiqueta: "A · Listado de tarjetas" },
        { valor: "B", etiqueta: "B · Imagen con tarjetas" },
      ],
    });
    expect(f.aspecto).toBe("Aspecto");
    expect(f.linea).toEqual({
      etiqueta: "Línea sobre el título",
      valorInicial: "Nuestros locales",
    });
    expect(f.titulo).toEqual({ etiqueta: "Título", valorInicial: "Elegí dónde ir" });
    expect(f.guardar).toBe("Guardar");
    expect(f.logo).toEqual({
      etiqueta: "Logo",
      visibleInicial: false,
      quitar: "Quitar",
      volverAMostrar: "Volver a mostrar",
    });
    expect(f.imagen.valorInicial).toBe(PORTAL.imagen);
    expect(f.imagen.etiqueta).toBe("Dirección de la imagen");
  });

  it("los tres colores: rótulos aprobados; una paleta, «Usar lo de la empresa» y «Otro color» con su valor", () => {
    const { colores } = armarElPortal(PORTAL, { guardar: true }).formulario;
    expect(colores.etiqueta).toBe("Colores");
    expect(colores.campos.map((c) => [c.nombre, c.etiqueta])).toEqual([
      ["colorEncabezado", "Encabezado"],
      ["colorPagina", "Página"],
      ["colorDetras", "Detrás de la imagen"],
    ]);
    const [enc, pag, detras] = colores.campos;
    expect(pag?.valorInicial).toBe("");
    expect(detras?.valorInicial).toBe("otro");
    expect(detras?.otro.valorInicial).toBe("#abc123");
    expect(enc?.opciones[0]).toEqual({ valor: "", etiqueta: "Usar lo de la empresa" });
    expect(enc?.opciones.at(-1)).toEqual({ valor: "otro", etiqueta: "Otro color" });
    expect(enc?.opciones).toHaveLength(8);
  });

  it("sin permiso (o con algo que no es exactamente true): todo apagado y «Guardar» no se ofrece", () => {
    for (const oferta of [{ guardar: false }, {} as { guardar: boolean }]) {
      const f = armarElPortal(PORTAL, oferta).formulario;
      expect(f.apagado).toBe(true);
      expect(f.puedeGuardar).toBe(false);
    }
  });

  it("sin portal: la A, sin textos, el logo a la vista y lo de la empresa en los tres colores", () => {
    const m = armarElPortal(null, { guardar: true });
    expect(m.existe).toBe(false);
    const f = m.formulario;
    expect(f.variante.valorInicial).toBe("A");
    expect([f.linea.valorInicial, f.titulo.valorInicial, f.imagen.valorInicial]).toEqual([
      "",
      "",
      "",
    ]);
    expect(f.logo.visibleInicial).toBe(true);
    expect(f.colores.campos.map((c) => c.valorInicial)).toEqual(["", "", ""]);
  });

  it("una variante guardada que no es A ni B vuelve a la A (falla cerrado)", () => {
    expect(
      armarElPortal({ ...PORTAL, variante: "Z" }, { guardar: true }).formulario.variante
        .valorInicial,
    ).toBe("A");
  });
});
