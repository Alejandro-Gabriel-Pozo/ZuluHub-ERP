import { describe, expect, it } from "vitest";
import { crearAlmacenFalso } from "./almacen-falso";

const bytes = (t: string): Uint8Array => new TextEncoder().encode(t);
const ok = async (a: ReturnType<typeof crearAlmacenFalso>, clave: string) => {
  const v = await a.verificar({ clave, maximoEnBytes: 100 });
  if (v.tipo !== "EXISTE") throw new Error("debía existir");
  return v;
};

describe("almacén falso", () => {
  it("verifica tamaño y huella de lo subido; lo ausente y lo grande se distinguen", async () => {
    const a = crearAlmacenFalso();
    expect(await a.verificar({ clave: "x", maximoEnBytes: 100 })).toEqual({ tipo: "NO_EXISTE" });
    a.subir("x", bytes("hola"), "application/pdf");
    const v = await ok(a, "x");
    expect(v.tamanoEnBytes).toBe(4);
    expect(v.sha256).toBe("b221d9dbb083a7f33428d7c2a3c3198ae925614d70210e28716ccaa7cd4ddb79");
    expect(await a.verificar({ clave: "x", maximoEnBytes: 3 })).toEqual({
      tipo: "DEMASIADO_GRANDE",
      tamanoEnBytes: 4,
    });
  });

  it("copia solo si la etiqueta coincide; repetir la copia no cambia nada", async () => {
    const a = crearAlmacenFalso();
    a.subir("p", bytes("uno"), "application/pdf");
    const { etag } = await ok(a, "p");
    expect(await a.copiarSiCoincide({ origen: "p", destino: "d", etag })).toEqual({
      tipo: "COPIADO",
    });
    expect(await a.copiarSiCoincide({ origen: "p", destino: "d", etag })).toEqual({
      tipo: "COPIADO",
    });
    expect(a.claves()).toEqual(["p", "d"]);
    expect(a.contenido("d")).toEqual(bytes("uno"));
    a.subir("p", bytes("dos"), "application/pdf");
    expect(await a.copiarSiCoincide({ origen: "p", destino: "e", etag })).toEqual({
      tipo: "CAMBIO_EL_ORIGEN",
    });
    expect(a.contenido("e")).toBeUndefined();
    expect(await a.copiarSiCoincide({ origen: "nada", destino: "e", etag })).toEqual({
      tipo: "ORIGEN_AUSENTE",
    });
    expect(a.copias()).toHaveLength(4);
  });

  it("falla las próximas veces que se le pide y después vuelve a andar", async () => {
    const a = crearAlmacenFalso();
    a.subir("p", bytes("uno"), "image/png");
    a.fallarLasProximas(2);
    expect((await a.verificar({ clave: "p", maximoEnBytes: 9 })).tipo).toBe("FALLO");
    expect((await a.copiarSiCoincide({ origen: "p", destino: "d", etag: "x" })).tipo).toBe("FALLO");
    expect((await a.verificar({ clave: "p", maximoEnBytes: 9 })).tipo).toBe("EXISTE");
  });

  it("las firmas son texto con la clave codificada", () => {
    const a = crearAlmacenFalso();
    expect(
      a.firmarSubida({ clave: "a b", tipoDeContenido: "image/png", tamanoEnBytes: 1 }).url,
    ).toContain("a%20b");
    expect(
      a.firmarDescarga({ clave: "a b", tipoDeContenido: "image/png", nombreParaMostrar: "n" }),
    ).toContain("a%20b");
  });

  it("lee el contenido, y distingue lo ausente, lo grande y la red caída", async () => {
    const a = crearAlmacenFalso();
    a.subir("x", bytes("hola"), "application/pdf");
    expect(await a.leer({ clave: "x", maximoEnBytes: 100 })).toEqual({
      tipo: "LEIDO",
      bytes: bytes("hola"),
    });
    expect(await a.leer({ clave: "x", maximoEnBytes: 3 })).toEqual({
      tipo: "DEMASIADO_GRANDE",
      tamanoEnBytes: 4,
    });
    expect(await a.leer({ clave: "nada", maximoEnBytes: 3 })).toEqual({ tipo: "NO_EXISTE" });
    a.fallarLasProximas(1);
    expect((await a.leer({ clave: "x", maximoEnBytes: 100 })).tipo).toBe("FALLO");
  });
});
