import { describe, expect, it } from "vitest";
import type { PortalPublicado } from "../../../puertos/portal-publico";
import { texto } from "../../vocabulario/vocabulario";
import { metadatosDePagina } from "../metadatos";
import { armarVistaDelPortal, type RutasDeImagenDelPortal } from "./vista-del-portal";

const TEXTOS = {
  verLaCarta: "Ver la carta de {nombre}",
  volverAlPortal: "← PORTAL",
  lineaPorDefecto: "Nuestros restaurantes",
  tituloPorDefecto: "Hacé clic en el restaurante",
} as const;
const SIN_IMAGENES: RutasDeImagenDelPortal = { imagen: null, logo: null, foto: () => null };
const CON_IMAGENES: RutasDeImagenDelPortal = {
  imagen: "/portal/CODIGO/imagen/1.webp",
  logo: "/portal/CODIGO/logo/5.webp",
  foto: (indice) => `/portal/CODIGO/foto/${String(indice)}/1.webp`,
};

const PORTAL: PortalPublicado = {
  codigo: "CODIGO",
  cuentasDeImagen: ["mi-cuenta"],
  logo: null,
  variante: "B",
  lineaSuperior: "Nuestros locales",
  titulo: "Elegí dónde ir",
  colorEncabezado: "#1f4e79",
  colorPagina: null,
  colorDetras: "#ffff00",
  logoVisible: true,
  imagen: null,
  tarjetas: [
    {
      orden: 2,
      nombre: "Norte",
      telefono: "299 123-456",
      foto: null,
      codigoDeCarta: "carta-norte",
      nombreDeDireccionDeCarta: null,
      color: null,
      logo: null,
    },
    {
      orden: 1,
      nombre: "Casa central",
      telefono: null,
      foto: null,
      codigoDeCarta: "carta/central",
      nombreDeDireccionDeCarta: null,
      color: null,
      logo: null,
    },
  ],
  zonas: [
    {
      nombre: "Casa central",
      x: "10.50",
      y: "20.00",
      ancho: "30.00",
      alto: "40.25",
      codigoDeCarta: "carta-central",
      nombreDeDireccionDeCarta: null,
    },
    {
      nombre: "Norte",
      x: "60.00",
      y: "5.00",
      ancho: "25.00",
      alto: "25.00",
      codigoDeCarta: "carta-norte",
      nombreDeDireccionDeCarta: null,
    },
  ],
};

