import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { deLaMarca } from "../utilidades/alcance-del-host";
import { guiaDeLaCarta } from "../../src/capacidades/experiencia/vidriera/guia";
import type { VidrieraPublicada } from "../../src/puertos/vidriera-publica";
import { valorDe } from "./catalogo-apoyo";
import {
  MARCA_DEL_HOST,
  adaptadorReal,
  montarEnsayo,
  type Catalogo,
  type Ensayo,
} from "./carta-publica-lectura-apoyo";
import { montarCatalogo } from "./catalogo-apoyo";
import type { BaseDePruebas } from "./global";

/**
 * La descripción de una opción (ficha, 0126) en la carta pública, con el rol `pedernal_publico` VERDADERO: el comensal la ve en la opción vinculada, no la ve si la ficha se
 * desactiva, y la ficha de una empresa nunca aparece en la carta de otra (aunque se llamen igual).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("fichas de opción: la carta pública (0126)", () => {
  let c: Catalogo;
  let vidriera: ReturnType<typeof adaptadorReal>["vidriera"];
  let publicas: ReturnType<typeof adaptadorReal>["publicas"];
  beforeAll(async () => {
    c = await montarCatalogo(base as BaseDePruebas);
    ({ vidriera, publicas } = adaptadorReal(c));
  });
  afterAll(async () => {
    await publicas.cerrar();
    await c.cerrar();
  });

  const guarnicionDe = async (en: Ensayo) => {
    const carta = (await vidriera.porCodigo(
      deLaMarca(MARCA_DEL_HOST),
      en.carta1.codigo,
    )) as VidrieraPublicada;
    const milanesa = carta.secciones
      .flatMap((s) => s.productos)
      .find((p) => p.nombre === "Milanesa napolitana");
    return milanesa?.obligatorios.find((g) => g.titulo === "Guarnición")?.opciones ?? [];
  };
  const versionDeOpciones = async (producto: string) =>
    Number(
      (
        await c.dueno.query<{ v: string }>(
          "select version_de_opciones as v from producto where id = $1",
          [producto],
        )
      ).rows[0]?.v,
    );
  const vincular = async (en: Ensayo, grupo: string, nombre: string, descripcion: string) => {
    const id = randomUUID();
    valorDe(await c.casos.crearFichaDeOpcion(en.e.gerente, { id, grupo, nombre, descripcion }));
    valorDe(
      await c.casos.vincularFichaDeOpcion(en.e.gerente, {
        productoId: en.p.milanesa,
        opcionId: en.o.pure,
        fichaId: id,
        versionDeOpcionesEsperada: await versionDeOpciones(en.p.milanesa),
      }),
    );
    return id;
  };

  it("la opción vinculada lleva su descripción; las demás salen como antes", async () => {
    const en = await montarEnsayo(c);
    expect(await guarnicionDe(en)).toEqual([
      { nombre: "Puré", recargo: "0" },
      { nombre: "Ensalada", recargo: "0" },
      { nombre: "Papas fritas", recargo: "0" },
    ]);
    await vincular(en, "Guarnición", "Puré", "Papa y manteca, sin lácteos de más");
    expect(await guarnicionDe(en)).toEqual([
      { nombre: "Puré", recargo: "0", descripcion: "Papa y manteca, sin lácteos de más" },
      { nombre: "Ensalada", recargo: "0" },
      { nombre: "Papas fritas", recargo: "0" },
    ]);
  });

  it("una ficha desactivada deja de mostrarse (sin desvincular) y al reactivarla vuelve", async () => {
    const en = await montarEnsayo(c);
    const id = await vincular(en, "Guarnición", "Puré", "Papa y manteca");
    expect((await guarnicionDe(en))[0]).toMatchObject({ descripcion: "Papa y manteca" });
    valorDe(
      await c.casos.editarFichaDeOpcion(en.e.gerente, {
        fichaId: id,
        versionEsperada: 1,
        activa: false,
      }),
    );
    expect((await guarnicionDe(en))[0]).toEqual({ nombre: "Puré", recargo: "0" });
    valorDe(
      await c.casos.editarFichaDeOpcion(en.e.gerente, {
        fichaId: id,
        versionEsperada: 2,
        activa: true,
      }),
    );
    expect((await guarnicionDe(en))[0]).toMatchObject({ descripcion: "Papa y manteca" });
  });

  it("reescribir la descripción se ve en la carta de inmediato", async () => {
    const en = await montarEnsayo(c);
    const id = await vincular(en, "Guarnición", "Puré", "Papa y manteca");
    valorDe(
      await c.casos.editarFichaDeOpcion(en.e.gerente, {
        fichaId: id,
        versionEsperada: 1,
        descripcion: "Papa, manteca y nuez moscada",
      }),
    );
    expect((await guarnicionDe(en))[0]).toMatchObject({
      descripcion: "Papa, manteca y nuez moscada",
    });
  });

  it("aislamiento: la ficha de una empresa no aparece en la carta de otra con las mismas opciones", async () => {
    const a = await montarEnsayo(c);
    const b = await montarEnsayo(c);
    await vincular(a, "Guarnición", "Puré", "Solo para la empresa A");
    expect((await guarnicionDe(a))[0]).toMatchObject({ descripcion: "Solo para la empresa A" });
    expect(await guarnicionDe(b)).toEqual([
      { nombre: "Puré", recargo: "0" },
      { nombre: "Ensalada", recargo: "0" },
      { nombre: "Papas fritas", recargo: "0" },
    ]);
  });

  describe("la guía de la carta se arma con los grupos marcados (0127)", () => {
    const productosDe = async (en: Ensayo) =>
      (
        (await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), en.carta1.codigo)) as VidrieraPublicada
      ).secciones.flatMap((s) => s.productos);
    const grupoDe = async (en: Ensayo, nombre: string) =>
      (
        await c.dueno.query<{ id: string }>(
          "select id from grupo_de_elecciones where producto_id = $1 and nombre = $2",
          [en.p.milanesa, nombre],
        )
      ).rows[0]?.id as string;
    const marcar = async (en: Ensayo, grupo: string, enLaGuia: boolean) =>
      valorDe(
        await c.casos.marcarGrupoEnLaGuia(en.e.gerente, {
          productoId: en.p.milanesa,
          grupoId: grupo,
          enLaGuia,
          versionDeOpcionesEsperada: await versionDeOpciones(en.p.milanesa),
        }),
      );

    it("sin marca no hay guía aunque haya descripciones; al marcar el grupo, entra solo ese; al desmarcar, sale", async () => {
      const en = await montarEnsayo(c);
      await vincular(en, "Guarnición", "Puré", "Papa y manteca");
      expect(guiaDeLaCarta(await productosDe(en))).toEqual({ grupos: [] });
      const guarnicion = await grupoDe(en, "Guarnición");
      await marcar(en, guarnicion, true);
      expect(guiaDeLaCarta(await productosDe(en))).toEqual({
        grupos: [
          { titulo: "Guarnición", opciones: [{ nombre: "Puré", descripcion: "Papa y manteca" }] },
        ],
      });
      await marcar(en, guarnicion, false);
      expect(guiaDeLaCarta(await productosDe(en))).toEqual({ grupos: [] });
    });

    it("la marca de un grupo oculto en la carta no aparece (el rol público no lo lee); y la de otra empresa no cruza", async () => {
      const a = await montarEnsayo(c);
      const b = await montarEnsayo(c);
      await vincular(a, "Guarnición", "Puré", "Solo de A");
      await vincular(b, "Guarnición", "Puré", "Solo de B");
      await marcar(a, await grupoDe(a, "Guarnición"), true);
      expect(guiaDeLaCarta(await productosDe(b))).toEqual({ grupos: [] });
      expect(guiaDeLaCarta(await productosDe(a)).grupos).toHaveLength(1);
      // Se oculta el grupo de la carta: sale de la carta y de la guía (la guía es lo marcado Y visible).
      await c.dueno.query(
        "update grupo_de_elecciones set se_muestra_en_vidriera = false where id = $1",
        [await grupoDe(a, "Guarnición")],
      );
      expect(guiaDeLaCarta(await productosDe(a))).toEqual({ grupos: [] });
    });
  });
});
