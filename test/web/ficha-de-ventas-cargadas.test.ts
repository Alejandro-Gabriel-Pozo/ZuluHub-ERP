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
        !c.startsWith("ventas_cargadas.accion.administrar") &&
        /^ventas_cargadas\.(puntos|conceptos)\./.test(c),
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
      ["tarjeta-de-un-comprobante", "ventas_cargadas.ver", "AUSENTE"],
      ["guardar-punto", "ventas_cargadas.administrar_puntos_de_venta", "AUSENTE"],
      ["guardar-concepto", "ventas_cargadas.administrar_conceptos", "AUSENTE"],
      ["desactivar-concepto", "ventas_cargadas.administrar_conceptos", "AUSENTE"],
      ["elegir-cobros", "ventas_cargadas.vincular_cobros", "AUSENTE"],
      ["vincular-cobros", "ventas_cargadas.vincular_cobros", "AUSENTE"],
      ["desvincular-cobro", "ventas_cargadas.corregir", "AUSENTE"],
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

  it("las rutas son las del módulo y la página de la lista ya no es provisoria (CVC-3b-2)", () => {
    expect(FICHA.pantallas.map((p) => p.ruta)).toEqual([
      RUTA_DE_VENTAS_CARGADAS,
      "/ventas-cargadas/{id}",
      RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS,
      RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA,
    ]);
    expect(FICHA.pantallas.filter((p) => "provisoriaHasta" in p)).toEqual([]);
    expect(FICHA.estadoDeLaFicha).toBe("EN_CONSTRUCCION");
  });

  it("los diez textos de la lista y el detalle son los aceptados tal cual (DEC-CVC-038) y los tres tipos nuevos, confirmados por el dueño (DEC-CVC-039)", () => {
    const textoDe = (c: string): string =>
      CATALOGO_DE_TEXTOS[c as keyof typeof CATALOGO_DE_TEXTOS].porDefecto;
    expect(textoDe("ventas_cargadas.lista.reemplazada_por")).toBe("Reemplazada por la {numero}");
    expect(textoDe("ventas_cargadas.lista.sobre_la_factura")).toBe("Sobre la factura {numero}");
    expect(textoDe("ventas_cargadas.filtro.punto_de_venta")).toBe("Punto de venta externo");
    expect(textoDe("ventas_cargadas.estado.cargado")).toBe("Cargado");
    expect(textoDe("ventas_cargadas.detalle.notas_sobre_la_factura")).toBe(
      "Notas sobre esta factura",
    );
    expect(textoDe("ventas_cargadas.detalle.historia")).toBe("Historia");
    expect(textoDe("ventas_cargadas.detalle.reemplaza_a")).toBe("Reemplaza a la {numero}");
    expect(textoDe("ventas_cargadas.detalle.neto_gravado")).toBe("Neto gravado");
    expect(textoDe("ventas_cargadas.detalle.medio_de_pago")).toBe("Medio de pago");
    expect(textoDe("ventas_cargadas.detalle.registrado_por")).toBe(
      "Registrado por {persona} · {fecha}",
    );
    expect(textoDe("ventas_cargadas.detalle.corregido_por")).toBe(
      "Corregido por {persona} · {fecha} · Motivo: {motivo}",
    );
    const aceptados = Object.keys(CATALOGO_DE_TEXTOS).filter(
      (c) =>
        /^ventas_cargadas\.(lista|detalle|filtro|estado)\./.test(c) &&
        c !== "ventas_cargadas.detalle.neto_gravado" &&
        // CVC-3: la marca de una factura sin cobro es de la maqueta v14, no de los diez de 3b.
        c !== "ventas_cargadas.lista.sin_cobro_vinculado",
    );
    expect(aceptados).toHaveLength(10);
    expect(CATALOGO_DE_TEXTOS["ventas_cargadas.detalle.neto_gravado"]).toMatchObject({
      fuente: { decision: "DEC-CVC-042" },
    });
    for (const clave of aceptados) {
      expect(CATALOGO_DE_TEXTOS[clave as keyof typeof CATALOGO_DE_TEXTOS]).toMatchObject({
        fuente: { decision: "DEC-CVC-038" },
      });
    }
    expect(textoDe("ventas_cargadas.tipo.tique_factura_a")).toBe("Tique factura A");
    expect(textoDe("ventas_cargadas.tipo.tique")).toBe("Tique");
    expect(textoDe("ventas_cargadas.tipo.factura_t")).toBe("Factura T");
    for (const clave of Object.keys(CATALOGO_DE_TEXTOS).filter((c) =>
      c.startsWith("ventas_cargadas.tipo."),
    )) {
      expect(CATALOGO_DE_TEXTOS[clave as keyof typeof CATALOGO_DE_TEXTOS]).toMatchObject({
        fuente: { decision: "DEC-CVC-039" },
      });
    }
  });

  it("la única fila de menú del módulo coincide con la ficha y el módulo está disponible desde el 09/12/2026 (DEC-CVC-043)", () => {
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
    expect(CATALOGO_DE_MODULOS.venta_sin_emision.estado).toBe("disponible");
  });
});
