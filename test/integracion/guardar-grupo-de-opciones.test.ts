import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type {
  EntradaDeGuardarGrupoDeOpciones,
  OpcionesParaLaPantalla,
} from "../../src/modulos/catalogo/publico";
import {
  grupoDeBase,
  montarCatalogo,
  opcionDeBase,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * «Guardar» del grupo de opciones (contrato de `guardar-grupo-de-opciones-contrato.ts`) contra una base real, por el caso de uso de verdad: el grupo, sus opciones, la marca de la guía y la
 * descripción compartida de cada opción en UNA transacción. Los críticos: todo o nada (un error en la fila 2 no deja nada de la fila 1), la repetición (mismo pedido = yaEstaba, sin escribir ni
 * auditar), la concurrencia (dos «Guardar» a la vez), el candado de versión (de las opciones y de la ficha compartida), el aislamiento por empresa y el permiso.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("guardar el grupo de opciones: caso de uso atómico", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  beforeAll(async () => {
    if (base !== null) c = await montarCatalogo(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;
  const fichas = (e: EscenarioDeCatalogo) =>
    c.contar("select count(*) as n from ficha_de_opcion where empresa_id = $1", [e.empresa]);
  const marca = async (grupo: string) =>
    (
      await c.dueno.query<{ m: boolean }>(
        "select aparece_en_la_guia as m from grupo_de_elecciones where id = $1",
        [grupo],
      )
    ).rows[0]?.m;
  const versionDeOpciones = (producto: string) =>
    c.contar("select version_de_opciones as n from producto where id = $1", [producto]);
  const lectura = async (
    e: EscenarioDeCatalogo,
    producto: string,
  ): Promise<OpcionesParaLaPantalla> =>
    valorDe(await c.consultas.opcionesParaLaPantalla(e.gerente, { productoId: producto }));

  /** Un plato con un grupo «Salsa» de dos opciones (armados con el dueño de la base, solo para montar el escenario). */
  const plato = async (e: EscenarioDeCatalogo, nombres: string[] = ["Rosa", "Fileto"]) => {
    const producto = await productoDeBase(c.dueno, e.empresa);
    const grupo = await grupoDeBase(c.dueno, e.empresa, producto, {
      clase: "INCLUIDA",
      nombre: "Salsa",
    });
    const opciones: string[] = [];
    for (const [i, nombre] of nombres.entries())
      opciones.push(
        (await opcionDeBase(c.dueno, e.empresa, producto, grupo, { nombre, orden: i })).opcion,
      );
    return { producto, grupo, opciones };
  };
  /** El pedido que haría la pantalla: lo que leyó, con los cambios que se le pidan. */
  const pedido = async (
    e: EscenarioDeCatalogo,
    p: { producto: string; grupo: string },
    cambios: Partial<EntradaDeGuardarGrupoDeOpciones> = {},
    porFila: (
      clave: string,
      i: number,
    ) => Partial<EntradaDeGuardarGrupoDeOpciones["opciones"][number]> = () => ({}),
  ): Promise<EntradaDeGuardarGrupoDeOpciones> => {
    const l = await lectura(e, p.producto);
    const g = l.grupos.find((x) => x.id === p.grupo);
    if (g === undefined) throw new Error("el grupo no está en la lectura");
    return {
      productoId: p.producto,
      grupoId: p.grupo,
      versionDeOpcionesEsperada: l.versionDeOpciones,
      nombre: g.nombre,
      esObligatorio: g.esObligatorio,
      admiteVarias: g.admiteVarias,
      seMuestraEnCarta: g.seMuestraEnCarta,
      apareceEnLaGuia: g.apareceEnLaGuia,
      opciones: g.opciones.map((o, i) => ({
        id: o.id,
        clave: o.id,
        nombre: o.nombre,
        recargo: o.recargo,
        activa: o.activa,
        descripcion: o.ficha?.descripcion ?? null,
        fichaVersion: o.ficha?.version ?? null,
        fichaActiva: o.ficha?.activa ?? null,
        ...porFila(o.id, i),
      })),
      ...cambios,
    };
  };
  const guardar = (
    e: EscenarioDeCatalogo,
    entrada: EntradaDeGuardarGrupoDeOpciones,
    quien: "gerente" | "operador" = "gerente",
  ) => c.casos.guardarGrupoDeOpciones(e[quien], entrada);

  it("guarda la marca de la guía y la descripción de cada opción en una sola vez: crea y vincula las fichas, sube la versión una vez y audita", async () => {
    const e = await c.escenario();
    const p = await plato(e);
    const v = await versionDeOpciones(p.producto);
    const entrada = await pedido(e, p, { apareceEnLaGuia: true }, (_, i) => ({
      descripcion: i === 0 ? "Tomate y crema" : "Tomate natural",
    }));
    expect(valorDe(await guardar(e, entrada))).toEqual({
      versionDeOpciones: v + 1,
      yaEstaba: false,
    });
    expect(await marca(p.grupo)).toBe(true);
    expect(await fichas(e)).toBe(2);
    const l = await lectura(e, p.producto);
    expect(l.versionDeOpciones).toBe(v + 1);
    const g = l.grupos[0];
    expect(g?.apareceEnLaGuia).toBe(true);
    expect(
      g?.opciones.map((o) => [o.nombre, o.ficha?.descripcion, o.ficha?.usos, o.llevaReceta]),
    ).toEqual([
      ["Rosa", "Tomate y crema", 1, false],
      ["Fileto", "Tomate natural", 1, false],
    ]);
    expect(await auditorias(e, "FICHA_DE_OPCION_CREADA")).toBe(2);
    expect(await auditorias(e, "OPCION_VINCULADA_A_FICHA")).toBe(2);
    expect(await auditorias(e, "GRUPO_MARCADO_EN_LA_GUIA")).toBe(1);
  });

  it("guardar: repetir el mismo pedido es yaEstaba, sin escribir ni auditar la segunda aunque la versión esperada sea vieja", async () => {
    const e = await c.escenario();
    const p = await plato(e);
    const entrada = await pedido(e, p, { apareceEnLaGuia: true }, (_, i) => ({
      descripcion: `Salsa número ${i}`,
    }));
    const primera = valorDe(await guardar(e, entrada));
    expect(primera.yaEstaba).toBe(false);
    const segunda = valorDe(await guardar(e, entrada)); // la versión esperada de `entrada` ya quedó vieja
    expect(segunda).toEqual({ versionDeOpciones: primera.versionDeOpciones, yaEstaba: true });
    expect(await fichas(e)).toBe(2);
    expect(await auditorias(e, "FICHA_DE_OPCION_CREADA")).toBe(2);
    expect(await auditorias(e, "GRUPO_MARCADO_EN_LA_GUIA")).toBe(1);
    expect(await versionDeOpciones(p.producto)).toBe(primera.versionDeOpciones);
  });

  it("la misma descripción en otro plato es UNA ficha compartida: la lectura la ofrece, «Guardar» la une y reescribirla se ve en los dos", async () => {
    const e = await c.escenario();
    const a = await plato(e, ["Rosa"]);
    const b = await plato(e, ["Rosa"]);
    valorDe(await guardar(e, await pedido(e, a, {}, () => ({ descripcion: "Tomate y crema" }))));
    // En el plato B la opción no está vinculada, pero la lectura ya trae la ficha compartida (con «se usa en 2»).
    const enB = (await lectura(e, b.producto)).grupos[0]?.opciones[0]?.ficha;
    expect(enB).toMatchObject({ descripcion: "Tomate y crema", usos: 2 });
    valorDe(await guardar(e, await pedido(e, b)));
    expect(await fichas(e)).toBe(1);
    expect(
      await c.contar(
        "select count(*) as n from opcion where ficha_id is not null and empresa_id = $1",
        [e.empresa],
      ),
    ).toBe(2);
    // Reescribir desde B cambia lo que ve A.
    valorDe(
      await guardar(e, await pedido(e, b, {}, () => ({ descripcion: "Tomate, crema y coñac" }))),
    );
    expect((await lectura(e, a.producto)).grupos[0]?.opciones[0]?.ficha).toMatchObject({
      descripcion: "Tomate, crema y coñac",
      usos: 2,
    });
  });

  it("TODO O NADA: un error en la segunda fila no deja nada de la primera, ni la marca ni los cambios del grupo", async () => {
    const e = await c.escenario();
    const p = await plato(e);
    const v = await versionDeOpciones(p.producto);
    const entrada = await pedido(
      e,
      p,
      { apareceEnLaGuia: true, nombre: "Salsas nuevas" },
      (clave, i) => ({
        descripcion: i === 0 ? "Esta sí es válida" : "a".repeat(121),
        clave: `fila-${i}`,
        id: clave,
      }),
    );
    expect(await guardar(e, entrada)).toEqual({
      ok: false,
      error: { codigo: "DESCRIPCION_DE_OPCION_INVALIDA", opcion: "fila-1" },
    });
    expect(await fichas(e)).toBe(0);
    expect(await marca(p.grupo)).toBe(false);
    expect(await versionDeOpciones(p.producto)).toBe(v);
    expect(
      await c.contar(
        "select count(*) as n from grupo_de_elecciones where nombre = 'Salsas nuevas'",
      ),
    ).toBe(0);
    expect(await auditorias(e, "FICHA_DE_OPCION_CREADA")).toBe(0);
  });

  it("con la versión de las opciones vieja y algo para cambiar: OPCIONES_DESACTUALIZADAS y no se escribe nada", async () => {
    const e = await c.escenario();
    const p = await plato(e);
    const entrada = await pedido(e, p, { apareceEnLaGuia: true }, () => ({ descripcion: "Algo" }));
    // Otra persona cambia el grupo antes.
    valorDe(
      await c.casos.marcarGrupoEnLaGuia(e.gerente, {
        productoId: p.producto,
        grupoId: p.grupo,
        enLaGuia: true,
        versionDeOpcionesEsperada: entrada.versionDeOpcionesEsperada,
      }),
    );
    const antes = await versionDeOpciones(p.producto);
    expect(await guardar(e, entrada)).toEqual({
      ok: false,
      error: { codigo: "OPCIONES_DESACTUALIZADAS" },
    });
    expect(await fichas(e)).toBe(0);
    expect(await versionDeOpciones(p.producto)).toBe(antes);
  });

  it("la ficha compartida cambió desde otro plato: VERSION_DESACTUALIZADA en esa fila y nada se escribe", async () => {
    const e = await c.escenario();
    const a = await plato(e, ["Rosa"]);
    const b = await plato(e, ["Rosa"]);
    valorDe(await guardar(e, await pedido(e, a, {}, () => ({ descripcion: "Texto original" }))));
    const abiertoEnB = await pedido(e, b, {}, () => ({ descripcion: "Mi cambio en B" })); // leyó la ficha en versión 1
    // Mientras B tenía el grupo abierto, alguien reescribe la ficha desde A.
    valorDe(
      await guardar(e, await pedido(e, a, {}, () => ({ descripcion: "Texto de otra persona" }))),
    );
    const vB = await versionDeOpciones(b.producto);
    expect(await guardar(e, abiertoEnB)).toMatchObject({
      ok: false,
      error: { codigo: "VERSION_DESACTUALIZADA" },
    });
    expect((await lectura(e, a.producto)).grupos[0]?.opciones[0]?.ficha?.descripcion).toBe(
      "Texto de otra persona",
    );
    expect(await versionDeOpciones(b.producto)).toBe(vB);
  });

  it("dos «Guardar» idénticos a la vez: uno escribe, el otro encuentra el estado puesto; quedan 2 fichas y una sola marca auditada", async () => {
    const e = await c.escenario();
    const p = await plato(e);
    const entrada = await pedido(e, p, { apareceEnLaGuia: true }, (_, i) => ({
      descripcion: `Concurrente ${i}`,
    }));
    const resultados = await Promise.all([guardar(e, entrada), guardar(e, entrada)]);
    const buenos = resultados.filter((r) => r.ok);
    expect(buenos.length).toBeGreaterThanOrEqual(1);
    expect(buenos.filter((r) => r.ok && !r.valor.yaEstaba)).toHaveLength(1);
    for (const r of resultados.filter((x) => !x.ok))
      expect(["OPCIONES_DESACTUALIZADAS", "FICHA_DE_OPCION_DUPLICADA"]).toContain(
        r.ok ? "" : r.error.codigo,
      );
    expect(await fichas(e)).toBe(2);
    expect(await auditorias(e, "GRUPO_MARCADO_EN_LA_GUIA")).toBe(1);
    expect(await marca(p.grupo)).toBe(true);
  });

  it("dos «Guardar» DISTINTOS a la vez con la misma versión: uno solo se aplica y el estado final es el de uno de los dos, nunca una mezcla", async () => {
    const e = await c.escenario();
    const p = await plato(e);
    const a = await pedido(e, p, { apareceEnLaGuia: true }, () => ({ descripcion: "Texto A" }));
    const b = await pedido(e, p, { apareceEnLaGuia: false }, () => ({ descripcion: "Texto B" }));
    const resultados = await Promise.all([guardar(e, a), guardar(e, b)]);
    expect(resultados.filter((r) => r.ok && !r.valor.yaEstaba).length).toBeLessThanOrEqual(1);
    const l = await lectura(e, p.producto);
    const textos = l.grupos[0]?.opciones.map((o) => o.ficha?.descripcion) ?? [];
    const guia = l.grupos[0]?.apareceEnLaGuia;
    const esA = guia === true && textos.every((t) => t === "Texto A");
    const esB = guia === false && textos.every((t) => t === "Texto B");
    expect(esA || esB).toBe(true);
  });

  it("vaciar la descripción desvincula esa opción (la ficha queda); fichaActiva=false la desactiva sin desvincular", async () => {
    const e = await c.escenario();
    const p = await plato(e, ["Rosa", "Fileto"]);
    valorDe(await guardar(e, await pedido(e, p, {}, (_, i) => ({ descripcion: `Texto ${i}` }))));
    const l = await lectura(e, p.producto);
    const [rosa, fileto] = l.grupos[0]?.opciones ?? [];
    valorDe(
      await guardar(
        e,
        await pedido(e, p, {}, (clave) => ({
          descripcion: clave === rosa?.id ? "" : "Texto 1",
          fichaActiva: clave === fileto?.id ? false : true,
        })),
      ),
    );
    // Vaciar la descripción SACA el vínculo de esa opción (la ficha no se borra: sigue siendo la de «Rosa» de la empresa). La lectura la sigue ofreciendo por grupo y nombre,
    // así que un próximo «Guardar» con el texto la une de nuevo: «sin vínculo» no es lo mismo que «sin ficha posible».
    expect(
      await c.contar("select count(*) as n from opcion where id = $1 and ficha_id is null", [
        rosa?.id ?? "",
      ]),
    ).toBe(1);
    const despues = (await lectura(e, p.producto)).grupos[0]?.opciones ?? [];
    expect(despues.find((o) => o.id === fileto?.id)?.ficha).toMatchObject({ activa: false });
    expect(await fichas(e)).toBe(2); // ninguna se borró
  });

  it("un grupo de tamaño no admite guía ni descripciones", async () => {
    const e = await c.escenario();
    const producto = await productoDeBase(c.dueno, e.empresa);
    const grupo = await grupoDeBase(c.dueno, e.empresa, producto, {
      clase: "VARIANTE",
      nombre: "Medida",
    });
    const o = await opcionDeBase(c.dueno, e.empresa, producto, grupo, { nombre: "Chica" });
    const base_ = await pedido(e, { producto, grupo });
    expect(await guardar(e, { ...base_, apareceEnLaGuia: true })).toEqual({
      ok: false,
      error: { codigo: "GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA" },
    });
    expect(
      await guardar(e, {
        ...base_,
        opciones: base_.opciones.map((x) => ({ ...x, clave: "fila-1", descripcion: "No va" })),
      }),
    ).toEqual({ ok: false, error: { codigo: "DESCRIPCION_EN_GRUPO_DE_TAMANO", opcion: "fila-1" } });
    expect(o.opcion).toBeDefined();
    expect(await fichas(e)).toBe(0);
  });

  it("el operador no puede; otra empresa no ve el plato; ids o forma inválidos se rechazan", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const p = await plato(e);
    const entrada = await pedido(e, p, { apareceEnLaGuia: true }, () => ({
      descripcion: "No debería",
    }));
    expect(await guardar(e, entrada, "operador")).toMatchObject({ ok: false });
    expect(await guardar(otra, entrada)).toEqual({
      ok: false,
      error: { codigo: "PRODUCTO_NO_ENCONTRADO" },
    });
    expect(await guardar(e, { ...entrada, grupoId: randomUUID() })).toEqual({
      ok: false,
      error: { codigo: "GRUPO_NO_ENCONTRADO" },
    });
    expect(await guardar(e, { ...entrada, productoId: "no-es-uuid" })).toEqual({
      ok: false,
      error: { codigo: "IDENTIFICADOR_INVALIDO" },
    });
    const repetida = entrada.opciones[0];
    expect(
      await guardar(e, {
        ...entrada,
        opciones: repetida === undefined ? [] : [repetida, repetida],
      }),
    ).toEqual({ ok: false, error: { codigo: "IDENTIFICADOR_INVALIDO" } });
    expect(await fichas(e)).toBe(0);
    expect(await marca(p.grupo)).toBe(false);
  });

  describe("ALTA de un grupo nuevo (con `clase` y un `grupoId` que genera quien llama)", () => {
    const alta = (
      producto: string,
      version: number,
      extra: Partial<EntradaDeGuardarGrupoDeOpciones> = {},
    ): EntradaDeGuardarGrupoDeOpciones => ({
      productoId: producto,
      grupoId: randomUUID(),
      clase: "INCLUIDA",
      versionDeOpcionesEsperada: version,
      nombre: "Guarnición",
      esObligatorio: true,
      admiteVarias: false,
      seMuestraEnCarta: false,
      apareceEnLaGuia: true,
      opciones: ["Puré", "Papas fritas"].map((nombre, i) => ({
        id: randomUUID(),
        clave: `fila-${i}`,
        nombre,
        recargo: "0",
        activa: true,
        descripcion: `Descripción de ${nombre}`,
        fichaVersion: null,
        fichaActiva: null,
      })),
      ...extra,
    });
    const gruposDe = (producto: string) =>
      c.contar("select count(*) as n from grupo_de_elecciones where producto_id = $1", [producto]);

    it("crea el grupo, sus opciones, la marca de la guía y las fichas en una sola transacción; repetir el alta es yaEstaba", async () => {
      const e = await c.escenario();
      const producto = await productoDeBase(c.dueno, e.empresa);
      const v = await versionDeOpciones(producto);
      const entrada = alta(producto, v);
      const primera = valorDe(await guardar(e, entrada));
      expect(primera.yaEstaba).toBe(false);
      expect(await gruposDe(producto)).toBe(1);
      expect(await marca(entrada.grupoId)).toBe(true);
      expect(await fichas(e)).toBe(2);
      const l = await lectura(e, producto);
      expect(l.grupos[0]).toMatchObject({
        id: entrada.grupoId,
        clase: "INCLUIDA",
        apareceEnLaGuia: true,
      });
      expect(l.grupos[0]?.opciones.map((o) => [o.nombre, o.ficha?.descripcion])).toEqual([
        ["Puré", "Descripción de Puré"],
        ["Papas fritas", "Descripción de Papas fritas"],
      ]);
      // El mismo alta, con la versión que ya quedó vieja: nada se duplica ni se audita de nuevo.
      const auditoriasAntes = await auditorias(e, "FICHA_DE_OPCION_CREADA");
      expect(valorDe(await guardar(e, entrada))).toEqual({
        versionDeOpciones: primera.versionDeOpciones,
        yaEstaba: true,
      });
      expect(await gruposDe(producto)).toBe(1);
      expect(await fichas(e)).toBe(2);
      expect(await auditorias(e, "FICHA_DE_OPCION_CREADA")).toBe(auditoriasAntes);
    });

    it("dos altas simultáneas con el MISMO grupoId dejan un solo grupo y las fichas una vez", async () => {
      const e = await c.escenario();
      const producto = await productoDeBase(c.dueno, e.empresa);
      const entrada = alta(producto, await versionDeOpciones(producto));
      const resultados = await Promise.all([guardar(e, entrada), guardar(e, entrada)]);
      expect(resultados.filter((r) => r.ok && !r.valor.yaEstaba)).toHaveLength(1);
      for (const r of resultados.filter((x) => !x.ok))
        expect([
          "OPCIONES_DESACTUALIZADAS",
          "ID_REUTILIZADO",
          "FICHA_DE_OPCION_DUPLICADA",
        ]).toContain(r.ok ? "" : r.error.codigo);
      expect(await gruposDe(producto)).toBe(1);
      expect(await fichas(e)).toBe(2);
    });

    it("TODO O NADA: un error en la segunda fila no deja ni el grupo, ni sus opciones, ni la primera ficha", async () => {
      const e = await c.escenario();
      const producto = await productoDeBase(c.dueno, e.empresa);
      const v = await versionDeOpciones(producto);
      const base_ = alta(producto, v);
      const entrada = alta(producto, v, {
        opciones: base_.opciones.map((o, i) => ({
          ...o,
          descripcion: i === 0 ? "Válida" : "a".repeat(121),
        })),
      });
      expect(await guardar(e, entrada)).toEqual({
        ok: false,
        error: { codigo: "DESCRIPCION_DE_OPCION_INVALIDA", opcion: "fila-1" },
      });
      expect(await gruposDe(producto)).toBe(0);
      expect(await fichas(e)).toBe(0);
      expect(await versionDeOpciones(producto)).toBe(v);
    });

    it("la clase solo vale en el alta: la variante de tamaño no se crea por acá, ni se cambia la clase de un grupo que existe; un nombre repetido es GRUPO_DUPLICADO", async () => {
      const e = await c.escenario();
      const producto = await productoDeBase(c.dueno, e.empresa);
      const v = await versionDeOpciones(producto);
      expect(
        await guardar(e, alta(producto, v, { clase: "VARIANTE" as unknown as "INCLUIDA" })),
      ).toEqual({ ok: false, error: { codigo: "CLASE_DE_GRUPO_INVALIDA" } });
      const creada = alta(producto, v);
      valorDe(await guardar(e, creada));
      const v2 = await versionDeOpciones(producto);
      expect(
        await guardar(e, { ...creada, clase: "ADICIONAL", versionDeOpcionesEsperada: v2 }),
      ).toEqual({
        ok: false,
        error: { codigo: "CLASE_DE_GRUPO_INVALIDA" },
      });
      expect(await guardar(e, alta(producto, v2))).toEqual({
        ok: false,
        error: { codigo: "GRUPO_DUPLICADO" },
      });
      expect(await gruposDe(producto)).toBe(1);
    });

    it("con la versión de las opciones vieja, un alta es OPCIONES_DESACTUALIZADAS y no crea nada; el operador no puede dar de alta", async () => {
      const e = await c.escenario();
      const producto = await productoDeBase(c.dueno, e.empresa);
      const v = await versionDeOpciones(producto);
      const entrada = alta(producto, v + 3);
      expect(await guardar(e, entrada)).toEqual({
        ok: false,
        error: { codigo: "OPCIONES_DESACTUALIZADAS" },
      });
      expect(await guardar(e, alta(producto, v), "operador")).toMatchObject({ ok: false });
      expect(await gruposDe(producto)).toBe(0);
      expect(await fichas(e)).toBe(0);
    });
  });
});
