import { describe, expect, it } from "vitest";
import { UNIDADES } from "../../src/primitivas/unidades/unidades";
import { CLASES_DE_USO } from "../../src/modulos/catalogo/publico";
import { ALICUOTAS_DEL_PRODUCTO } from "../../src/modulos/fiscal/publico";
import {
  CLAVE_DE_ALICUOTA,
  armarLaFicha,
  armarLaFranjaDeStockPropio,
  rutaDeLaFicha,
  type FichaDeLaPantalla,
} from "../../apps/web/ui/plantillas/catalogo/modelo-de-ficha-de-producto";

/**
 * El modelo de vista de la ficha de datos de un producto (A1, T2a; maqueta `productos.html`, solapa «Datos»), con los textos reales del catálogo: qué campos salen según la
 * clase, con qué rótulo y en qué estado. Previene: una alícuota que el producto ofrece sin su texto, una clase sin su texto y un dato guardado que un desplegable no ofrece y que
 * «Guardar» borraría en silencio.
 */
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const SECCION = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const OFRECIDAS = ["21", "10.5", "27", "5", "2.5", "0"];

const ficha = (cambios: Partial<FichaDeLaPantalla> = {}): FichaDeLaPantalla => ({
  id: ID,
  version: 4,
  nombre: "Milanesa",
  claseDeUso: "VENDIBLE",
  unidadBaseId: "UNIDAD",
  seVende: true,
  admiteAlicuota: true,
  admiteControlDeStock: false,
  admiteStockPropio: false,
  nombreDeCocina: "MILA",
  codigo: "MIL-1",
  codigoDeBarras: "12345678",
  alicuota: "10.5",
  seccion: { id: SECCION, nombre: "Minutas", activa: true },
  alicuotas: OFRECIDAS,
  secciones: [
    { id: SECCION, nombre: "Minutas" },
    { id: "otra", nombre: "Bebidas" },
  ],
  foto: null,
  fotoVisible: true,
  ...cambios,
});

describe("las alícuotas de la pantalla coinciden con las que ofrece el módulo fiscal", () => {
  it("la misma lista, cada una con su texto del catálogo", () => {
    // El orden en que se ven lo da la lista del módulo (`alicuotas`); la tabla de claves solo tiene que cubrirlas todas, ni una más ni una menos.
    expect(Object.keys(CLAVE_DE_ALICUOTA).sort()).toEqual([...ALICUOTAS_DEL_PRODUCTO].sort());
    const f = armarLaFicha(ficha({ alicuotas: [...ALICUOTAS_DEL_PRODUCTO], alicuota: null }));
    expect(f.alicuota?.opciones.map((o) => o.etiqueta)).toEqual([
      "21 %",
      "10,5 %",
      "27 %",
      "5 %",
      "2,5 %",
      "0 %",
    ]);
  });

  it("las cinco clases tienen su texto", () => {
    const textos = CLASES_DE_USO.map((c) => armarLaFicha(ficha({ claseDeUso: c })).clase.valor);
    expect(textos).toEqual([
      "Materia prima",
      "Insumo",
      "Reventa",
      "Elaborado",
      "Producto vendible",
    ]);
  });
});

describe("armarLaFicha de un producto que se vende", () => {
  const f = armarLaFicha(ficha());

  it("trae el título, el id y la versión que la acción va a llevar", () => {
    expect([f.titulo, f.id, f.version]).toEqual(["Milanesa", ID, 4]);
  });

  it("la clase y la unidad solo se ven, con su rótulo aprobado", () => {
    expect(f.clase).toEqual({ etiqueta: "¿Qué es?", valor: "Producto vendible" });
    expect(f.unidad).toEqual({ etiqueta: "Unidad", valor: "Unidad" });
  });

  it("los campos llevan los rótulos y valores de la maqueta", () => {
    expect(f.nombre).toEqual({ etiqueta: "Nombre", valor: "Milanesa" });
    expect(f.nombreDeCocina).toEqual({ etiqueta: "Nombre de cocina", valor: "MILA" });
    expect(f.codigo).toEqual({ etiqueta: "Código interno", valor: "MIL-1" });
    expect(f.codigoDeBarras).toEqual({ etiqueta: "Código de barras", valor: "12345678" });
    expect(f.textoDeElegir).toBe("Sin elegir");
    expect(f.guardar).toBe("Guardar");
  });

  it("la alícuota ofrece las seis, con la guardada elegida y el desplegable activo", () => {
    expect(f.alicuota).toMatchObject({
      etiqueta: "Alícuota de IVA",
      valor: "10.5",
      apagado: false,
    });
    expect(f.alicuota?.opciones).toHaveLength(6);
    expect(f.alicuota?.opciones[1]).toEqual({ valor: "10.5", etiqueta: "10,5 %" });
  });

  it("la sección ofrece las activas, con la guardada elegida", () => {
    expect(f.seccion).toEqual({
      etiqueta: "Sección de la carta",
      valor: SECCION,
      opciones: [
        { valor: SECCION, etiqueta: "Minutas" },
        { valor: "otra", etiqueta: "Bebidas" },
      ],
      apagado: false,
    });
  });

  it("lo que no tiene valor sale vacío (el desplegable, en «Sin elegir»)", () => {
    const vacia = armarLaFicha(
      ficha({
        nombreDeCocina: null,
        codigo: null,
        codigoDeBarras: null,
        alicuota: null,
        seccion: null,
      }),
    );
    expect(vacia.nombreDeCocina?.valor).toBe("");
    expect(vacia.codigo.valor).toBe("");
    expect(vacia.codigoDeBarras.valor).toBe("");
    expect(vacia.alicuota).toMatchObject({ valor: "", apagado: false });
    expect(vacia.seccion).toMatchObject({ valor: "", apagado: false });
  });
});

