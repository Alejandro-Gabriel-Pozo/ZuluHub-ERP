import { createElement, type FunctionComponent } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  datosEstructuradosDeLaCarta,
  jsonParaEtiqueta,
} from "../../src/capacidades/experiencia/vidriera/datos-estructurados";
import type { VistaDeVidriera } from "../../src/capacidades/experiencia/vidriera/vista";

/**
 * El `<script type="application/ld+json">` de la carta (DEC-CAT-050) tal como lo escribe React en el HTML: el contenido tiene que volver a leerse como el mismo JSON. Previene: que una
 * actualización de React empiece a escapar entidades (`&quot;`, `&amp;`) o a cortar el texto dentro de `<script>` y Google reciba un JSON roto sin que ninguna otra prueba lo vea.
 * La ruta del componente va en una variable: así el compilador de la raíz (sin DOM) no arrastra la UI de la web.
 */
const COMPONENTE = "../../apps/web/ui/componentes/DatosEstructurados";
const NONCE = "bm9uY2UtZGUtcHJ1ZWJhLTE2Ynl0ZXM=";
const HOSTIL = `Bife "de la casa" </script><script>alert('x')</script> & cía`;

const VISTA = {
  nombre: `La "Fonda" de Ana & Juan's`,
  secciones: [
    {
      id: "carnes",
      nombre: "Carnes </script>",
      productos: [
        {
          nombre: HOSTIL,
          descripcion: `Con papas & "salsa" 'criolla' </SCRIPT>`,
          importeDeLista: { importe: { moneda: "ARS", monto: "12500.50" }, desde: true },
        },
      ],
    },
  ],
} as unknown as VistaDeVidriera;

describe("DatosEstructurados dibujado por React", () => {
  it("el contenido del <script> vuelve a ser exactamente el mismo JSON, con el nonce y sin cerrar la etiqueta antes", async () => {
    const { DatosEstructurados } = (await import(/* @vite-ignore */ COMPONENTE)) as Readonly<{
      DatosEstructurados: FunctionComponent<{ json: string; nonce: string | null }>;
    }>;
    const datos = datosEstructuradosDeLaCarta(VISTA);
    const html = renderToString(
      createElement(DatosEstructurados, { json: jsonParaEtiqueta(datos), nonce: NONCE }),
    );
    const partes =
      /^<script type="application\/ld\+json" nonce="([^"]*)">([\s\S]*)<\/script>$/.exec(html);
    expect(partes, html).not.toBeNull();
    expect(partes?.[1]).toBe(NONCE);
    const contenido = partes?.[2] ?? "";
    // Un solo cierre: el del propio elemento (el texto hostil no cerró la etiqueta).
    expect(html.match(/<\/script/gi)).toHaveLength(1);
    expect(contenido).not.toMatch(/&(quot|amp|lt|gt|#\d+|#x[0-9a-f]+);/i);
    expect(JSON.parse(contenido)).toEqual(datos);
    expect(
      (JSON.parse(contenido) as typeof datos).hasMenu.hasMenuSection[0]?.hasMenuItem[0]?.name,
    ).toBe(HOSTIL);
  });

  it("sin nonce no se dibuja nada", async () => {
    const { DatosEstructurados } = (await import(/* @vite-ignore */ COMPONENTE)) as Readonly<{
      DatosEstructurados: FunctionComponent<{ json: string; nonce: string | null }>;
    }>;
    expect(renderToString(createElement(DatosEstructurados, { json: "{}", nonce: null }))).toBe("");
  });
});
