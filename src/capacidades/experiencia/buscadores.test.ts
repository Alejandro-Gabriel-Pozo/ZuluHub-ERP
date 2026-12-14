import { describe, expect, it } from "vitest";
import { ROBOTS_CERRADO, RUTA_DEL_MAPA_DEL_SITIO, textoDeRobots, xmlDelMapa } from "./buscadores";

describe("textoDeRobots", () => {
  it("un host que se indexa: Allow y, si tiene mapa, la línea Sitemap con su dirección absoluta", () => {
    expect(textoDeRobots(true, "https://carta.x.test/sitemap.xml")).toBe(
      "User-agent: *\nAllow: /\nSitemap: https://carta.x.test/sitemap.xml\n",
    );
    expect(textoDeRobots(true, null)).toBe("User-agent: *\nAllow: /\n");
  });

  it("violación inyectada: un host que no se indexa es Disallow total, aunque le pasen un mapa", () => {
    expect(textoDeRobots(false, "https://carta.x.test/sitemap.xml")).toBe(ROBOTS_CERRADO);
    expect(ROBOTS_CERRADO).toBe("User-agent: *\nDisallow: /\n");
    expect(textoDeRobots(false, null)).not.toContain("Allow: /");
    expect(textoDeRobots(false, null)).not.toContain("Sitemap");
  });

  it("el mapa vive en /sitemap.xml (la carpeta de la ruta en Next tiene ese nombre)", () => {
    expect(RUTA_DEL_MAPA_DEL_SITIO).toBe("/sitemap.xml");
  });
});

describe("xmlDelMapa", () => {
  it("una entrada por dirección, sin repetir y en su orden", () => {
    const xml = xmlDelMapa([
      "https://carta.x.test/portal/P",
      "https://carta.x.test/A",
      "https://carta.x.test/A",
    ]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml.match(/<url>/g)).toHaveLength(2);
    expect(xml.indexOf("/portal/P")).toBeLessThan(xml.indexOf("/A<"));
  });

  it("el texto exacto del mapa", () => {
    expect(xmlDelMapa(["https://carta.x.test/portal/P", "https://carta.x.test/A"])).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        "<url><loc>https://carta.x.test/portal/P</loc></url>\n" +
        "<url><loc>https://carta.x.test/A</loc></url>\n" +
        "</urlset>\n",
    );
  });

  it("escapa los caracteres de XML, sin escapar dos veces", () => {
    expect(xmlDelMapa(["https://x.test/a&amp;"])).toContain("<loc>https://x.test/a&amp;amp;</loc>");
    expect(xmlDelMapa([`https://x.test/a?b=1&c=<"'>`])).toContain(
      "<loc>https://x.test/a?b=1&amp;c=&lt;&quot;&apos;&gt;</loc>",
    );
  });

  it("sin direcciones, un mapa vacío pero válido", () => {
    expect(xmlDelMapa([])).not.toContain("<url>");
    expect(xmlDelMapa([])).toContain("</urlset>");
  });
});
