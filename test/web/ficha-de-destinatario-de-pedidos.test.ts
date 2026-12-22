import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { RUTA_DEL_DESTINATARIO_DE_PEDIDOS } from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import {
  FICHA_DE_DESTINATARIO_DE_PEDIDOS,
  type FichaDeDestinatarioDePedidos,
} from "../../src/capacidades/pantallas/ficha-de-destinatario-de-pedidos";
import { PERMISOS_DE_COMPRAS } from "../../src/capacidades/permisos/permisos-de-compras";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/**
 * La ficha de «Elegir a quién se piden los pagos» no se desfasa de la realidad: sus archivos existen, sus textos están en el catálogo (ninguno nuevo), la acción de su botón es de gerente y administrador y la fila
 * del menú coincide (acceso, rótulo, ruta y módulo). Previene: un botón o un texto que nadie aprobó y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 */
const FICHA: FichaDeDestinatarioDePedidos = FICHA_DE_DESTINATARIO_DE_PEDIDOS;

describe("ficha de «Elegir a quién se piden los pagos»", () => {
  it("sus archivos existen", () => {
    for (const archivo of FICHA.archivos) expect(() => readFileSync(archivo)).not.toThrow();
  });

  it("todo texto está declarado con usos y fuente, cada clave existe y ninguna es nueva", () => {
    const claves = [FICHA.titulo, ...FICHA.botones.map((b) => b.texto)];
    for (const clave of claves) expect(Object.keys(FICHA.textos)).toContain(clave);
    for (const [clave, t] of Object.entries(FICHA.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
      expect(t.usos.length).toBeGreaterThan(0);
      expect(t.fuente.decidio).toMatch(/dueño/);
      expect(t.fuente.donde).toMatch(/Pedernal-docs/);
    }
    expect(CATALOGO_DE_TEXTOS["roles.accion.pedidos_de_pago.configurar"].porDefecto).toBe(
      "Elegir a quién se piden los pagos",
    );
    expect(CATALOGO_DE_TEXTOS["clientes.formulario.email"].porDefecto).toBe("Email");
    expect(CATALOGO_DE_TEXTOS["catalogo.accion.guardar"].porDefecto).toBe("Guardar");
  });

  it("su botón envía `pedidos_de_pago.configurar`, que existe y es de gerente y administrador (DEC-COM-198), y sin permiso no se dibuja", () => {
    expect(FICHA.botones.map((b) => [b.id, b.hace, b.sinPermiso])).toEqual([
      ["guardar-destinatario", { envia: "pedidos_de_pago.configurar" }, "AUSENTE"],
    ]);
    const todas = Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones));
    expect(todas).toContain("pedidos_de_pago.configurar");
    expect(PERMISOS_DE_COMPRAS["pedidos_de_pago.configurar"]).toEqual(["GERENTE", "ADMINISTRADOR"]);
  });

  it("la fila del menú coincide con la ficha", () => {
    const fila = FILAS_DEL_MENU.find((f) => f.clave === "destinatario-de-pedidos");
    expect(fila).toMatchObject({
      area: "compras",
      modulo: "compras",
      accion: FICHA.acceso,
      etiqueta: FICHA.titulo,
      href: RUTA_DEL_DESTINATARIO_DE_PEDIDOS,
    });
    expect(FICHA.rutas).toEqual([RUTA_DEL_DESTINATARIO_DE_PEDIDOS]);
  });
});
