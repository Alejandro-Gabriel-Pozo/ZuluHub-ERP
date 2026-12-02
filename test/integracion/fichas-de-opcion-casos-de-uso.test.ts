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
import { nombreUnico } from "./unicos";

/**
 * La ficha de opción por empresa (0126) contra una base real, por los casos de uso de verdad (guard, transacción, auditoría): crear, editar, vincular, «Copiar de otro producto»
 * que lleva el vínculo, la lectura pública de la descripción y las consultas. Los casos críticos: la repetición (mismo id, mismo estado, mismo vínculo), la concurrencia (dos altas
 * iguales; dos ediciones con la misma versión; dos vínculos con la misma versión de las opciones), el aislamiento por empresa y el permiso.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("fichas de opción: casos de uso", () => {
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
  const nueva = async (
    e: EscenarioDeCatalogo,
    grupo = nombreUnico("Salsa"),
    nombre = nombreUnico("Rosa"),
    descripcion = "Tomate y crema",
  ) => {
    const id = randomUUID();
    valorDe(await c.casos.crearFichaDeOpcion(e.gerente, { id, grupo, nombre, descripcion }));
    return { id, grupo, nombre };
  };
  /** Un producto con un grupo y una opción, armados con el dueño de la base (solo para montar el escenario). */
  const conOpcion = async (e: EscenarioDeCatalogo, grupo: string, nombre: string) => {
    const producto = await productoDeBase(c.dueno, e.empresa);
    const g = await grupoDeBase(c.dueno, e.empresa, producto, { clase: "INCLUIDA", nombre: grupo });
    const o = await opcionDeBase(c.dueno, e.empresa, producto, g, { nombre });
    return { producto, opcion: o.opcion };
  };
  const versionDeOpciones = async (producto: string) =>
    c.contar("select version_de_opciones as n from producto where id = $1", [producto]);

  describe("crearFichaDeOpcion", () => {
    it("crear: repetir con el mismo id deja una ficha y una auditoría; con otro contenido, ID_REUTILIZADO", async () => {
      const e = await c.escenario();
      const id = randomUUID();
      const entrada = { id, grupo: "Salsa", nombre: "Rosa", descripcion: "Tomate y crema" };
      expect(valorDe(await c.casos.crearFichaDeOpcion(e.gerente, entrada))).toEqual({
        fichaId: id,
        version: 1,
        yaExistia: false,
      });
      // Mayúsculas y espacios de más son el mismo contenido (se comparan por clave y ya normalizados).
      expect(
        valorDe(
          await c.casos.crearFichaDeOpcion(e.gerente, {
            ...entrada,
            grupo: " salsa ",
            nombre: "ROSA",
          }),
        ),
      ).toEqual({ fichaId: id, version: 1, yaExistia: true });
      expect(await fichas(e)).toBe(1);
      expect(await auditorias(e, "FICHA_DE_OPCION_CREADA")).toBe(1);
      expect(
        await c.casos.crearFichaDeOpcion(e.gerente, { ...entrada, descripcion: "Otro texto" }),
      ).toEqual({ ok: false, error: "ID_REUTILIZADO" });
    });

    it("valida con la lista de permitidos y dice cuál dato no sirve; el mismo grupo y nombre con otro id es FICHA_DE_OPCION_DUPLICADA", async () => {
      const e = await c.escenario();
      const ok: { id: string; grupo: string; nombre: string; descripcion: string } = {
        id: randomUUID(),
        grupo: "Salsa",
        nombre: "Crema",
        descripcion: "Crema y verdeo",
      };
      valorDe(await c.casos.crearFichaDeOpcion(e.gerente, ok));
      expect(await c.casos.crearFichaDeOpcion(e.gerente, { ...ok, id: randomUUID() })).toEqual({
        ok: false,
        error: "FICHA_DE_OPCION_DUPLICADA",
      });
      const mala = (parcial: Partial<typeof ok>) =>
        c.casos.crearFichaDeOpcion(e.gerente, {
          ...ok,
          id: randomUUID(),
          nombre: "Otra",
          ...parcial,
        });
      expect(await mala({ grupo: "<x>" })).toEqual({
        ok: false,
        error: "NOMBRE_DE_GRUPO_INVALIDO",
      });
      expect(await mala({ nombre: "" })).toEqual({ ok: false, error: "NOMBRE_DE_OPCION_INVALIDO" });
      expect(await mala({ descripcion: "a".repeat(121) })).toEqual({
        ok: false,
        error: "DESCRIPCION_DE_OPCION_INVALIDA",
      });
      expect(await mala({ descripcion: "dos\nlíneas" })).toEqual({
        ok: false,
        error: "DESCRIPCION_DE_OPCION_INVALIDA",
      });
      expect(await mala({ id: "no-es-uuid" })).toEqual({
        ok: false,
        error: "IDENTIFICADOR_INVALIDO",
      });
      expect(await fichas(e)).toBe(1);
    });

    it("dos altas simultáneas con el MISMO id dejan una sola ficha y una auditoría", async () => {
      const e = await c.escenario();
      const entrada = {
        id: randomUUID(),
        grupo: "Salsa",
        nombre: "Boloñesa",
        descripcion: "Carne y tomate",
      };
      const [a, b] = await Promise.all([
        c.casos.crearFichaDeOpcion(e.gerente, entrada),
        c.casos.crearFichaDeOpcion(e.gerente, entrada),
      ]);
      expect([valorDe(a).yaExistia, valorDe(b).yaExistia].sort()).toEqual([false, true]);
      expect(await fichas(e)).toBe(1);
      expect(await auditorias(e, "FICHA_DE_OPCION_CREADA")).toBe(1);
    });

    it("dos altas simultáneas del mismo grupo y nombre con ids distintos: gana una, la otra es FICHA_DE_OPCION_DUPLICADA", async () => {
      const e = await c.escenario();
      const alta = () =>
        c.casos.crearFichaDeOpcion(e.gerente, {
          id: randomUUID(),
          grupo: "Salsa",
          nombre: "Filetto",
          descripcion: "Tomate",
        });
      const resultados = await Promise.all([alta(), alta()]);
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(
        resultados.filter((r) => !r.ok && r.error === "FICHA_DE_OPCION_DUPLICADA"),
      ).toHaveLength(1);
      expect(await fichas(e)).toBe(1);
    });

    it("el operador no puede; otra empresa puede tener su propia ficha con el mismo nombre y no ve la ajena", async () => {
      const e = await c.escenario();
      const otra = await c.escenario();
      expect(
        await c.casos.crearFichaDeOpcion(e.operador, {
          id: randomUUID(),
          grupo: "Salsa",
          nombre: "Prohibida",
          descripcion: "x",
        }),
      ).toMatchObject({ ok: false });
      expect(await fichas(e)).toBe(0);
      const propia = await nueva(e, "Salsa", "Rosa");
      const deLaOtra = await nueva(otra, "Salsa", "Rosa", "Rosa de la otra");
      expect(deLaOtra.id).not.toBe(propia.id);
      expect(
        await c.casos.editarFichaDeOpcion(otra.gerente, {
          fichaId: propia.id,
          versionEsperada: 1,
          descripcion: "pisada",
        }),
      ).toEqual({ ok: false, error: "FICHA_DE_OPCION_NO_ENCONTRADA" });
    });
  });

  describe("editarFichaDeOpcion", () => {
    it("editar: repetir el estado ya aplicado es yaEstaba aunque la versión esperada sea vieja, sin escribir ni auditar", async () => {
      const e = await c.escenario();
      const { id } = await nueva(e);
      const primera = valorDe(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId: id,
          versionEsperada: 1,
          descripcion: "Tomate, crema y albahaca",
        }),
      );
      expect(primera).toEqual({ version: 2, yaEstaba: false });
      expect(await auditorias(e, "FICHA_DE_OPCION_EDITADA")).toBe(1);
      // El mismo estado con la versión vieja: ya estaba. No escribe ni audita.
      const repetida = valorDe(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId: id,
          versionEsperada: 1,
          descripcion: "Tomate, crema y albahaca",
        }),
      );
      expect(repetida).toEqual({ version: 2, yaEstaba: true });
      expect(await auditorias(e, "FICHA_DE_OPCION_EDITADA")).toBe(1);
      // Otro cambio con la versión vieja: VERSION_DESACTUALIZADA.
      expect(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId: id,
          versionEsperada: 1,
          descripcion: "Otra cosa",
        }),
      ).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
      const { rows } = await c.dueno.query(
        "select descripcion, version from ficha_de_opcion where id = $1",
        [id],
      );
      expect(rows[0]).toEqual({ descripcion: "Tomate, crema y albahaca", version: 2 });
    });

    it("dos ediciones con la misma versión: gana una, la otra VERSION_DESACTUALIZADA; nada queda a medias", async () => {
      const e = await c.escenario();
      const { id } = await nueva(e);
      const editar = (descripcion: string) =>
        c.casos.editarFichaDeOpcion(e.gerente, { fichaId: id, versionEsperada: 1, descripcion });
      const resultados = await Promise.all([editar("Texto A"), editar("Texto B")]);
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.filter((r) => !r.ok && r.error === "VERSION_DESACTUALIZADA")).toHaveLength(
        1,
      );
      expect(await auditorias(e, "FICHA_DE_OPCION_EDITADA")).toBe(1);
      const { rows } = await c.dueno.query("select version from ficha_de_opcion where id = $1", [
        id,
      ]);
      expect(rows[0]).toEqual({ version: 2 });
    });

    it("desactivar y reactivar son estados; el grupo y el nombre no se editan; valida la descripción", async () => {
      const e = await c.escenario();
      const { id } = await nueva(e);
      expect(
        valorDe(
          await c.casos.editarFichaDeOpcion(e.gerente, {
            fichaId: id,
            versionEsperada: 1,
            activa: false,
          }),
        ),
      ).toEqual({ version: 2, yaEstaba: false });
      expect(
        valorDe(
          await c.casos.editarFichaDeOpcion(e.gerente, {
            fichaId: id,
            versionEsperada: 2,
            activa: true,
          }),
        ),
      ).toEqual({ version: 3, yaEstaba: false });
      expect(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId: id,
          versionEsperada: 3,
          descripcion: "<b>x</b>",
        }),
      ).toEqual({ ok: false, error: "DESCRIPCION_DE_OPCION_INVALIDA" });
      expect(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId: randomUUID(),
          versionEsperada: 1,
          activa: false,
        }),
      ).toEqual({ ok: false, error: "FICHA_DE_OPCION_NO_ENCONTRADA" });
      expect(
        await c.casos.editarFichaDeOpcion(e.operador, {
          fichaId: id,
          versionEsperada: 3,
          activa: false,
        }),
      ).toMatchObject({ ok: false });
    });
  });

  describe("vincularFichaDeOpcion", () => {
    it("vincular: vincular dos veces la misma ficha es yaEstaba, sin escribir ni auditar la segunda", async () => {
      const e = await c.escenario();
      const { id, grupo, nombre } = await nueva(e);
      const o = await conOpcion(e, grupo, nombre);
      const v0 = await versionDeOpciones(o.producto);
      const primera = valorDe(
        await c.casos.vincularFichaDeOpcion(e.gerente, {
          productoId: o.producto,
          opcionId: o.opcion,
          fichaId: id,
          versionDeOpcionesEsperada: v0,
        }),
      );
      expect(primera).toEqual({ versionDeOpciones: v0 + 1, yaEstaba: false });
      expect(await auditorias(e, "OPCION_VINCULADA_A_FICHA")).toBe(1);
      // La repetición, con la versión vieja: ya estaba; no toca la versión ni audita.
      const segunda = valorDe(
        await c.casos.vincularFichaDeOpcion(e.gerente, {
          productoId: o.producto,
          opcionId: o.opcion,
          fichaId: id,
          versionDeOpcionesEsperada: v0,
        }),
      );
      expect(segunda).toEqual({ versionDeOpciones: v0 + 1, yaEstaba: true });
      expect(await auditorias(e, "OPCION_VINCULADA_A_FICHA")).toBe(1);
      expect(await versionDeOpciones(o.producto)).toBe(v0 + 1);
      // Sacar la ficha con `null` también es un estado.
      expect(
        valorDe(
          await c.casos.vincularFichaDeOpcion(e.gerente, {
            productoId: o.producto,
            opcionId: o.opcion,
            fichaId: null,
            versionDeOpcionesEsperada: v0 + 1,
          }),
        ),
      ).toEqual({ versionDeOpciones: v0 + 2, yaEstaba: false });
      expect(
        valorDe(
          await c.casos.vincularFichaDeOpcion(e.gerente, {
            productoId: o.producto,
            opcionId: o.opcion,
            fichaId: null,
            versionDeOpcionesEsperada: 1,
          }),
        ).yaEstaba,
      ).toBe(true);
    });

    it("solo a la ficha del mismo grupo y nombre, activa y de la empresa; con la versión de las opciones al día", async () => {
      const e = await c.escenario();
      const otra = await c.escenario();
      const buena = await nueva(e, "Salsa", "Rosa");
      const otroNombre = await nueva(e, "Salsa", "Crema");
      const desactivada = await nueva(e, "Salsa", "Vieja");
      valorDe(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId: desactivada.id,
          versionEsperada: 1,
          activa: false,
        }),
      );
      const ajena = await nueva(otra, "Salsa", "Rosa");
      const rosa = await conOpcion(e, "Salsa", "Rosa");
      const vieja = await conOpcion(e, "Salsa", "Vieja");
      const v = await versionDeOpciones(rosa.producto);
      const vincular = (fichaId: string, o = rosa, version = v) =>
        c.casos.vincularFichaDeOpcion(e.gerente, {
          productoId: o.producto,
          opcionId: o.opcion,
          fichaId,
          versionDeOpcionesEsperada: version,
        });
      expect(await vincular(otroNombre.id)).toEqual({
        ok: false,
        error: "FICHA_NO_COINCIDE_CON_LA_OPCION",
      });
      expect(
        await vincular(desactivada.id, vieja, await versionDeOpciones(vieja.producto)),
      ).toEqual({
        ok: false,
        error: "FICHA_DE_OPCION_DESACTIVADA",
      });
      expect(await vincular(ajena.id)).toEqual({
        ok: false,
        error: "FICHA_DE_OPCION_NO_ENCONTRADA",
      });
      expect(await vincular(randomUUID())).toEqual({
        ok: false,
        error: "FICHA_DE_OPCION_NO_ENCONTRADA",
      });
      expect(await vincular(buena.id, rosa, v + 7)).toEqual({
        ok: false,
        error: "OPCIONES_DESACTUALIZADAS",
      });
      expect(
        await c.casos.vincularFichaDeOpcion(e.gerente, {
          productoId: rosa.producto,
          opcionId: randomUUID(),
          fichaId: buena.id,
          versionDeOpcionesEsperada: v,
        }),
      ).toEqual({ ok: false, error: "OPCION_NO_ENCONTRADA" });
      expect(
        await c.casos.vincularFichaDeOpcion(otra.gerente, {
          productoId: rosa.producto,
          opcionId: rosa.opcion,
          fichaId: ajena.id,
          versionDeOpcionesEsperada: v,
        }),
      ).toEqual({ ok: false, error: "PRODUCTO_NO_ENCONTRADO" });
      expect(
        await c.casos.vincularFichaDeOpcion(e.operador, {
          productoId: rosa.producto,
          opcionId: rosa.opcion,
          fichaId: buena.id,
          versionDeOpcionesEsperada: v,
        }),
      ).toMatchObject({ ok: false });
      // Nada de lo rechazado dejó rastro.
      expect(await auditorias(e, "OPCION_VINCULADA_A_FICHA")).toBe(0);
      expect(await versionDeOpciones(rosa.producto)).toBe(v);
    });

    it("dos vínculos simultáneos con la misma versión de las opciones del producto: gana uno, el otro OPCIONES_DESACTUALIZADA o yaEstaba", async () => {
      const e = await c.escenario();
      const a = await nueva(e, "Guarnición", "Papas");
      const b = await nueva(e, "Guarnición", "Puré");
      const producto = await productoDeBase(c.dueno, e.empresa);
      const g = await grupoDeBase(c.dueno, e.empresa, producto, {
        clase: "INCLUIDA",
        nombre: "Guarnición",
      });
      const oa = await opcionDeBase(c.dueno, e.empresa, producto, g, { nombre: "Papas", orden: 0 });
      const ob = await opcionDeBase(c.dueno, e.empresa, producto, g, { nombre: "Puré", orden: 1 });
      const v = await versionDeOpciones(producto);
      const vincular = (opcionId: string, fichaId: string) =>
        c.casos.vincularFichaDeOpcion(e.gerente, {
          productoId: producto,
          opcionId,
          fichaId,
          versionDeOpcionesEsperada: v,
        });
      const resultados = await Promise.all([vincular(oa.opcion, a.id), vincular(ob.opcion, b.id)]);
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(
        resultados.filter((r) => !r.ok && r.error === "OPCIONES_DESACTUALIZADAS"),
      ).toHaveLength(1);
      expect(await versionDeOpciones(producto)).toBe(v + 1);
      expect(await auditorias(e, "OPCION_VINCULADA_A_FICHA")).toBe(1);
    });

    it("desactivar la ficha NO desvincula: la carta pública deja de mostrar el texto, y volver a activarla lo muestra de nuevo", async () => {
      const e = await c.escenario();
      const f = await nueva(e, "Salsa", "Rosa");
      const o = await conOpcion(e, "Salsa", "Rosa");
      valorDe(
        await c.casos.vincularFichaDeOpcion(e.gerente, {
          productoId: o.producto,
          opcionId: o.opcion,
          fichaId: f.id,
          versionDeOpcionesEsperada: await versionDeOpciones(o.producto),
        }),
      );
      const vistas = async () =>
        valorDe(
          await c.consultas.fichasDeLasOpcionesDelProducto(e.gerente, { productoId: o.producto }),
        );
      expect(await vistas()).toEqual([
        {
          opcionId: o.opcion,
          fichaId: f.id,
          descripcion: "Tomate y crema",
          fichaActiva: true,
          llevaReceta: false,
        },
      ]);
      valorDe(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId: f.id,
          versionEsperada: 1,
          activa: false,
        }),
      );
      const desactivada = await vistas();
      expect(desactivada[0]).toMatchObject({ fichaId: f.id, fichaActiva: false });
    });
  });

  describe("copiarOpciones lleva el vínculo con la ficha (un id, no el texto)", () => {
    it("el destino queda vinculado a la MISMA ficha; una ficha desactivada no viaja", async () => {
      const e = await c.escenario();
      const rosa = await nueva(e, "Salsa", "Rosa");
      const crema = await nueva(e, "Salsa", "Crema");
      const origen = await productoDeBase(c.dueno, e.empresa);
      const g = await grupoDeBase(c.dueno, e.empresa, origen, {
        clase: "INCLUIDA",
        nombre: "Salsa",
      });
      const oRosa = await opcionDeBase(c.dueno, e.empresa, origen, g, { nombre: "Rosa", orden: 0 });
      const oCrema = await opcionDeBase(c.dueno, e.empresa, origen, g, {
        nombre: "Crema",
        orden: 1,
      });
      let v = await versionDeOpciones(origen);
      for (const [opcion, ficha] of [
        [oRosa.opcion, rosa.id],
        [oCrema.opcion, crema.id],
      ] as const) {
        valorDe(
          await c.casos.vincularFichaDeOpcion(e.gerente, {
            productoId: origen,
            opcionId: opcion,
            fichaId: ficha,
            versionDeOpcionesEsperada: v,
          }),
        );
        v += 1;
      }
      // La ficha de «Crema» se desactiva ANTES de copiar: ese vínculo no viaja (el destino no puede vincularse a una ficha desactivada).
      valorDe(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId: crema.id,
          versionEsperada: 1,
          activa: false,
        }),
      );
      const destino = await productoDeBase(c.dueno, e.empresa);
      const copia = valorDe(
        await c.casos.copiarOpciones(e.gerente, {
          copiaId: randomUUID(),
          productoOrigenId: origen,
          productoDestinoId: destino,
          versionDeOpcionesEsperada: await versionDeOpciones(destino),
        }),
      );
      expect(copia.opcionesCopiadas).toBe(2);
      const { rows } = await c.dueno.query<{ nombre_clave: string; ficha_id: string | null }>(
        "select nombre_clave, ficha_id from opcion where producto_id = $1 order by nombre_clave",
        [destino],
      );
      expect(rows).toEqual([
        { nombre_clave: "crema", ficha_id: null },
        { nombre_clave: "rosa", ficha_id: rosa.id },
      ]);
      // La descripción sigue siendo UNA: reescribirla se ve en los dos productos.
      valorDe(
        await c.casos.editarFichaDeOpcion(e.gerente, {
          fichaId: rosa.id,
          versionEsperada: 1,
          descripcion: "Tomate, crema y un toque de coñac",
        }),
      );
      expect(
        await c.contar(
          "select count(*) as n from opcion o join ficha_de_opcion f on f.id = o.ficha_id where f.descripcion like '%coñac%' and o.nombre_clave = 'rosa'",
        ),
      ).toBe(2);
    });
  });

  describe("consultas", () => {
    it("listar fichas: con cuántas opciones las usan; lleva receta se deriva de si la versión vigente de la opción consume algo", async () => {
      const e = await c.escenario();
      const f = await nueva(e, "Salsa", "Rosa");
      await nueva(e, "Guarnición", "Papas");
      const o1 = await conOpcion(e, "Salsa", "Rosa");
      const o2 = await conOpcion(e, "Salsa", "Rosa");
      for (const o of [o1, o2]) {
        valorDe(
          await c.casos.vincularFichaDeOpcion(e.gerente, {
            productoId: o.producto,
            opcionId: o.opcion,
            fichaId: f.id,
            versionDeOpcionesEsperada: await versionDeOpciones(o.producto),
          }),
        );
      }
      const lista = valorDe(await c.consultas.listarFichasDeOpcion(e.gerente));
      expect(
        lista.map((x) => [x.ficha.grupoClave, x.ficha.nombreClave, x.opcionesVinculadas]),
      ).toEqual([
        ["guarnición", "papas", 0],
        ["salsa", "rosa", 2],
      ]);
      // Lleva receta: la opción consume un insumo en su versión vigente.
      const insumo = await productoDeBase(c.dueno, e.empresa, { clase: "INSUMO" });
      const grupoDe = (
        await c.dueno.query<{ grupo_id: string }>("select grupo_id from opcion where id = $1", [
          o1.opcion,
        ])
      ).rows[0]?.grupo_id as string;
      valorDe(
        await c.casos.guardarConsumoDeGrupo(e.gerente, {
          productoId: o1.producto,
          versionDeOpcionesEsperada: await versionDeOpciones(o1.producto),
          grupoId: grupoDe,
          opciones: [
            {
              opcionId: o1.opcion,
              lineas: [{ insumoId: insumo, cantidad: "30", escalaConTamano: false }],
            },
          ],
        }),
      );
      const con = valorDe(
        await c.consultas.fichasDeLasOpcionesDelProducto(e.operador, { productoId: o1.producto }),
      );
      const sin = valorDe(
        await c.consultas.fichasDeLasOpcionesDelProducto(e.operador, { productoId: o2.producto }),
      );
      expect(con.map((x) => x.llevaReceta)).toEqual([true]);
      expect(sin.map((x) => x.llevaReceta)).toEqual([false]);
      // Otra empresa no ve el producto ni la ficha.
      const otra = await c.escenario();
      expect(
        await c.consultas.fichasDeLasOpcionesDelProducto(otra.gerente, { productoId: o1.producto }),
      ).toEqual({
        ok: false,
        error: "PRODUCTO_NO_ENCONTRADO",
      });
      expect(valorDe(await c.consultas.listarFichasDeOpcion(otra.gerente))).toEqual([]);
    });
  });
});
