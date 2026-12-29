import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { RUTA_DE_ANULACIONES } from "../../apps/web/ui/plantillas/venta/rutas-de-venta";
import {
  FICHA_DE_ANULACIONES,
  type FichaDeAnulaciones,
} from "../../src/capacidades/pantallas/ficha-de-anulaciones";
import { PERMISOS_DE_VENTAS } from "../../src/capacidades/permisos/permisos-de-ventas";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Anulaciones» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo, los propios son los aprobados tal cual con su decisión, la pantalla es solo lectura y la fila del menú coincide.
 */
const FICHA: FichaDeAnulaciones = FICHA_DE_ANULACIONES;

describe("ficha de la pantalla «Anulaciones»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente, y cada clave existe en el catálogo", () => {
    const claves = [
      FICHA.titulo,
      ...FICHA.botones.map((b) => b.texto),
      ...Object.values(FICHA.estados),
    ];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
    }
  });

  it("los textos propios son los aprobados tal cual, con su decisión", () => {
    const aprobados = {
      "ventas.anulaciones.por_persona": "Por persona",
      "ventas.anulaciones.por_producto": "Por producto",
      "ventas.anulaciones.nota":
        "Muestra quién registró la anulación. No indica por sí solo un error.",
      "ventas.anulaciones.fecha_y_hora": "Fecha y hora",
      "ventas.anulaciones.que_paso": "Qué pasó con el producto",
      "ventas.anulaciones.mesa_o_ticket": "Mesa o ticket",
      "ventas.anulaciones.cuenta": "Cuenta",
      "ventas.anulaciones.ticket": "Ticket",
      "ventas.anulaciones.vacio": "No hay anulaciones en este período.",
    } as const;
    // Todos los aprobó el dueño: los avisos con DEC-PAN-146 y el resto con DEC-IDE-015.
    const losAvisos = {
      "ventas.anulaciones.periodo_largo": "El período puede tener hasta 92 días.",
      "ventas.anulaciones.demasiadas":
        "Hay demasiadas anulaciones en este período. Elegí menos días.",
      "ventas.anulaciones.sin_sucursal":
        "No tenés ninguna sucursal asignada. Pedile a quien administra tu cuenta que te la asigne.",
    } as const;
    const lasMarcas = {
      "ventas.anulaciones.cuenta_mostrada": "Con la cuenta ya mostrada",
      "ventas.anulaciones.a_cuenta_corriente": "A cuenta corriente",
    } as const;
    for (const [decision, textos] of [
      ["DEC-PAN-148", lasMarcas],
      ["DEC-IDE-015", aprobados],
      ["DEC-PAN-146", losAvisos],
    ] as const) {
      for (const [clave, texto] of Object.entries(textos)) {
        expect(CATALOGO_DE_TEXTOS[clave as keyof typeof CATALOGO_DE_TEXTOS]).toMatchObject({
          porDefecto: texto,
          fuente: { decision },
        });
      }
    }
    const propios = Object.keys(CATALOGO_DE_TEXTOS).filter((c) =>
      c.startsWith("ventas.anulaciones."),
    );
    expect(propios.sort()).toEqual(
      Object.keys({ ...aprobados, ...losAvisos, ...lasMarcas }).sort(),
    );
  });

  it("es solo lectura y la ve el gerente y el administrador", () => {
    for (const b of FICHA.botones) expect("navega" in b.hace).toBe(true);
    expect(PERMISOS_DE_VENTAS["informe_de_anulaciones.ver"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
  });

  it("la ruta es la de la aplicación y la fila del menú coincide con la ficha", () => {
    expect(FICHA.rutas).toEqual([RUTA_DE_ANULACIONES]);
    expect(FILAS_DEL_MENU.find((f) => f.clave === "anulaciones")).toMatchObject({
      area: "ventas",
      modulo: "ventas",
      accion: FICHA.acceso,
      etiqueta: FICHA.titulo,
      href: RUTA_DE_ANULACIONES,
    });
  });
});