describe("el enlace «Secciones» de la ficha (A8)", () => {
  it("un producto que se vende lleva el enlace a la lista de secciones, con el texto aprobado", () => {
    expect(armarLaFicha(ficha()).enlaceDeSecciones).toEqual({
      href: "/catalogo/secciones",
      texto: "Secciones",
    });
  });

  it("un producto que no se vende no lo lleva: el campo de la sección tampoco está", () => {
    expect(armarLaFicha(ficha({ seVende: false })).enlaceDeSecciones).toBeNull();
  });

  it("usa el diccionario si se lo dan", () => {
    expect(
      armarLaFicha(ficha(), { "catalogo.seccion.titulo": "Cartas" }).enlaceDeSecciones?.texto,
    ).toBe("Cartas");
  });
});

describe("armarLaFicha de un producto que no se vende", () => {
  it("no lleva nombre de cocina, alícuota ni sección; sí el nombre y los códigos", () => {
    const f = armarLaFicha(
      ficha({
        claseDeUso: "ELABORADO",
        seVende: false,
        admiteAlicuota: false,
        nombreDeCocina: null,
        alicuota: null,
        seccion: null,
      }),
    );
    expect(f.nombreDeCocina).toBeNull();
    expect(f.alicuota).toBeNull();
    expect(f.seccion).toBeNull();
    expect(f.nombre.valor).toBe("Milanesa");
    expect(f.codigo.valor).toBe("MIL-1");
    expect(f.codigoDeBarras.valor).toBe("12345678");
  });
});

describe("armarLaFicha de una materia prima (DEC-COM-209)", () => {
  it("lleva la alícuota (vacía si no tiene) sin nombre de cocina ni sección", () => {
    const f = armarLaFicha(
      ficha({
        claseDeUso: "MATERIA_PRIMA",
        seVende: false,
        admiteAlicuota: true,
        nombreDeCocina: null,
        alicuota: null,
        seccion: null,
      }),
    );
    expect(f.alicuota?.valor).toBe("");
    expect(f.alicuota?.opciones.map((o) => o.valor)).toEqual(OFRECIDAS);
    expect(f.nombreDeCocina).toBeNull();
    expect(f.seccion).toBeNull();
  });
});

describe("un valor guardado que la pantalla no ofrece", () => {
  it("una alícuota que el producto ya no ofrece (Exento) se ve con su valor y el desplegable sale apagado", () => {
    const f = armarLaFicha(ficha({ alicuota: "EXENTO" }));
    expect(f.alicuota?.apagado).toBe(true);
    expect(f.alicuota?.valor).toBe("EXENTO");
    expect(f.alicuota?.opciones.at(-1)).toEqual({ valor: "EXENTO", etiqueta: "EXENTO" });
    expect(f.alicuota?.opciones).toHaveLength(7);
  });

  it("una sección desactivada (no está entre las activas) se ve y el desplegable sale apagado", () => {
    const f = armarLaFicha(
      ficha({ seccion: { id: "desactivada", nombre: "Postres de verano", activa: false } }),
    );
    expect(f.seccion?.apagado).toBe(true);
    expect(f.seccion?.valor).toBe("desactivada");
    expect(f.seccion?.opciones.at(-1)).toEqual({
      valor: "desactivada",
      etiqueta: "Postres de verano",
    });
    expect(f.seccion?.opciones).toHaveLength(3);
  });

  it("una sección activa se ve con su nombre y el desplegable no sale apagado", () => {
    const f = armarLaFicha(ficha());
    expect(f.seccion).toMatchObject({ valor: SECCION, apagado: false });
    expect(f.seccion?.opciones).toHaveLength(2);
  });

  it("sin sección guardada el desplegable queda sin elegir y no sale apagado", () => {
    const f = armarLaFicha(ficha({ seccion: null }));
    expect(f.seccion).toMatchObject({ valor: "", apagado: false });
    expect(f.seccion?.opciones).toHaveLength(2);
  });

  it("la unidad se ve con su nombre: las 14 de la lista cerrada, y una que no se conoce con su propio valor", () => {
    const nombres = Object.keys(UNIDADES).map(
      (u) => armarLaFicha(ficha({ unidadBaseId: u })).unidad.valor,
    );
    expect(nombres).toEqual([
      "Unidad",
      "Gramo",
      "Kilogramo",
      "Tonelada",
      "Mililitro",
      "Litro",
      "Metro cúbico",
      "Milímetro",
      "Centímetro",
      "Metro",
      "Centímetro cuadrado",
      "Metro cuadrado",
      "Minuto",
      "Hora",
    ]);
    expect(armarLaFicha(ficha({ unidadBaseId: "PARSEC" })).unidad.valor).toBe("PARSEC");
    expect(armarLaFicha(ficha({ unidadBaseId: "toString" })).unidad.valor).toBe("toString");
  });

  it("una clase desconocida se dice con su propio valor (no se esconde)", () => {
    expect(armarLaFicha(ficha({ claseDeUso: "SERVICIO" })).clase.valor).toBe("SERVICIO");
    for (const heredado of ["toString", "constructor", "__proto__"]) {
      expect(armarLaFicha(ficha({ claseDeUso: heredado })).clase.valor).toBe(heredado);
    }
  });

  it("una alícuota heredada de Object.prototype no se confunde con una conocida", () => {
    const f = armarLaFicha(ficha({ alicuota: "constructor" }));
    expect(f.alicuota?.apagado).toBe(true);
  });
});

