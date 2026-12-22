import { describe, expect, it } from "vitest";
import {
  CLASES_DE_USO,
  admiteAlicuotaLaClase,
  seConsumeLaClase,
  seControlaStockLaClase,
  vendeLaClase,
  type ClaseDeUso,
} from "./clases";
import type { PartesDeDireccion } from "../../../capacidades/activos/direccion-externa";
import { validarFicha, validarFotoDeProducto, type EntradaDeFicha } from "./producto";

const SECCION = "11111111-1111-4111-8111-111111111111";
const base: EntradaDeFicha = { nombre: "Milanesa" };
const FOTO: PartesDeDireccion = {
  proveedor: "CLOUDINARY",
  cuenta: "mi-cafe",
  idPublico: "carta/plato",
  version: "1712345680",
  extension: "jpg",
};

describe("D1: lo que pide y lo que prohíbe cada clase (en el dominio)", () => {
  it.each(CLASES_DE_USO)("%s: la tabla de verdad de §3.3", (clase) => {
    const vende = vendeLaClase(clase);
    const completa: EntradaDeFicha = {
      ...base,
      alicuota: "21",
      seccionDeCartaId: SECCION,
      nombreDeCocina: "Mila",
      descripcionEnCarta: "Con papas",
    };
    // Solo el nombre: pasa siempre salvo que la clase venda y se exija la alícuota.
    expect(validarFicha(clase, base, false).ok).toBe(true);
    expect(validarFicha(clase, base, true)).toEqual(
      vende ? { ok: false, error: "ALICUOTA_REQUERIDA" } : expect.objectContaining({ ok: true }),
    );
    const todo = validarFicha(clase, completa, true);
    if (vende)
      expect(todo).toMatchObject({
        ok: true,
        valor: { alicuota: "21", seccionDeCartaId: SECCION },
      });
    else
      expect(todo).toEqual({
        ok: false,
        error: {
          error: "CAMPO_NO_ADMITIDO_POR_LA_CLASE",
          // Materia prima e insumo guardan la alícuota: lo primero que rechazan es la sección.
          campo: admiteAlicuotaLaClase(clase) ? "seccionDeCartaId" : "alicuota",
        },
      });
    // Cada campo «de venta» suelto en una clase que no vende se rechaza nombrándolo.
    if (!vende) {
      for (const [campo, extra] of [
        ["seccionDeCartaId", { seccionDeCartaId: SECCION }],
        ["nombreDeCocina", { nombreDeCocina: "Mila" }],
        ["descripcionEnCarta", { descripcionEnCarta: "Rica" }],
      ] as const) {
        expect(validarFicha(clase, { ...base, ...extra }, false)).toEqual({
          ok: false,
          error: { error: "CAMPO_NO_ADMITIDO_POR_LA_CLASE", campo },
        });
      }
    }
  });

  it("la alícuota la guardan materia prima, insumo, reventa y vendible (DEC-COM-209); el elaborado no", () => {
    expect(CLASES_DE_USO.filter(admiteAlicuotaLaClase)).toEqual([
      "MATERIA_PRIMA",
      "INSUMO",
      "REVENTA",
      "VENDIBLE",
    ]);
  });

  it.each(["MATERIA_PRIMA", "INSUMO"] as const)(
    "%s: la alícuota es opcional (aun exigiéndola a lo que se vende), se guarda, y solo una de las seis",
    (clase) => {
      expect(validarFicha(clase, base, true)).toMatchObject({
        ok: true,
        valor: { alicuota: null },
      });
      expect(validarFicha(clase, { ...base, alicuota: "10.5" }, true)).toMatchObject({
        ok: true,
        valor: { alicuota: "10.5" },
      });
      for (const alicuota of ["EXENTO", "NO_GRAVADO", "13"]) {
        expect(validarFicha(clase, { ...base, alicuota }, true)).toEqual({
          ok: false,
          error: "ALICUOTA_INVALIDA",
        });
      }
    },
  );

  it("se consumen materia prima, insumo, reventa y elaborado (12/11/2026); solo reventa y vendible se venden", () => {
    const quienes = (f: (c: ClaseDeUso) => boolean) => CLASES_DE_USO.filter(f);
    expect(quienes(vendeLaClase)).toEqual(["REVENTA", "VENDIBLE"]);
    expect(quienes(seConsumeLaClase)).toEqual(["MATERIA_PRIMA", "INSUMO", "REVENTA", "ELABORADO"]);
    expect(quienes(seControlaStockLaClase)).toEqual(["MATERIA_PRIMA", "INSUMO", "REVENTA"]);
  });
});

