import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  grupoDeBase,
  montarCatalogo,
  opcionDeBase,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * La marca «aparece en la guía» del grupo (0127) contra una base real, por los casos de uso de verdad (guard, transacción, auditoría): marcar y desmarcar, la repetición
 * (mismo estado = yaEstaba, sin escribir ni auditar), la concurrencia (dos marcas a la vez con la misma versión), el aislamiento por empresa, el permiso, que un grupo de tamaño
 * o desactivado no se marca, que «Copiar de otro producto» lleva la marca y que editar las opciones no la pisa.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("marcar un grupo en la guía de la carta: casos de uso", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  beforeAll(async () => {
    if (base !== null) c = await montarCatalogo(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;
  const versionDeOpciones = async (producto: string) =>
    c.contar("select version_de_opciones as n from producto where id = $1", [producto]);
  const marca = async (grupo: string) =>
    (
      await c.dueno.query<{ m: boolean }>(
        "select aparece_en_la_guia as m from grupo_de_elecciones where id = $1",
        [grupo],
      )
    ).rows[0]?.m;
  /** Un producto con un grupo, armados con el dueño de la base (solo para montar el escenario). */
  const conGrupo = async (
    e: EscenarioDeCatalogo,
    clase: "VARIANTE" | "INCLUIDA" | "ADICIONAL" = "INCLUIDA",
    activo = true,
  ) => {
    const producto = await productoDeBase(c.dueno, e.empresa);
    const grupo = await grupoDeBase(c.dueno, e.empresa, producto, { clase, activo });
    return { producto, grupo };
  };
  const marcar = async (
    e: EscenarioDeCatalogo,
    g: { producto: string; grupo: string },
    enLaGuia: boolean,
    version?: number,
    quien: "gerente" | "operador" = "gerente",
  ) =>
    c.casos.marcarGrupoEnLaGuia(e[quien], {
      productoId: g.producto,
      grupoId: g.grupo,
      enLaGuia,
      versionDeOpcionesEsperada: version ?? (await versionDeOpciones(g.producto)),
    });

  it("nace sin la marca; marcar la pone, sube la versión de las opciones y audita; desmarcar la saca", async () => {
    const e = await c.escenario();
    const g = await conGrupo(e);
    expect(await marca(g.grupo)).toBe(false);
    const v = await versionDeOpciones(g.producto);
    expect(valorDe(await marcar(e, g, true))).toEqual({
      versionDeOpciones: v + 1,
      yaEstaba: false,
    });
    expect(await marca(g.grupo)).toBe(true);
    expect(await auditorias(e, "GRUPO_MARCADO_EN_LA_GUIA")).toBe(1);
    expect(valorDe(await marcar(e, g, false))).toEqual({
      versionDeOpciones: v + 2,
      yaEstaba: false,
    });
    expect(await marca(g.grupo)).toBe(false);
    expect(await auditorias(e, "GRUPO_SACADO_DE_LA_GUIA")).toBe(1);
  });

  it("marcar: poner dos veces el mismo estado es yaEstaba, sin escribir ni auditar la segunda aunque la versión esperada sea vieja", async () => {
    const e = await c.escenario();
    const g = await conGrupo(e, "ADICIONAL");
    const v = await versionDeOpciones(g.producto);
    valorDe(await marcar(e, g, true, v));
    const versionDelGrupo = await c.contar(
      "select version as n from grupo_de_elecciones where id = $1",
      [g.grupo],
    );
    const otra = valorDe(await marcar(e, g, true, v)); // la versión `v` ya quedó vieja
    expect(otra).toEqual({ versionDeOpciones: v + 1, yaEstaba: true });
    expect(await auditorias(e, "GRUPO_MARCADO_EN_LA_GUIA")).toBe(1);
    expect(await versionDeOpciones(g.producto)).toBe(v + 1);
    expect(
      await c.contar("select version as n from grupo_de_elecciones where id = $1", [g.grupo]),
    ).toBe(versionDelGrupo);
    // Desmarcar un grupo que nunca estuvo marcado también es yaEstaba.
    const limpio = await conGrupo(e);
    expect(valorDe(await marcar(e, limpio, false)).yaEstaba).toBe(true);
    expect(await auditorias(e, "GRUPO_SACADO_DE_LA_GUIA")).toBe(0);
  });

  it("una versión de las opciones vieja es OPCIONES_DESACTUALIZADAS y no escribe nada", async () => {
    const e = await c.escenario();
    const g = await conGrupo(e);
    const v = await versionDeOpciones(g.producto);
    expect(await marcar(e, g, true, v + 5)).toEqual({
      ok: false,
      error: "OPCIONES_DESACTUALIZADAS",
    });
    expect(await marca(g.grupo)).toBe(false);
    expect(await auditorias(e, "GRUPO_MARCADO_EN_LA_GUIA")).toBe(0);
  });

  it("dos marcas a la vez con la misma versión: una gana, la otra es OPCIONES_DESACTUALIZADAS o yaEstaba; queda una auditoría", async () => {
    const e = await c.escenario();
    const g = await conGrupo(e);
    const v = await versionDeOpciones(g.producto);
    const resultados = await Promise.all([marcar(e, g, true, v), marcar(e, g, true, v)]);
    const buenos = resultados.filter((r) => r.ok);
    expect(buenos).toHaveLength(2 - resultados.filter((r) => !r.ok).length);
    // Quien llega segundo encuentra el estado ya puesto (yaEstaba) o la versión vieja: nunca dos escrituras.
    expect(resultados.filter((r) => r.ok && !r.valor.yaEstaba)).toHaveLength(1);
    expect(await auditorias(e, "GRUPO_MARCADO_EN_LA_GUIA")).toBe(1);
    expect(await marca(g.grupo)).toBe(true);
    expect(await versionDeOpciones(g.producto)).toBe(v + 1);
  });

  it("dos cambios opuestos a la vez con la misma versión: uno solo se aplica", async () => {
    const e = await c.escenario();
    const g = await conGrupo(e);
    const v = await versionDeOpciones(g.producto);
    valorDe(await marcar(e, g, true, v));
    const v2 = await versionDeOpciones(g.producto);
    const resultados = await Promise.all([marcar(e, g, false, v2), marcar(e, g, true, v2)]);
    // «true» ya estaba (yaEstaba); «false» se aplica o queda desactualizado según el orden: nunca dos versiones nuevas.
    expect(await versionDeOpciones(g.producto)).toBeLessThanOrEqual(v2 + 1);
    expect(resultados.filter((r) => r.ok && !r.valor.yaEstaba).length).toBeLessThanOrEqual(1);
  });

  it("un grupo de tamaño no se marca, ni uno desactivado; sacarlo siempre se puede", async () => {
    const e = await c.escenario();
    const tamano = await conGrupo(e, "VARIANTE");
    expect(await marcar(e, tamano, true)).toEqual({
      ok: false,
      error: "GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA",
    });
    expect(await marca(tamano.grupo)).toBe(false);
    const apagado = await conGrupo(e, "INCLUIDA", false);
    expect(await marcar(e, apagado, true)).toEqual({ ok: false, error: "GRUPO_INACTIVO" });
    expect(valorDe(await marcar(e, apagado, false)).yaEstaba).toBe(true);
    expect(await auditorias(e, "GRUPO_MARCADO_EN_LA_GUIA")).toBe(0);
    // Un grupo marcado que después se desactiva se puede sacar de la guía.
    const g = await conGrupo(e);
    valorDe(await marcar(e, g, true));
    await c.dueno.query("update grupo_de_elecciones set activo = false where id = $1", [g.grupo]);
    expect(valorDe(await marcar(e, g, false)).yaEstaba).toBe(false);
    expect(await marca(g.grupo)).toBe(false);
  });

  it("el operador no puede; otra empresa no ve ni marca el grupo; ids que no existen o mal escritos se rechazan", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const g = await conGrupo(e);
    expect(await marcar(e, g, true, undefined, "operador")).toMatchObject({ ok: false });
    expect(await marca(g.grupo)).toBe(false);
    expect(
      await c.casos.marcarGrupoEnLaGuia(otra.gerente, {
        productoId: g.producto,
        grupoId: g.grupo,
        enLaGuia: true,
        versionDeOpcionesEsperada: await versionDeOpciones(g.producto),
      }),
    ).toEqual({ ok: false, error: "PRODUCTO_NO_ENCONTRADO" });
    expect(await marca(g.grupo)).toBe(false);
    // Un grupo de OTRO producto de la misma empresa no se marca por el producto equivocado.
    const otroProducto = await productoDeBase(c.dueno, e.empresa);
    expect(
      await c.casos.marcarGrupoEnLaGuia(e.gerente, {
        productoId: otroProducto,
        grupoId: g.grupo,
        enLaGuia: true,
        versionDeOpcionesEsperada: await versionDeOpciones(otroProducto),
      }),
    ).toEqual({ ok: false, error: "GRUPO_NO_ENCONTRADO" });
    expect(
      await c.casos.marcarGrupoEnLaGuia(e.gerente, {
        productoId: g.producto,
        grupoId: randomUUID(),
        enLaGuia: true,
        versionDeOpcionesEsperada: await versionDeOpciones(g.producto),
      }),
    ).toEqual({ ok: false, error: "GRUPO_NO_ENCONTRADO" });
    expect(
      await c.casos.marcarGrupoEnLaGuia(e.gerente, {
        productoId: g.producto,
        grupoId: "no-es-uuid",
        enLaGuia: true,
        versionDeOpcionesEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(
      await c.casos.marcarGrupoEnLaGuia(e.gerente, {
        productoId: g.producto,
        grupoId: g.grupo,
        enLaGuia: "si" as unknown as boolean,
        versionDeOpcionesEsperada: 1,
      }),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(await auditorias(e, "GRUPO_MARCADO_EN_LA_GUIA")).toBe(0);
  });

  it("editar las opciones del producto NO pisa la marca del grupo", async () => {
    const e = await c.escenario();
    const producto = await productoDeBase(c.dueno, e.empresa);
    const grupo = await grupoDeBase(c.dueno, e.empresa, producto, {
      clase: "INCLUIDA",
      nombre: "Salsa",
      seMuestraEnCarta: true,
    });
    const rosa = await opcionDeBase(c.dueno, e.empresa, producto, grupo, { nombre: "Rosa" });
    valorDe(await marcar(e, { producto, grupo }, true));
    // El conjunto final que arma la pantalla no trae la marca: guardarlo igual (aun cambiando el orden del grupo) no la toca.
    valorDe(
      await c.casos.editarOpciones(e.gerente, {
        productoId: producto,
        versionDeOpcionesEsperada: await versionDeOpciones(producto),
        grupos: [
          {
            id: grupo,
            clase: "INCLUIDA",
            nombre: "Salsa",
            esObligatorio: true,
            admiteVarias: false,
            seMuestraEnCarta: true,
            orden: 7,
            activo: true,
            opciones: [{ id: rosa.opcion, nombre: "Rosa", recargo: "0", orden: 0, activa: true }],
          },
        ],
      }),
    );
    expect(
      await c.contar("select orden as n from grupo_de_elecciones where id = $1", [grupo]),
    ).toBe(7);
    expect(await marca(grupo)).toBe(true);
  });

  it("«Copiar de otro producto» lleva la marca SOLO de los grupos que la tenían, jamás la de un tamaño, y la auditoría de la copia la registra", async () => {
    const e = await c.escenario();
    const origen = await productoDeBase(c.dueno, e.empresa);
    const marcado = await grupoDeBase(c.dueno, e.empresa, origen, {
      clase: "INCLUIDA",
      nombre: "Salsa",
    });
    const extras = await grupoDeBase(c.dueno, e.empresa, origen, {
      clase: "ADICIONAL",
      nombre: "Extras",
    });
    const tamano = await grupoDeBase(c.dueno, e.empresa, origen, {
      clase: "VARIANTE",
      nombre: "Tamaño",
    });
    await opcionDeBase(c.dueno, e.empresa, origen, marcado, { nombre: "Rosa" });
    await opcionDeBase(c.dueno, e.empresa, origen, extras, { nombre: "Huevo" });
    await opcionDeBase(c.dueno, e.empresa, origen, tamano, { nombre: "Grande" });
    valorDe(await marcar(e, { producto: origen, grupo: marcado }, true));
    expect(await marcar(e, { producto: origen, grupo: tamano }, true)).toMatchObject({ ok: false });
    const destino = await productoDeBase(c.dueno, e.empresa);
    valorDe(
      await c.casos.copiarOpciones(e.gerente, {
        copiaId: randomUUID(),
        productoOrigenId: origen,
        productoDestinoId: destino,
        versionDeOpcionesEsperada: await versionDeOpciones(destino),
      }),
    );
    const { rows } = await c.dueno.query<{ nombre: string; clase: string; m: boolean }>(
      "select nombre, clase, aparece_en_la_guia as m from grupo_de_elecciones where producto_id = $1 order by nombre",
      [destino],
    );
    expect(rows.map((r) => [r.nombre, r.m])).toEqual([
      ["Extras", false],
      ["Salsa", true],
      ["Tamaño", false],
    ]);
    expect(rows.every((r) => r.clase !== "VARIANTE" || !r.m)).toBe(true);
    // La auditoría de la copia dice cuántos grupos viajaron con la marca.
    const copias = (await c.auditoria(e.empresa, "OPCIONES_COPIADAS")) as unknown as {
      entidad_id: string;
      despues: { gruposEnLaGuia: number };
    }[];
    expect(
      copias.filter((x) => x.entidad_id === destino).map((x) => x.despues.gruposEnLaGuia),
    ).toEqual([1]);
  });
});
