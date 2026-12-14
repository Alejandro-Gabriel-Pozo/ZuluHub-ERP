import { describe, expect, it } from "vitest";
import { VIDRIERAS_DE_EJEMPLO, type VidrieraDeEjemplo } from "../../../../test/fixtures/vidrieras";
import type { VidrieraPublicada } from "../../../puertos/vidriera-publica";
import {
  datosEstructuradosDeLaCarta,
  jsonParaEtiqueta,
  type DatosEstructuradosDeLaCarta,
} from "./datos-estructurados";
import { armarVistaDeVidriera, formatearImporte, type VistaDeVidriera } from "./vista";

/**
 * Datos estructurados de la carta (DEC-CAT-050). Previene: (1) publicar domicilio, teléfono, horario o web, que el dueño decidió no publicar (12/11/2026); (2) un precio en Google distinto del que
 * dice la carta (DEC-CAT-036); (3) un nombre de plato que cierre la etiqueta `<script>` e inyecte código.
 */

function publicada(c: VidrieraDeEjemplo): VidrieraPublicada {
  return {
    id: c.id,
    codigo: c.codigo,
    nombre: c.nombre,
    rubro: c.rubro,
    lugar: "Huinganco, Neuquén",
    mensajeDePortada: null,
    nombreDeDireccion: null,
    perillasDeModelo: [],
    identidad: {
      modelo: "LISTA",
      cara: null,
      colorPropio: null,
      colorDeLaEmpresa: null,
      logo: null,
      portada: null,
    },
    // Redes cargadas a propósito: aunque la carta las tenga, no van a los datos estructurados.
    redes: {
      instagram: "hosteria",
      whatsapp: "5492942000000",
      ubicacion: "https://maps.app.goo.gl/abc",
      facebook: null,
    },
    cuentasDeImagen: [],
    letraBase: "NORMAL",
    secciones: c.secciones,
  };
}

const vistaDe = (c: VidrieraDeEjemplo): VistaDeVidriera =>
  armarVistaDeVidriera(publicada(c), `/${c.codigo}`);

/** Las ÚNICAS claves que pueden aparecer, en cualquier nivel. Lista de permitidos: una clave nueva (domicilio, teléfono, horario, web…) falla. */
const CLAVES_PERMITIDAS: ReadonlySet<string> = new Set([
  "@context",
  "@type",
  "name",
  "description",
  "hasMenu",
  "hasMenuSection",
  "hasMenuItem",
  "offers",
  "price",
  "lowPrice",
  "priceCurrency",
]);

/** Las claves fuera de la lista de permitidos, recorriendo todo el objeto. */
function clavesNoPermitidas(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(clavesNoPermitidas);
  if (valor === null || typeof valor !== "object") return [];
  return Object.entries(valor).flatMap(([clave, hijo]) => [
    ...(CLAVES_PERMITIDAS.has(clave) ? [] : [clave]),
    ...clavesNoPermitidas(hijo),
  ]);
}

type Oferta =
  DatosEstructuradosDeLaCarta["hasMenu"]["hasMenuSection"][number]["hasMenuItem"][number]["offers"];

/** El texto que diría la carta para esa oferta, con la misma función de formato que la carta. */
const textoDeLaOferta = (o: Oferta): string =>
  o["@type"] === "Offer"
    ? formatearImporte({ moneda: o.priceCurrency, monto: o.price })
    : `desde ${formatearImporte({ moneda: o.priceCurrency, monto: o.lowPrice })}`;