describe("validarFicha: forma de cada dato", () => {
  it("normaliza: vacío o blancos = no tiene; nombre canónico y su clave", () => {
    expect(
      validarFicha(
        "VENDIBLE",
        { nombre: "  Café  con leche ", codigo: " ", nombreDeCocina: "", alicuota: "10.5" },
        true,
      ),
    ).toEqual({
      ok: true,
      valor: {
        nombre: "Café con leche",
        nombreClave: "café con leche",
        nombreDeCocina: null,
        descripcionEnCarta: null,
        codigo: null,
        codigoDeBarras: null,
        alicuota: "10.5",
        seccionDeCartaId: null,
      },
    });
  });
  it("cada error con su nombre", () => {
    const con = (extra: Partial<EntradaDeFicha>) =>
      validarFicha("VENDIBLE", { ...base, alicuota: "21", ...extra }, true);
    expect(validarFicha("VENDIBLE", { nombre: "" }, true)).toEqual({
      ok: false,
      error: "NOMBRE_DE_PRODUCTO_INVALIDO",
    });
    expect(con({ nombreDeCocina: "12" })).toEqual({
      ok: false,
      error: "NOMBRE_DE_COCINA_INVALIDO",
    });
    expect(con({ descripcionEnCarta: "<x>" })).toEqual({
      ok: false,
      error: "DESCRIPCION_INVALIDA",
    });
    expect(con({ codigo: "con espacio" })).toEqual({ ok: false, error: "CODIGO_INVALIDO" });
    expect(con({ codigoDeBarras: "123" })).toEqual({
      ok: false,
      error: "CODIGO_DE_BARRAS_INVALIDO",
    });
    expect(con({ alicuota: "20" })).toEqual({ ok: false, error: "ALICUOTA_INVALIDA" });
    expect(con({ seccionDeCartaId: "no-es-uuid" })).toEqual({
      ok: false,
      error: "SECCION_NO_ENCONTRADA",
    });
  });
  it("las seis alícuotas con IVA pasan, y sin valor por defecto", () => {
    for (const a of ["0", "2.5", "5", "10.5", "21", "27"]) {
      expect(validarFicha("REVENTA", { ...base, alicuota: a }, true).ok, a).toBe(true);
    }
  });
  it("EXENTO y NO_GRAVADO no se guardan en un producto (Emitir sí las acepta)", () => {
    for (const a of ["EXENTO", "NO_GRAVADO"]) {
      for (const exigir of [true, false]) {
        expect(validarFicha("REVENTA", { ...base, alicuota: a }, exigir), a).toEqual({
          ok: false,
          error: "ALICUOTA_INVALIDA",
        });
      }
    }
  });
  it("sin valor sigue exigiéndose", () => {
    expect(validarFicha("REVENTA", base, true)).toEqual({ ok: false, error: "ALICUOTA_REQUERIDA" });
  });
});

describe("validarFotoDeProducto (DEC-CAT-044): caso de uso APARTE de la ficha (editarFotoDeProducto, no editarProducto)", () => {
  it("null pasa en cualquier clase (quitar la foto siempre se puede)", () => {
    expect(validarFotoDeProducto("VENDIBLE", null)).toEqual({ ok: true, valor: null });
    expect(validarFotoDeProducto("INSUMO", null)).toEqual({ ok: true, valor: null });
  });

  it("unas partes válidas pasan en una clase que vende", () => {
    expect(validarFotoDeProducto("VENDIBLE", FOTO)).toEqual({ ok: true, valor: FOTO });
    expect(validarFotoDeProducto("REVENTA", FOTO)).toEqual({ ok: true, valor: FOTO });
  });

  it("una clase que no vende no admite foto, nombrándola (igual que la descripción y la sección)", () => {
    expect(validarFotoDeProducto("INSUMO", FOTO)).toEqual({
      ok: false,
      error: { error: "CAMPO_NO_ADMITIDO_POR_LA_CLASE", campo: "foto" },
    });
    for (const clase of ["MATERIA_PRIMA", "ELABORADO"] as const) {
      expect(validarFotoDeProducto(clase, FOTO)).toEqual({
        ok: false,
        error: { error: "CAMPO_NO_ADMITIDO_POR_LA_CLASE", campo: "foto" },
      });
    }
  });

  it("unas partes mal formadas son FOTO_DE_PRODUCTO_INVALIDA, solo en lo que vende", () => {
    const mal = { ...FOTO, proveedor: "" } as unknown as PartesDeDireccion;
    expect(validarFotoDeProducto("VENDIBLE", mal)).toEqual({
      ok: false,
      error: "FOTO_DE_PRODUCTO_INVALIDA",
    });
  });
});
