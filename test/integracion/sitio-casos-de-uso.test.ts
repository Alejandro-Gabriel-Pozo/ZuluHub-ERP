import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { guardarElSitio } from "../../src/composicion/sitio-web";
import type { BaseDePruebas } from "./global";
import { valorDe } from "./catalogo-apoyo";
import { empresaConPortal, montarPortal, nuevoId, type Montaje } from "./portal-apoyo";

/**
 * Guardar, publicar y mirar el sitio de la empresa (0481) contra una base real: permiso y alcance total, validación, idempotencia, versión, dos personas a la vez,
 * auditoría en la misma transacción y aislamiento entre empresas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("el sitio de la empresa (0481)", () => {
  let c: Montaje;
  beforeAll(async () => {
    c = await montarPortal(base as BaseDePruebas);
  });
  afterAll(async () => {
    await c.cerrar();
  });

  const contenido = {
    encabezado: "Posada del Río",
    tituloDeSucursales: "Nuestras casas",
    texto: "Uno.\n\nDos.",
  };
  const sitios = (empresa: string) =>
    c.filas<{ titulo: string; texto: string; publicado: boolean; version: number }>(
      "select titulo, texto, publicado, version from sitio_de_empresa where empresa_id = $1",
      [empresa],
    );
  const alta = async () => {
    const m = await empresaConPortal(c);
    const id = nuevoId();
    const a = valorDe(await c.casos.guardarSitio(m.e.gerente, { ...contenido, id }));
    return { ...m, id, a };
  };

  it("S-1: guardarSitio con el mismo id dos veces deja UN sitio sin publicar y una entrada de auditoría; la segunda es yaExistia", async () => {
    const m = await alta();
    const b = valorDe(await c.casos.guardarSitio(m.e.gerente, { ...contenido, id: m.id }));
    expect(m.a).toMatchObject({ yaExistia: false, publicado: false, version: 1 });
    expect(b).toEqual({ ...m.a, yaExistia: true });
    expect(await sitios(m.e.empresa)).toHaveLength(1);
    expect(await c.auditoria(m.e.empresa, "SITIO_CREADO")).toHaveLength(1);
  });

  it.each([
    ["1000 letras", "a".repeat(1000), "a".repeat(1000)],
    ["1001 letras", "a".repeat(1001), "a".repeat(1001)],
    ["1500 letras", "a".repeat(1500), "a".repeat(1500)],
    ["1500 emojis", "🌲".repeat(1500), "🌲".repeat(1500)],
    [
      "1500 letras y renglones al final, como las manda el navegador",
      `${"a".repeat(1500)}${"\r\n".repeat(20)}`,
      "a".repeat(1500),
    ],
  ])(
    "por la entrada de la pantalla se guardan y se releen %s",
    async (_caso, escrito, esperado) => {
      const m = await empresaConPortal(c);
      const dependencias = {
        casosDeUso: () => c.casos,
        consultas: () => c.consultas,
        respuesta: { registrar: () => undefined },
      };
      const respuesta = await guardarElSitio(dependencias, m.e.gerente, {
        sitioId: nuevoId(),
        versionEsperada: null,
        encabezado: "Posada",
        texto: escrito,
      });
      expect(respuesta).toMatchObject({ ok: true });
      expect((await sitios(m.e.empresa))[0]?.texto).toBe(esperado);
    },
  );

  it("por la entrada de la pantalla, 1501 letras se rechazan diciendo cuántas son, sin guardar nada", async () => {
    const m = await empresaConPortal(c);
    const respuesta = await guardarElSitio(
      {
        casosDeUso: () => c.casos,
        consultas: () => c.consultas,
        respuesta: { registrar: () => undefined },
      },
      m.e.gerente,
      {
        sitioId: nuevoId(),
        versionEsperada: null,
        encabezado: "Posada",
        texto: "a".repeat(1501),
      },
    );
    expect(respuesta).toMatchObject({
      ok: false,
      error: {
        codigo: "CATALOGO_SITIO_TEXTO_LARGO",
        parametros: { letras: "1501", maximoDeLetras: "1500" },
      },
    });
    expect(await sitios(m.e.empresa)).toHaveLength(0);
  });

  it("S-2: editar deja el antes y el después en la auditoría, con quién, y sin la versión vigente se rechaza", async () => {
    const m = await alta();
    const cambio = { ...contenido, id: m.id, encabezado: "Otro nombre" };
    expect(await c.casos.guardarSitio(m.e.gerente, cambio)).toEqual({
      ok: false,
      error: "VERSION_DESACTUALIZADA",
    });
    valorDe(await c.casos.guardarSitio(m.e.gerente, { ...cambio, versionEsperada: 1 }));
    const [registro] = await c.auditoria(m.e.empresa, "SITIO_EDITADO");
    expect(registro).toMatchObject({
      actor_persona_id: m.e.personaDelGerente,
      antes: { encabezado: "Posada del Río", texto: "Uno.\n\nDos." },
      despues: { encabezado: "Otro nombre", publicado: false },
    });
  });

  it("S-3: dos altas a la vez dejan un sitio; dos ediciones con la misma versión, una gana y la otra recibe VERSION_DESACTUALIZADA", async () => {
    const m = await empresaConPortal(c);
    const id = nuevoId();
    const dobles = await Promise.all([
      c.casos.guardarSitio(m.e.gerente, { ...contenido, id }),
      c.casos.guardarSitio(m.e.gerente, { ...contenido, id }),
    ]);
    expect(dobles.map((r) => valorDe(r).yaExistia).sort()).toEqual([false, true]);
    expect(await c.auditoria(m.e.empresa, "SITIO_CREADO")).toHaveLength(1);
    const editar = (encabezado: string) =>
      c.casos.guardarSitio(m.e.gerente, { ...contenido, id, encabezado, versionEsperada: 1 });
    const r = await Promise.all([editar("Uno"), editar("Dos")]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.find((x) => !x.ok)).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
    expect(await sitios(m.e.empresa)).toHaveLength(1);
    expect(await c.auditoria(m.e.empresa, "SITIO_EDITADO")).toHaveLength(1);
  });

  it("S-4: publicarSitio dos veces cambia y audita una sola vez", async () => {
    const m = await alta();
    const publicar = () =>
      c.casos.publicarSitio(m.e.gerente, { publicado: true, versionEsperada: 1 });
    const dobles = await Promise.all([publicar(), publicar()]);
    expect(dobles.map((r) => valorDe(r).yaExistia).sort()).toEqual([false, true]);
    expect(await sitios(m.e.empresa)).toMatchObject([{ publicado: true, version: 2 }]);
    expect(await c.auditoria(m.e.empresa, "SITIO_PUBLICADO")).toHaveLength(1);
    expect(
      await c.casos.publicarSitio(m.e.gerente, { publicado: false, versionEsperada: 1 }),
    ).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
    valorDe(await c.casos.publicarSitio(m.e.gerente, { publicado: false, versionEsperada: 2 }));
    expect(await c.auditoria(m.e.empresa, "SITIO_DESPUBLICADO")).toHaveLength(1);
  });

  it("S-8: mostrarAlojamiento dos veces cambia y audita una sola vez", async () => {
    const m = await alta();
    const mostrar = () =>
      c.casos.mostrarAlojamiento(m.e.gerente, { mostrar: true, versionEsperada: 1 });
    const dobles = await Promise.all([mostrar(), mostrar()]);
    expect(dobles.map((r) => valorDe(r).yaExistia).sort()).toEqual([false, true]);
    expect(await c.auditoria(m.e.empresa, "SITIO_ALOJAMIENTO_MOSTRADO")).toHaveLength(1);
    const operador = await c.casos.mostrarAlojamiento(m.e.operador, {
      mostrar: false,
      versionEsperada: 2,
    });
    expect(operador.ok).toBe(false);
    valorDe(await c.casos.mostrarAlojamiento(m.e.gerente, { mostrar: false, versionEsperada: 2 }));
    expect(await c.auditoria(m.e.empresa, "SITIO_ALOJAMIENTO_OCULTADO")).toHaveLength(1);
  });

  it("S-5: el operador y quien no opera todas las sucursales no guardan ni publican; el operador sí lo ve", async () => {
    const m = await alta();
    for (const quien of [m.e.operador, m.e.administradorDeUnaSucursal]) {
      const guardado = await c.casos.guardarSitio(quien, {
        ...contenido,
        id: m.id,
        encabezado: "No",
        versionEsperada: 1,
      });
      const publicado = await c.casos.publicarSitio(quien, {
        publicado: true,
        versionEsperada: 1,
      });
      expect([guardado.ok, publicado.ok]).toEqual([false, false]);
    }
    expect(await sitios(m.e.empresa)).toMatchObject([
      { titulo: "Posada del Río", publicado: false, version: 1 },
    ]);
    expect(valorDe(await c.consultas.verSitio(m.e.operador))).toMatchObject({
      sitio: { id: m.id },
      host: null,
    });
  });

  it("S-6: una empresa no ve ni pisa el sitio de otra, tampoco con su id", async () => {
    const a = await alta();
    const b = await empresaConPortal(c);
    expect(valorDe(await c.consultas.verSitio(b.e.gerente))).toMatchObject({ sitio: null });
    expect(
      await c.casos.guardarSitio(b.e.gerente, { ...contenido, id: a.id, encabezado: "Ajeno" }),
    ).toEqual({ ok: false, error: "ID_REUTILIZADO" });
    expect(
      await c.casos.publicarSitio(b.e.gerente, { publicado: true, versionEsperada: 1 }),
    ).toEqual({ ok: false, error: "SITIO_SIN_GUARDAR" });
    expect(await sitios(a.e.empresa)).toMatchObject([{ titulo: "Posada del Río" }]);
    expect(await sitios(b.e.empresa)).toEqual([]);
  });

  it("S-7: lo inválido no escribe nada, y la base también lo rechaza", async () => {
    const m = await empresaConPortal(c);
    const probar = (cambio: Partial<typeof contenido>) =>
      c.casos.guardarSitio(m.e.gerente, { ...contenido, ...cambio, id: nuevoId() });
    expect(await probar({ encabezado: " " })).toEqual({
      ok: false,
      error: "ENCABEZADO_DEL_SITIO_INVALIDO",
    });
    expect(await probar({ texto: "<script>" })).toEqual({
      ok: false,
      error: "TEXTO_DEL_SITIO_INVALIDO",
    });
    expect(await sitios(m.e.empresa)).toEqual([]);
    for (const malo of ["<b>", "uno\n\n\ndos", "a".repeat(1501)]) {
      await expect(
        c.dueno.query(
          "insert into sitio_de_empresa (empresa_id, titulo, texto, creado_por) values ($1, 'x', $2, $3)",
          [m.e.empresa, malo, m.e.personaDelGerente],
        ),
      ).rejects.toMatchObject({ constraint: "sitio_de_empresa_texto_ck" });
    }
  });
});
