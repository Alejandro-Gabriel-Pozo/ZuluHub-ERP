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

  it("guardar no pisa: dos a la vez con distinto contenido dejan uno; repetir el mismo no cambia nada", async () => {
    const a = crearAlmacenFalso();
    const g = (clave: string, t: string) =>
      a.guardar({ clave, bytes: bytes(t), tipoDeContenido: "application/pdf" });
    const [uno, dos] = await Promise.all([g("archivos/e1/p", "uno"), g("archivos/e1/p", "dos")]);
    expect([uno.tipo, dos.tipo].sort()).toEqual(["GUARDADO", "OTRO_CONTENIDO"]);
    const quedo = uno.tipo === "GUARDADO" ? "uno" : "dos";
    expect(await g("archivos/e1/p", quedo)).toEqual({ tipo: "GUARDADO", yaEstaba: true });
    expect(a.contenido("archivos/e1/p")).toEqual(bytes(quedo));
    // La clave lleva la empresa: la misma subida de otra empresa es otro objeto.
    expect(await g("archivos/e2/p", "otro")).toEqual({ tipo: "GUARDADO", yaEstaba: false });
    expect(a.contenido("archivos/e1/p")).toEqual(bytes(quedo));
  });

  it("guardar conserva una copia, rechaza lo no admitido y falla con la red caída sin escribir", async () => {
    const a = crearAlmacenFalso();
    const dado = bytes("hola");
    await a.guardar({ clave: "k", bytes: dado, tipoDeContenido: "image/png" });
    dado[0] = 0;
    expect(a.contenido("k")).toEqual(bytes("hola"));
    expect(
      (await a.guardar({ clave: "j", bytes: bytes("x"), tipoDeContenido: "text/html" })).tipo,
    ).toBe("FALLO");
    a.fallarLasProximas(1);
    expect(
      (await a.guardar({ clave: "j", bytes: bytes("x"), tipoDeContenido: "image/png" })).tipo,
    ).toBe("FALLO");
    expect(a.claves()).toEqual(["k"]);
  });
});
