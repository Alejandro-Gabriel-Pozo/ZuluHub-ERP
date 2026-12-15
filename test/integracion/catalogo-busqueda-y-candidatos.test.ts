import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { verLosCandidatosDeFamilia } from "../../src/composicion/miembros-de-familia-web";
import {
  montarCatalogo,
  nuevoId,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Dos arreglos del catálogo, con la base real y los casos de uso reales: (1) el buscador de productos encuentra el texto en CUALQUIER parte del nombre, sin importar
 * mayúsculas ni tildes de vocal, y un `%` o `_` escrito no ensancha la búsqueda; (2) los candidatos para una familia salen sin los productos que ya están en CUALQUIER
 * familia de la empresa, descartados en la consulta (la página viene completa) y sin mirar las familias de otra empresa.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)(
  "catálogo: búsqueda por cualquier parte del nombre y candidatos de familia",
  () => {
    let c: Awaited<ReturnType<typeof montarCatalogo>>;
    let e: EscenarioDeCatalogo;
    let otra: EscenarioDeCatalogo;
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCatalogo(base);
      e = await c.escenario();
      otra = await c.escenario();
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    const nombres = async (esc: EscenarioDeCatalogo, texto: string) =>
      valorDe(await c.consultas.listarProductos(esc.gerente, { texto })).productos.map(
        (p) => p.nombre,
      );
    const nuevaFamilia = async (esc: EscenarioDeCatalogo, nombre: string) => {
      const id = nuevoId();
      valorDe(await c.casos.crearFamilia(esc.gerente, { id, nombre }));
      return id;
    };
    /** Mete los productos en la familia, uno por uno, llevando la versión. */
    const meter = async (esc: EscenarioDeCatalogo, familiaId: string, productos: string[]) => {
      let version = 1;
      for (const productoId of productos) {
        valorDe(
          await c.casos.agregarProductoAFamilia(esc.gerente, {
            familiaId,
            productoId,
            versionEsperada: version,
          }),
        );
        version += 1;
      }
    };
    const dependencias = () => ({
      casosDeUso: () => c.casos,
      consultas: () => c.consultas,
      respuesta: { registrar: () => undefined },
    });
    const candidatos = async (
      esc: EscenarioDeCatalogo,
      familiaId: string,
      texto: string,
      despues = "",
    ) => {
      const r = await verLosCandidatosDeFamilia(dependencias(), esc.gerente, {
        familiaId,
        texto,
        despues,
      });
      if (!r.ok) throw new Error(`se esperaban candidatos y vino ${r.error.codigo}`);
      return r.dato;
    };

    it("el buscador encuentra el texto en cualquier parte del nombre, sin mayúsculas ni tildes de vocal, y ordena por nombre", async () => {
      const marca = nombreUnico("Roble").toLowerCase();
      const postales = `Postales ${marca}`;
      const cafe = `Café ${marca} cortado`;
      const otroNombre = nombreUnico("Zeta");
      await productoDeBase(c.dueno, e.empresa, { nombre: postales });
      await productoDeBase(c.dueno, e.empresa, { nombre: cafe });
      await productoDeBase(c.dueno, e.empresa, { nombre: otroNombre });

      expect(await nombres(e, marca.toUpperCase())).toEqual([cafe, postales]);
      expect(await nombres(e, `postales ${marca}`)).toEqual([postales]);
      expect(await nombres(e, `CAFE ${marca}`)).toEqual([cafe]);
      expect(await nombres(e, `café ${marca}`)).toEqual([cafe]);
      expect(await nombres(e, `${marca}%`)).toEqual([]);
    });

    it("un % o un _ escrito se busca como letra: no ensancha", async () => {
      const marca = nombreUnico("Pct").toLowerCase();
      const con = `${marca} 50% off`;
      const sin = `${marca} 50 off`;
      await productoDeBase(c.dueno, e.empresa, { nombre: con });
      await productoDeBase(c.dueno, e.empresa, { nombre: sin });

      expect(await nombres(e, `${marca} 50%`)).toEqual([con]);
      expect(await nombres(e, `${marca}_50`)).toEqual([]);
      expect(await nombres(e, `${marca} 5_`)).toEqual([]);
    });

    it("aislamiento: lo que hay en otra empresa no aparece al buscar", async () => {
      const marca = nombreUnico("Aislado").toLowerCase();
      await productoDeBase(c.dueno, otra.empresa, { nombre: `Postales ${marca}` });
      await productoDeBase(c.dueno, e.empresa, { nombre: `Cajas ${marca}` });

      expect(await nombres(e, marca)).toEqual([`Cajas ${marca}`]);
      expect(await nombres(otra, marca)).toEqual([`Postales ${marca}`]);
    });

    it("los candidatos salen sin los productos de CUALQUIER familia de la empresa (la de otra empresa no cuenta) y la página viene completa", async () => {
      const marca = nombreUnico("Cand").toLowerCase();
      const esta = await nuevaFamilia(e, nombreUnico("Esta"));
      const otraFamilia = await nuevaFamilia(e, nombreUnico("Otra"));
      const ids: string[] = [];
      for (let i = 0; i < 60; i += 1) {
        ids.push(
          await productoDeBase(c.dueno, e.empresa, {
            nombre: `${marca} ${String(i).padStart(2, "0")}`,
          }),
        );
      }
      // 3 en otra familia y 2 en esta, todos al principio del orden: antes descartarlos DESPUÉS dejaba la primera página en 45.
      await meter(e, otraFamilia, ids.slice(0, 3));
      await meter(e, esta, ids.slice(3, 5));
      // Una familia de la otra empresa con un producto de ella no cambia nada acá.
      const ajena = await nuevaFamilia(otra, nombreUnico("Ajena"));
      await meter(otra, ajena, [
        await productoDeBase(c.dueno, otra.empresa, { nombre: `${marca} ajeno` }),
      ]);

      const primera = await candidatos(e, esta, marca);
      expect(primera.candidatos).toHaveLength(50);
      expect(primera.siguiente).not.toBeNull();
      const segunda = await candidatos(e, esta, marca, primera.siguiente ?? "");
      expect(segunda.siguiente).toBeNull();
      const todos = [...primera.candidatos, ...segunda.candidatos].map((x) => x.id);
      expect(todos.sort()).toEqual(ids.slice(5).sort());
    });

    it("quitar un producto de su familia lo vuelve candidato, y el servidor sigue rechazando agregarlo a otra mientras esté", async () => {
      const marca = nombreUnico("Vuelve").toLowerCase();
      const a = await nuevaFamilia(e, nombreUnico("A"));
      const b = await nuevaFamilia(e, nombreUnico("B"));
      const p = await productoDeBase(c.dueno, e.empresa, { nombre: `${marca} uno` });
      await meter(e, a, [p]);

      expect((await candidatos(e, b, marca)).candidatos).toEqual([]);
      const rechazo = await c.casos.agregarProductoAFamilia(e.gerente, {
        familiaId: b,
        productoId: p,
        versionEsperada: 1,
      });
      expect(rechazo.ok).toBe(false);

      valorDe(
        await c.casos.quitarProductoDeFamilia(e.gerente, {
          familiaId: a,
          productoId: p,
          versionEsperada: 2,
        }),
      );
      expect((await candidatos(e, b, marca)).candidatos.map((x) => x.id)).toEqual([p]);
    });
  },
);
