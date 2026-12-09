import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import {
  RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA,
  RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS,
  RUTA_DE_VENTAS_CARGADAS,
} from "../../apps/web/ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_VENTA_SIN_EMISION } from "../../src/capacidades/permisos/permisos-de-venta_sin_emision";
import {
  FICHA_DE_VENTAS_CARGADAS,
  type FichaDeVentasCargadas,
} from "../../src/capacidades/pantallas/ficha-de-ventas-cargadas";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de las pantallas de configuración de «Comprobantes de venta cargados» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo con usos y fuente, los trece nuevos son los
 * aceptados tal cual, las acciones de sus botones existen en el módulo con los roles que dice la ficha, y la fila única del menú coincide (acceso, rótulo, ruta y módulo). Previene: un botón o un texto que nadie
 * aprobó, un permiso que se ensancha sin que la ficha lo note y una ruta o una fila de menú que se mueve en silencio.
 */
const FICHA: FichaDeVentasCargadas = FICHA_DE_VENTAS_CARGADAS;
const TRES_ROLES = ["GERENTE", "ADMINISTRADOR", "OPERADOR"];

describe("ficha de las pantallas de «Comprobantes de venta cargados»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente, y cada clave existe en el catálogo", () => {
    const claves = [...FICHA.pantallas.map((p) => p.titulo), ...FICHA.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
  });

  it("los textos nuevos de la ficha son los aceptados tal cual: «Administrar» por DEC-CVC-034 y los doce de la maqueta por DEC-CVC-012", () => {
    const textoDe = (c: string): string =>
      CATALOGO_DE_TEXTOS[c as keyof typeof CATALOGO_DE_TEXTOS].porDefecto;
    expect(textoDe("ventas_cargadas.accion.administrar")).toBe("Administrar");
    expect(textoDe("ventas_cargadas.puntos.titulo")).toBe("Puntos de venta externos");
    expect(textoDe("ventas_cargadas.puntos.alta_titulo")).toBe("Alta de punto de venta externo");
    expect(textoDe("ventas_cargadas.puntos.numero")).toBe("Número del punto de venta externo");
    expect(textoDe("ventas_cargadas.puntos.emisor")).toBe("Emisor");
    expect(textoDe("ventas_cargadas.puntos.una_sola_sucursal")).toBe(
      "Cada punto de venta pertenece a una sola sucursal.",
    );
    expect(textoDe("ventas_cargadas.puntos.numero_inicial")).toBe("Número inicial · {tipo}");
    expect(textoDe("ventas_cargadas.conceptos.titulo")).toBe("Conceptos");
    expect(textoDe("ventas_cargadas.conceptos.nuevo")).toBe("Nuevo concepto");
    expect(textoDe("ventas_cargadas.conceptos.de_la_empresa")).toBe("Conceptos de la empresa");
    expect(textoDe("ventas_cargadas.conceptos.alicuota_por_defecto")).toBe("Alícuota por defecto");
    expect(textoDe("ventas_cargadas.conceptos.alicuota_en_lista")).toBe(
      "Alícuota por defecto {alicuota}",
    );
    expect(textoDe("ventas_cargadas.conceptos.vacio")).toBe(
      "Todavía no hay conceptos. Creá el primero.",
    );
    const delInventario = Object.keys(CATALOGO_DE_TEXTOS).filter(
      (c) =>
        c.startsWith("ventas_cargadas.") &&
        !c.startsWith("ventas_cargadas.error.") &&
        !c.startsWith("ventas_cargadas.accion.administrar"),
    );
    expect(delInventario.length).toBe(12);
    for (const clave of delInventario) {
      expect(CATALOGO_DE_TEXTOS[clave as keyof typeof CATALOGO_DE_TEXTOS]).toMatchObject({
        fuente: { decision: "DEC-CVC-012" },
      });
    }
  });

  it("sus botones se ofrecen con `ventas_cargadas.ver` (los tres roles) o con la acción de administrar (gerente y administrador), y sin permiso no se dibujan", () => {
    expect(FICHA.botones.map((b) => [b.id, b.permiso, b.sinPermiso])).toEqual([
      ["administrar", "ventas_cargadas.ver", "AUSENTE"],
      ["opcion-puntos-de-venta-externos", "ventas_cargadas.ver", "AUSENTE"],
      ["opcion-conceptos", "ventas_cargadas.ver", "AUSENTE"],
      ["guardar-punto", "ventas_cargadas.administrar_puntos_de_venta", "AUSENTE"],
      ["guardar-concepto", "ventas_cargadas.administrar_conceptos", "AUSENTE"],
      ["desactivar-concepto", "ventas_cargadas.administrar_conceptos", "AUSENTE"],
    ]);
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    for (const b of FICHA.botones) expect(todas).toContain(b.permiso);
    expect(PERMISOS_DE_VENTA_SIN_EMISION["ventas_cargadas.ver"]).toEqual(TRES_ROLES);
    expect(PERMISOS_DE_VENTA_SIN_EMISION["ventas_cargadas.administrar_puntos_de_venta"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
    ]);
    expect(PERMISOS_DE_VENTA_SIN_EMISION["ventas_cargadas.administrar_conceptos"]).toEqual([
      "GERENTE",
      "ADMINISTRADOR",
    ]);
  });

  it("los dos estados de error son el mensaje genérico", () => {
    expect(FICHA.estados).toEqual({ ERROR: "GENERICO", SIN_PERMISO: "GENERICO" });
  });

  it("las tres rutas coinciden y la página anfitriona es provisoria hasta CVC-3b", () => {
    expect(FICHA.pantallas.map((p) => p.ruta)).toEqual([
      RUTA_DE_VENTAS_CARGADAS,
      RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS,
      RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA,
    ]);
    expect(FICHA.pantallas.filter((p) => "provisoriaHasta" in p).map((p) => p.id)).toEqual([
      "ventas-cargadas-administrar",
    ]);
    expect(FICHA.estadoDeLaFicha).toBe("EN_CONSTRUCCION");
  });

  it("la única fila de menú del módulo coincide con la ficha y el módulo sigue en desarrollo (cerrado)", () => {
    const filas = FILAS_DEL_MENU.filter(
      (f) => f.tipo === "pantalla" && f.modulo === "venta_sin_emision",
    );
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      area: "ventas",
      modulo: "venta_sin_emision",
      accion: "ventas_cargadas.ver",
      etiqueta: "roles.modulo.venta_sin_emision",
      href: RUTA_DE_VENTAS_CARGADAS,
    });
    expect(CATALOGO_DE_MODULOS.venta_sin_emision.estado).toBe("en_desarrollo");
  });
});
