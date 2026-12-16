import { describe, expect, it } from "vitest";
import {
  PEDERNAL_R2_ACCESS_KEY_ID,
  PEDERNAL_R2_BUCKET,
  PEDERNAL_R2_CUENTA_ID,
  PEDERNAL_R2_SECRET_ACCESS_KEY,
  leerConfiguracionDeAlmacen,
} from "./configuracion";

const bueno = {
  [PEDERNAL_R2_CUENTA_ID]: "0123456789abcdef0123456789abcdef",
  [PEDERNAL_R2_BUCKET]: "pedernal-archivos",
  [PEDERNAL_R2_ACCESS_KEY_ID]: "clavedepruebaalmacen",
  [PEDERNAL_R2_SECRET_ACCESS_KEY]: "secreto-de-prueba-del-almacen",
};

describe("configuración del almacén de archivos", () => {
  it("lee las cuatro variables válidas (con blancos en los extremos)", () => {
    expect(
      leerConfiguracionDeAlmacen({ ...bueno, [PEDERNAL_R2_BUCKET]: "  pedernal-archivos " }),
    ).toEqual({
      cuentaId: bueno[PEDERNAL_R2_CUENTA_ID],
      bucket: "pedernal-archivos",
      accessKeyId: bueno[PEDERNAL_R2_ACCESS_KEY_ID],
      secretAccessKey: bueno[PEDERNAL_R2_SECRET_ACCESS_KEY],
    });
  });

  it.each(Object.keys(bueno))("falla cerrado si falta %s, nombrándola", (nombre) => {
    const sin = { ...bueno, [nombre]: undefined };
    expect(() => leerConfiguracionDeAlmacen(sin)).toThrow(`${nombre} falta`);
    expect(() => leerConfiguracionDeAlmacen({ ...bueno, [nombre]: "   " })).toThrow(
      `${nombre} falta`,
    );
  });

  it.each([
    [PEDERNAL_R2_CUENTA_ID, "ABCDEFABCDEFABCDEFABCDEFABCDEFAB"],
    [PEDERNAL_R2_CUENTA_ID, "abc"],
    [PEDERNAL_R2_CUENTA_ID, "0123456789abcdef0123456789abcde/"],
    [PEDERNAL_R2_BUCKET, "ab"],
    [PEDERNAL_R2_BUCKET, "-abc"],
    [PEDERNAL_R2_BUCKET, "abc-"],
    [PEDERNAL_R2_BUCKET, "Abc"],
    [PEDERNAL_R2_BUCKET, "a/b"],
    [PEDERNAL_R2_BUCKET, "a".repeat(64)],
    [PEDERNAL_R2_ACCESS_KEY_ID, "corta"],
    [PEDERNAL_R2_ACCESS_KEY_ID, "clavedeprueba@almacen"],
    [PEDERNAL_R2_SECRET_ACCESS_KEY, "con espacios 0123456789"],
    [PEDERNAL_R2_SECRET_ACCESS_KEY, "x".repeat(129)],
    [PEDERNAL_R2_SECRET_ACCESS_KEY, "secreto-de-prueba?del-almacen"],
  ])("rechaza %s con %j sin repetir el valor en el mensaje", (nombre, valor) => {
    let mensaje = "";
    try {
      leerConfiguracionDeAlmacen({ ...bueno, [nombre]: valor });
    } catch (e) {
      mensaje = (e as Error).message;
    }
    expect(mensaje).toContain(`${nombre} inválida`);
    expect(mensaje).not.toContain(valor);
  });

  it("acepta los límites exactos", () => {
    expect(() =>
      leerConfiguracionDeAlmacen({ ...bueno, [PEDERNAL_R2_BUCKET]: "abc" }),
    ).not.toThrow();
    expect(() =>
      leerConfiguracionDeAlmacen({ ...bueno, [PEDERNAL_R2_BUCKET]: "a".repeat(63) }),
    ).not.toThrow();
    expect(() =>
      leerConfiguracionDeAlmacen({ ...bueno, [PEDERNAL_R2_SECRET_ACCESS_KEY]: "x".repeat(16) }),
    ).not.toThrow();
    expect(() =>
      leerConfiguracionDeAlmacen({ ...bueno, [PEDERNAL_R2_SECRET_ACCESS_KEY]: "x".repeat(128) }),
    ).not.toThrow();
  });

  it("junta todos los problemas en un solo error", () => {
    expect(() => leerConfiguracionDeAlmacen({})).toThrow(
      /CUENTA_ID falta.*BUCKET falta.*ACCESS_KEY_ID falta.*SECRET_ACCESS_KEY falta/,
    );
  });
});