describe("las direcciones", () => {
  it("la ficha vive bajo la lista de productos", () => {
    expect(rutaDeLaFicha(ID)).toBe(`/catalogo/productos/${ID}`);
  });
});

describe("«Se produce en tanda» (stock propio de un elaborado o un vendible)", () => {
  it("la casilla y el diálogo usan los textos aprobados de la producción (TP-9); sin stock propio, los de siempre", () => {
    const propio = armarLaFicha(ficha({ admiteControlDeStock: true, admiteStockPropio: true }));
    expect(propio.etiquetaDelControlDeStock).toBe("Se produce en tanda");
    expect(propio.confirmacionDelControlDeStock?.titulo).toBe("Se produce en tanda");
    expect(propio.confirmacionDelControlDeStock?.activar).toBe(
      "Al encenderlo, este producto deja de descontar sus ingredientes al venderse: se descuentan al producir.",
    );
    expect(propio.confirmacionDelControlDeStock?.apagar).toBe(
      "Las ventas no descuentan nada y no hay conteo ni alertas de faltante.",
    );
    const comun = armarLaFicha(ficha({ admiteControlDeStock: true, admiteStockPropio: false }));
    expect(comun.etiquetaDelControlDeStock).toBe("Se controla el stock");
  });

  it("la franja: encendido con existencia, «Tiene stock propio: …»; apagado, «No tiene stock propio…»; encendido sin poder leerla, nada (nunca un número inventado)", () => {
    expect(armarLaFranjaDeStockPropio(true, { existencia: "12.5000", unidadId: "KG" })).toBe(
      "Tiene stock propio: 12,5 KG",
    );
    expect(armarLaFranjaDeStockPropio(true, { existencia: "0.0000", unidadId: "KG" })).toBe(
      "Tiene stock propio: 0 KG",
    );
    expect(armarLaFranjaDeStockPropio(false, null)).toBe(
      "No tiene stock propio: descuenta sus ingredientes.",
    );
    expect(armarLaFranjaDeStockPropio(true, null)).toBeNull();
  });
});

describe("el tilde «Se controla el stock»", () => {
  it("si el producto lo admite, la ficha trae el texto aprobado «Se controla el stock»; si no, nada", () => {
    expect(armarLaFicha(ficha({ admiteControlDeStock: true })).etiquetaDelControlDeStock).toBe(
      "Se controla el stock",
    );
    expect(
      armarLaFicha(ficha({ admiteControlDeStock: false })).etiquetaDelControlDeStock,
    ).toBeNull();
  });

  it("con control, la confirmación trae los seis textos resueltos por clave; sin casilla no hay diálogo", () => {
    expect(
      armarLaFicha(ficha({ admiteControlDeStock: true })).confirmacionDelControlDeStock,
    ).toEqual({
      titulo: "Se controla el stock",
      activar:
        "Cada venta descuenta stock y avisa si va a quedar en negativo. Si se vende sin receta vigente, aparece “falta receta”.",
      apagar: "Las ventas no descuentan nada y no hay conteo ni alertas de faltante.",
      confirmar: "Confirmar",
      cancelar: "Cancelar",
      cerrar: "Cerrar",
    });
    expect(
      armarLaFicha(ficha({ admiteControlDeStock: false })).confirmacionDelControlDeStock,
    ).toBeNull();
  });

  it("una reventa no menciona la receta: su aviso al activar es solo la primera frase (H9)", () => {
    const reventa = armarLaFicha(ficha({ admiteControlDeStock: true, claseDeUso: "REVENTA" }));
    expect(reventa.confirmacionDelControlDeStock?.activar).toBe(
      "Cada venta descuenta stock y avisa si va a quedar en negativo.",
    );
    const materia = armarLaFicha(
      ficha({ admiteControlDeStock: true, claseDeUso: "MATERIA_PRIMA" }),
    );
    expect(materia.confirmacionDelControlDeStock?.activar).toContain("falta receta");
  });
});