describe("datosEstructuradosDeLaCarta", () => {
  it.each(VIDRIERAS_DE_EJEMPLO.map((c) => [c.nombre, c] as const))(
    "%s: sin domicilio, teléfono, horario ni web (solo claves permitidas)",
    (_n, c) => {
      expect(clavesNoPermitidas(datosEstructuradosDeLaCarta(vistaDe(c)))).toEqual([]);
    },
  );

  it.each(VIDRIERAS_DE_EJEMPLO.map((c) => [c.nombre, c] as const))(
    "%s: las mismas secciones y platos que la carta, cada uno con EXACTAMENTE el precio visible, en texto decimal",
    (_n, c) => {
      const vista = vistaDe(c);
      const datos = datosEstructuradosDeLaCarta(vista);
      expect(datos.hasMenu.hasMenuSection.map((s) => s.name)).toEqual(
        vista.secciones.map((s) => s.nombre),
      );
      vista.secciones.forEach((seccion, i) => {
        const platos = datos.hasMenu.hasMenuSection[i]?.hasMenuItem ?? [];
        expect(platos.map((p) => p.name)).toEqual(seccion.productos.map((p) => p.nombre));
        seccion.productos.forEach((producto, j) => {
          const oferta = platos[j]?.offers as Oferta;
          expect(textoDeLaOferta(oferta), producto.nombre).toBe(producto.precioEnLista);
          const monto = oferta["@type"] === "Offer" ? oferta.price : oferta.lowPrice;
          expect(typeof monto).toBe("string");
          expect(monto).toMatch(/^\d+\.\d{2}$/);
          expect(oferta.priceCurrency).toBe("ARS");
        });
      });
    },
  );

  it("hay platos con «desde» y platos con precio único entre las cartas de ejemplo (las dos ramas se ejercitan)", () => {
    const tipos = new Set(
      VIDRIERAS_DE_EJEMPLO.flatMap((c) =>
        datosEstructuradosDeLaCarta(vistaDe(c)).hasMenu.hasMenuSection.flatMap((s) =>
          s.hasMenuItem.map((p) => p.offers["@type"]),
        ),
      ),
    );
    expect([...tipos].sort()).toEqual(["AggregateOffer", "Offer"]);
  });

  it("violación inyectada: una clave de domicilio, teléfono, horario o web se detecta en cualquier nivel", () => {
    const datos = datosEstructuradosDeLaCarta(
      vistaDe(VIDRIERAS_DE_EJEMPLO[0] as VidrieraDeEjemplo),
    );
    for (const clave of ["address", "telephone", "openingHours", "url", "sameAs", "geo"]) {
      expect(clavesNoPermitidas({ ...datos, [clave]: "x" })).toEqual([clave]);
      expect(clavesNoPermitidas({ ...datos, hasMenu: { ...datos.hasMenu, [clave]: "x" } })).toEqual(
        [clave],
      );
    }
  });

  it("violación inyectada: un precio distinto del visible no pasa la comparación", () => {
    const vista = vistaDe(VIDRIERAS_DE_EJEMPLO[0] as VidrieraDeEjemplo);
    const primero = vista.secciones[0]?.productos[0];
    expect(primero).toBeDefined();
    const datos = datosEstructuradosDeLaCarta(vista);
    const oferta = datos.hasMenu.hasMenuSection[0]?.hasMenuItem[0]?.offers as Oferta;
    const alterada: Oferta =
      oferta["@type"] === "Offer" ? { ...oferta, price: "1.00" } : { ...oferta, lowPrice: "1.00" };
    expect(textoDeLaOferta(alterada)).not.toBe(primero?.precioEnLista);
  });

  it("sin descripción (o en blanco) el plato no lleva `description`", () => {
    const base = vistaDe(VIDRIERAS_DE_EJEMPLO[0] as VidrieraDeEjemplo);
    const seccion = base.secciones[0];
    const producto = seccion?.productos[0];
    if (seccion === undefined || producto === undefined) throw new Error("falta el ejemplo");
    const conDescripcion = (descripcion: string | null) =>
      datosEstructuradosDeLaCarta({
        ...base,
        secciones: [{ ...seccion, productos: [{ ...producto, descripcion }] }],
      }).hasMenu.hasMenuSection[0]?.hasMenuItem[0];
    expect(Object.keys(conDescripcion(null) ?? {})).not.toContain("description");
    expect(Object.keys(conDescripcion("   ") ?? {})).not.toContain("description");
    expect(conDescripcion("  Con papas  ")?.description).toBe("Con papas");
  });
});

describe("datosEstructuradosDeLaCarta: la forma exacta", () => {
  it("Restaurant → Menu → MenuSection → MenuItem, con Offer o AggregateOffer", () => {
    const base = vistaDe(VIDRIERAS_DE_EJEMPLO[0] as VidrieraDeEjemplo);
    const seccion = base.secciones[0];
    const producto = seccion?.productos[0];
    if (seccion === undefined || producto === undefined) throw new Error("falta el ejemplo");
    const plato = (nombre: string, monto: string, desde: boolean) => ({
      ...producto,
      nombre,
      descripcion: null,
      importeDeLista: { importe: { moneda: "ARS", monto }, desde },
    });
    const datos = datosEstructuradosDeLaCarta({
      ...base,
      nombre: "Los Andecitos",
      secciones: [
        {
          ...seccion,
          nombre: "Cafés",
          productos: [plato("Espresso", "2500.00", false), plato("Capuchino", "3300.50", true)],
        },
      ],
    });
    expect(datos).toEqual({
      "@context": "https://schema.org",
      "@type": "Restaurant",
      name: "Los Andecitos",
      hasMenu: {
        "@type": "Menu",
        name: "Los Andecitos",
        hasMenuSection: [
          {
            "@type": "MenuSection",
            name: "Cafés",
            hasMenuItem: [
              {
                "@type": "MenuItem",
                name: "Espresso",
                offers: { "@type": "Offer", price: "2500.00", priceCurrency: "ARS" },
              },
              {
                "@type": "MenuItem",
                name: "Capuchino",
                offers: { "@type": "AggregateOffer", lowPrice: "3300.50", priceCurrency: "ARS" },
              },
            ],
          },
        ],
      },
    });
  });
});

describe("jsonParaEtiqueta", () => {
  const HOSTIL = `</script><script>alert("x")</script> & \u2028\u2029 <!--`;

  it("ni `<`, `>`, `&` ni los separadores de línea quedan crudos, y el JSON vuelve a leerse igual", () => {
    const vista = vistaDe(VIDRIERAS_DE_EJEMPLO[0] as VidrieraDeEjemplo);
    const datos = datosEstructuradosDeLaCarta({ ...vista, nombre: HOSTIL });
    const json = jsonParaEtiqueta(datos);
    for (const crudo of ["<", ">", "&", "\u2028", "\u2029"]) {
      expect(json.includes(crudo), JSON.stringify(crudo)).toBe(false);
    }
    expect(JSON.parse(json)).toEqual(datos);
    expect((JSON.parse(json) as { name: string }).name).toBe(HOSTIL);
  });
});