describe("armarVistaDelPortal", () => {
  it("el listado sigue el orden de las tarjetas; cada una enlaza a la carta de su sucursal con el nombre «Ver la carta de …» y el teléfono sale como `tel:` con solo los dígitos", () => {
    const v = armarVistaDelPortal({ ...PORTAL, variante: "A" }, TEXTOS, CON_IMAGENES);
    expect(v.tarjetas.map((t) => t.nombre)).toEqual(["Casa central", "Norte"]);
    expect(v.tarjetas[0]).toMatchObject({
      href: "/carta%2Fcentral",
      etiqueta: "Ver la carta de Casa central",
      telefono: null,
      hrefDelTelefono: null,
      foto: "/portal/CODIGO/foto/0/1.webp",
    });
    expect(v.tarjetas[1]).toMatchObject({
      href: "/carta-norte",
      telefono: "299 123-456",
      hrefDelTelefono: "tel:299123456",
      foto: "/portal/CODIGO/foto/1/1.webp",
    });
  });

  it("la B con imagen: la sucursal CON zona sale solo como zona y la que NO tiene zona dibujable sale como tarjeta debajo (dueño, 03/12/2026); sin imagen o con la A salen todas las tarjetas", () => {
    // «Norte» tiene zona; «Casa central» no (su zona es de otra carta): queda su tarjeta, con la foto de su lugar.
    const b = armarVistaDelPortal(PORTAL, TEXTOS, CON_IMAGENES);
    expect(b.tarjetas.map((t) => t.nombre)).toEqual(["Casa central"]);
    expect(b.tarjetas[0]?.foto).toBe("/portal/CODIGO/foto/0/1.webp");
    // Con la zona de las dos: ninguna tarjeta.
    const todas = armarVistaDelPortal(
      {
        ...PORTAL,
        zonas: PORTAL.zonas.map((z) =>
          z.nombre === "Casa central" ? { ...z, codigoDeCarta: "carta/central" } : z,
        ),
      },
      TEXTOS,
      CON_IMAGENES,
    );
    expect(todas.tarjetas).toEqual([]);
    expect(todas.zonas).toHaveLength(2);
    // Una zona con un porcentaje que no se puede dibujar es «sin zona»: la sucursal sigue alcanzable por su tarjeta.
    const rota = armarVistaDelPortal(
      {
        ...PORTAL,
        zonas: PORTAL.zonas.map((z) => (z.nombre === "Norte" ? { ...z, ancho: "x" } : z)),
      },
      TEXTOS,
      CON_IMAGENES,
    );
    expect(rota.tarjetas.map((t) => t.nombre)).toEqual(["Casa central", "Norte"]);
    // Sin imagen servida no hay zonas dibujadas: todas las tarjetas.
    const sinImagen = armarVistaDelPortal(PORTAL, TEXTOS, SIN_IMAGENES);
    expect(sinImagen.tarjetas.map((t) => t.nombre)).toEqual(["Casa central", "Norte"]);
  });

  it("la B con imagen: una zona por sucursal con su enlace y su nombre, y la hoja de estilo las posiciona con números de porcentaje", () => {
    const v = armarVistaDelPortal(PORTAL, TEXTOS, CON_IMAGENES);
    expect(v.imagen).toBe("/portal/CODIGO/imagen/1.webp");
    expect(v.zonas).toEqual([
      {
        clase: "pz0",
        nombre: "Casa central",
        href: "/carta-central",
        etiqueta: "Ver la carta de Casa central",
      },
      { clase: "pz1", nombre: "Norte", href: "/carta-norte", etiqueta: "Ver la carta de Norte" },
    ]);
    expect(v.css).toContain(".pz0{left:10.50%;top:20.00%;width:30.00%;height:40.25%}");
    expect(v.css).toContain(".pz1{left:60.00%;top:5.00%;width:25.00%;height:25.00%}");
  });

  it("sin imagen servida (o con la A) no hay zonas ni hoja de zonas: queda el listado", () => {
    expect(armarVistaDelPortal(PORTAL, TEXTOS, SIN_IMAGENES)).toMatchObject({
      imagen: null,
      zonas: [],
    });
    const a = armarVistaDelPortal({ ...PORTAL, variante: "A" }, TEXTOS, CON_IMAGENES);
    expect(a).toMatchObject({ variante: "A", imagen: null, zonas: [] });
    expect(a.css).not.toContain(".pz0");
  });

  it("una zona cuyo número no tiene forma de porcentaje no se dibuja ni se escribe en la hoja de estilo (nada de lo que llegue se interpola a ciegas)", () => {
    const rota = {
      ...PORTAL,
      zonas: [
        {
          nombre: "Mala",
          x: "10;}body{display:none",
          y: "1",
          ancho: "2",
          alto: "3",
          codigoDeCarta: "c1",
          nombreDeDireccionDeCarta: null,
        },
        {
          nombre: "Buena",
          x: "1",
          y: "1.5",
          ancho: "2",
          alto: "3.25",
          codigoDeCarta: "c2",
          nombreDeDireccionDeCarta: null,
        },
      ],
    };
    const v = armarVistaDelPortal(rota, TEXTOS, CON_IMAGENES);
    expect(v.zonas.map((z) => z.nombre)).toEqual(["Buena"]);
    expect(v.css).not.toContain("display");
    expect(v.css).toContain(".pz0{left:1%;top:1.5%;width:2%;height:3.25%}");
  });

  it("DEC-CAT-052: tarjetas y zonas enlazan a la dirección pública de la carta (su nombre si lo tiene); el logo de la sucursal sigue colgando del código", () => {
    const conNombre: PortalPublicado = {
      ...PORTAL,
      variante: "A",
      tarjetas: PORTAL.tarjetas.map((t, i) => ({
        ...t,
        nombreDeDireccionDeCarta: i === 0 ? "los-miches" : null,
        logo:
          i === 0
            ? {
                proveedor: "CLOUDINARY",
                cuenta: "mi-cuenta",
                idPublico: "logo",
                version: "7",
                extension: "png",
              }
            : null,
      })),
    };
    const v = armarVistaDelPortal(conNombre, TEXTOS, SIN_IMAGENES);
    const primera = v.tarjetas.find((t) => t.href === "/los-miches");
    expect(primera).toBeDefined();
    // El logo de esa sucursal sigue colgando del CÓDIGO de su carta (su ruta solo acepta el código).
    expect(primera?.logo).toMatch(/^\/carta-norte\/logo\//);
    // La que no tiene nombre sigue con el código.
    expect(v.tarjetas.map((t) => t.href)).toContain("/carta%2Fcentral");
    const zonas = armarVistaDelPortal(
      {
        ...PORTAL,
        zonas: PORTAL.zonas.map((z) => ({ ...z, nombreDeDireccionDeCarta: "la-terraza" })),
      },
      TEXTOS,
      CON_IMAGENES,
    ).zonas;
    expect(zonas.length).toBeGreaterThan(0);
    expect(zonas.every((z) => z.href === "/la-terraza")).toBe(true);
  });

  it("violación inyectada: un nombre que no es válido no se usa en el enlace (queda el código)", () => {
    const v = armarVistaDelPortal(
      {
        ...PORTAL,
        variante: "A",
        tarjetas: PORTAL.tarjetas.map((t) => ({ ...t, nombreDeDireccionDeCarta: "../otra" })),
      },
      TEXTOS,
      SIN_IMAGENES,
    );
    expect(v.tarjetas.map((t) => t.href).sort()).toEqual(["/carta%2Fcentral", "/carta-norte"]);
  });

  it("los colores salen con el contraste de la carta: el texto lo elige el sistema (blanco sobre oscuro, negro sobre claro); sin color, nada", () => {
    const v = armarVistaDelPortal(PORTAL, TEXTOS, SIN_IMAGENES);
    expect(v.encabezado).toEqual({ hex: "#1f4e79", texto: "BLANCO" });
    expect(v.pagina).toBeNull();
    expect(v.detras).toEqual({ hex: "#ffff00", texto: "NEGRO" });
    expect(v.css).toContain("--portal-encabezado:#1f4e79;--portal-encabezado-texto:#ffffff;");
    expect(v.css).not.toContain("--portal-pagina");
  });

  it("la hoja de estilo es exactamente la de los colores guardados y las zonas dibujadas, sin nada de más", () => {
    const v = armarVistaDelPortal({ ...PORTAL, colorPagina: "#ffffff" }, TEXTOS, CON_IMAGENES);
    expect(v.css).toBe(
      ":root{--portal-encabezado:#1f4e79;--portal-encabezado-texto:#ffffff;--portal-pagina:#ffffff;--portal-pagina-texto:#000000;--portal-detras:#ffff00;--portal-detras-texto:#000000;}" +
        ".pz0{left:10.50%;top:20.00%;width:30.00%;height:40.25%}.pz1{left:60.00%;top:5.00%;width:25.00%;height:25.00%}",
    );
    const sinColores = {
      ...PORTAL,
      variante: "A",
      colorEncabezado: null,
      colorDetras: null,
    } as const;
    expect(armarVistaDelPortal(sinColores, TEXTOS, SIN_IMAGENES).css).toBe("");
  });

  it("un color guardado que no es `#rrggbb` no se usa (nace cerrado)", () => {
    const v = armarVistaDelPortal({ ...PORTAL, colorEncabezado: "red;}x{" }, TEXTOS, SIN_IMAGENES);
    expect(v.encabezado).toBeNull();
    expect(v.css).not.toContain("red");
  });

  it("es solo datos: sin funciones (viaja a un componente de cliente sin romper la página)", () => {
    const v = armarVistaDelPortal(PORTAL, TEXTOS, CON_IMAGENES);
    expect(JSON.parse(JSON.stringify(v))).toEqual(v);
  });

  it("sin línea ni título propios se ven los de siempre; con los propios, los propios", () => {
    const sin = armarVistaDelPortal(
      { ...PORTAL, lineaSuperior: null, titulo: null },
      TEXTOS,
      SIN_IMAGENES,
    );
    expect([sin.lineaSuperior, sin.titulo]).toEqual([
      "Nuestros restaurantes",
      "Hacé clic en el restaurante",
    ]);
    const con = armarVistaDelPortal(PORTAL, TEXTOS, SIN_IMAGENES);
    expect([con.lineaSuperior, con.titulo]).toEqual(["Nuestros locales", "Elegí dónde ir"]);
  });

  it("la identidad de cada sucursal: su color propio pinta el arco de su tarjeta (con el contraste de la carta) y su logo sale por la ruta de su propia carta; sin color ni logo, ninguno", () => {
    const portal: PortalPublicado = {
      ...PORTAL,
      tarjetas: [
        {
          orden: 1,
          nombre: "La Fragua",
          telefono: null,
          foto: null,
          codigoDeCarta: "carta-fragua",
          nombreDeDireccionDeCarta: null,
          color: "#4b2e83",
          logo: {
            proveedor: "CLOUDINARY",
            cuenta: "mi-cuenta",
            idPublico: "logos/h",
            version: "1700000009",
            extension: "png",
          },
        },
        {
          orden: 2,
          nombre: "Sin identidad",
          telefono: null,
          foto: null,
          codigoDeCarta: "carta-otra",
          nombreDeDireccionDeCarta: null,
          color: null,
          logo: null,
        },
        {
          orden: 3,
          nombre: "Color roto",
          telefono: null,
          foto: null,
          codigoDeCarta: "carta-rota",
          nombreDeDireccionDeCarta: null,
          color: "red;}x{",
          logo: null,
        },
      ],
    };
    const v = armarVistaDelPortal(portal, TEXTOS, SIN_IMAGENES);
    expect(v.tarjetas.map((t) => [t.clase, t.logo])).toEqual([
      ["pt0", "/carta-fragua/logo/1700000009.webp"],
      [null, null],
      [null, null],
    ]);
    expect(v.css).toContain(".pt0{--portal-tarjeta:#4b2e83}");
    expect(v.css).not.toContain("red");
  });

  it("el logo de la empresa: sale por la ruta del portal cuando hay uno servible; sin ruta, el encabezado no lleva logo", () => {
    expect(armarVistaDelPortal(PORTAL, TEXTOS, CON_IMAGENES).logo).toBe(
      "/portal/CODIGO/logo/5.webp",
    );
    expect(armarVistaDelPortal(PORTAL, TEXTOS, SIN_IMAGENES).logo).toBeNull();
  });
});

describe("título de la página y título visible (DEC-CAT-055)", () => {
  it("la página se titula «Cartas de {sitio}» y el h1 sigue siendo el título del portal, sin cambios", () => {
    const vista = armarVistaDelPortal(PORTAL, TEXTOS, SIN_IMAGENES);
    const m = metadatosDePagina({
      pagina: {
        tipo: "PORTAL",
        tituloDePagina: texto({}, "portal.titulo_de_pagina", { sitio: "Hotel Ejemplo" }),
        linea: vista.lineaSuperior,
        lugares: vista.tarjetas.map((t) => t.nombre),
      },
      sitio: "Hotel Ejemplo",
      host: "carta.ejemplo.com.ar",
      ruta: "/portal/CODIGO",
      superficieIndexable: true,
      imagen: null,
    });
    expect(m.titulo).toBe("Cartas de Hotel Ejemplo");
    expect(vista.titulo).toBe("Elegí dónde ir");
    expect(vista.lineaSuperior).toBe("Nuestros locales");
  });
});
