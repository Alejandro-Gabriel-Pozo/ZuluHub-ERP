import { describe, expect, it } from "vitest";
import {
  cargarMateriasPrimas,
  type CasosDeLaCargaDeMateriasPrimas,
  type ConsultasDeLaCargaDeMateriasPrimas,
} from "../../scripts/cargar-materias-primas-de-cliente";
import {
  idDeMateriaPrima,
  leerMateriasPrimas,
  type MateriasPrimasLeidas,
} from "../../scripts/materias-primas-de-cliente";
import type { ContextoOperativo } from "../../src/contexto/contexto";

/**
 * El planificador y el ejecutor de la carga de materias primas contra una base SIMULADA que respeta lo que hacen los casos de uso reales (alta con el id como clave de idempotencia, `ID_REUTILIZADO`
 * si el contenido cambia, nombre único, control de stock idempotente y cerrado cuando el módulo está apagado). Contra la base real: `test/integracion/corrida-de-carga-de-materias-primas.test.ts`.
 */
const EMPRESA = "11111111-1111-4111-8111-111111111111";
const contexto = { empresaId: EMPRESA, personaId: "p" } as unknown as ContextoOperativo;

type Fila = {
  id: string;
  nombre: string;
  claseDeUso: string;
  unidadBaseId: string;
  activo: boolean;
};

function montar(opciones: { sinStock?: boolean; sinPermisoDeStock?: boolean } = {}) {
  const productos = new Map<string, Fila>();
  const controlados = new Set<string>();
  const llamadas = { crear: 0, controlar: 0 };
  const sinStock = { valor: opciones.sinStock === true };
  const casos = {
    crearProductoRapido: async (_c: unknown, e: Fila & { claseDeUso: string }) => {
      await Promise.resolve();
      llamadas.crear += 1;
      const previo = productos.get(e.id);
      if (previo !== undefined) {
        const igual =
          previo.nombre === e.nombre &&
          previo.claseDeUso === e.claseDeUso &&
          previo.unidadBaseId === e.unidadBaseId;
        return igual
          ? { ok: true, valor: { productoId: e.id, yaExistia: true } }
          : { ok: false, error: "ID_REUTILIZADO" };
      }
      if ([...productos.values()].some((p) => p.nombre.toLowerCase() === e.nombre.toLowerCase())) {
        return { ok: false, error: "NOMBRE_REPETIDO" };
      }
      productos.set(e.id, { ...e, activo: true });
      return { ok: true, valor: { productoId: e.id, yaExistia: false } };
    },
    controlarArticulo: async (_c: unknown, e: { productoId: string }) => {
      await Promise.resolve();
      llamadas.controlar += 1;
      if (sinStock.valor) return { ok: false, error: "MODULO_NO_ACTIVO" };
      if (!productos.has(e.productoId)) return { ok: false, error: "PRODUCTO_NO_ENCONTRADO" };
      const yaExistia = controlados.has(e.productoId);
      controlados.add(e.productoId);
      return { ok: true, valor: { articuloId: e.productoId, yaExistia } };
    },
  } as unknown as CasosDeLaCargaDeMateriasPrimas;
  const consultas = {
    // De a dos por página: la carga tiene que recorrerlas todas.
    listarProductos: async (_c: unknown, entrada: { despuesDe?: { id: string } }) => {
      await Promise.resolve();
      const todos = [...productos.values()].sort((a, b) => a.id.localeCompare(b.id));
      const desde =
        entrada.despuesDe === undefined
          ? 0
          : todos.findIndex((p) => p.id === entrada.despuesDe?.id) + 1;
      const pagina = todos.slice(desde, desde + 2);
      const ultima = pagina.at(-1);
      return {
        ok: true,
        valor: {
          productos: pagina,
          siguiente:
            desde + 2 < todos.length && ultima
              ? { nombreClave: ultima.nombre, id: ultima.id }
              : null,
        },
      };
    },
    verProducto: async (_c: unknown, e: { productoId: string }) => {
      await Promise.resolve();
      const p = productos.get(e.productoId);
      return { ok: true, valor: p === undefined ? null : { producto: p } };
    },
    controlDeStockDelProducto: async (_c: unknown, e: { productoId: string }) => {
      await Promise.resolve();
      if (sinStock.valor) return { ok: false, error: "MODULO_NO_ACTIVO" };
      return { ok: true, valor: { controlado: controlados.has(e.productoId) } };
    },
  } as unknown as ConsultasDeLaCargaDeMateriasPrimas;
  return { productos, controlados, llamadas, casos, consultas, sinStock };
}

const leidas = (): MateriasPrimasLeidas => {
  const r = leerMateriasPrimas({
    productos: [
      ["ACEITE", "Volumen", "LITRO", "MATERIA_PRIMA"],
      ["HARINA", "Peso", "KILOGRAMO", "MATERIA_PRIMA"],
      ["SAL", "Peso", "KILOGRAMO", "MATERIA_PRIMA"],
      ["GASEOSA", "Unidad / Envase", "UNIDAD", "REVENTA"],
    ].map(([nombre, tipo, unidad, clase], i) => ({
      n: i + 1,
      nombre,
      rubro: "Rubro",
      clase,
      tipoDeControl: tipo,
      unidadBase: unidad,
      variantes: [],
    })),
  });
  if (!r.ok) throw new Error(r.problemas.join("; "));
  return r.materiasPrimas;
};
const id = (clave: string) => idDeMateriaPrima(EMPRESA, clave);

describe("cargarMateriasPrimas", () => {
  it("«ver» arma el plan y NO escribe nada", async () => {
    const m = montar();
    const informe = await cargarMateriasPrimas({
      modo: "ver",
      materiasPrimas: leidas(),
      contexto,
      casos: m.casos,
      consultas: m.consultas,
    });
    expect(informe.ok).toBe(true);
    expect(informe.cuenta.CREAR).toBe(8); // 4 altas + 4 controles
    expect(informe.stockDisponible).toBe(true);
    expect(m.llamadas).toEqual({ crear: 0, controlar: 0 });
    expect(m.productos.size).toBe(0);
  });

  it("«aplicar» da de alta cada producto con su clase y su unidad y lo deja controlado", async () => {
    const m = montar();
    const informe = await cargarMateriasPrimas({
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos: m.casos,
      consultas: m.consultas,
    });
    expect(informe.ok).toBe(true);
    expect(m.productos.size).toBe(4);
    expect(m.productos.get(id("gaseosa"))).toMatchObject({
      claseDeUso: "REVENTA",
      unidadBaseId: "UNIDAD",
      nombre: "GASEOSA",
    });
    expect(m.productos.get(id("aceite"))).toMatchObject({
      claseDeUso: "MATERIA_PRIMA",
      unidadBaseId: "LITRO",
    });
    expect(m.controlados.size).toBe(4);
    expect(informe.ids["HARINA"]).toBe(id("harina"));
  });

  it("idempotencia: repetir «aplicar» no vuelve a escribir nada", async () => {
    const m = montar();
    const pedido = {
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos: m.casos,
      consultas: m.consultas,
    } as const;
    await cargarMateriasPrimas(pedido);
    const antes = { ...m.llamadas };
    const segunda = await cargarMateriasPrimas(pedido);
    expect(segunda.ok).toBe(true);
    expect(segunda.cuenta.CREAR).toBe(0);
    expect(segunda.cuenta.SIN_CAMBIOS).toBe(8);
    expect(m.llamadas).toEqual(antes);
    expect(m.productos.size).toBe(4);
  });

  it("concurrencia: dos corridas a la vez dejan un solo producto de cada uno y las dos terminan bien", async () => {
    const m = montar();
    const pedido = {
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos: m.casos,
      consultas: m.consultas,
    } as const;
    const [a, b] = await Promise.all([cargarMateriasPrimas(pedido), cargarMateriasPrimas(pedido)]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(m.productos.size).toBe(4);
    expect(m.controlados.size).toBe(4);
  });

  it("un corte entre el alta y el control deja el producto creado y sin controlar; repetir lo termina", async () => {
    const m = montar();
    let cortar = true;
    const controlarReal = m.casos.controlarArticulo;
    const conCorte = {
      ...m.casos,
      controlarArticulo: (...a: Parameters<typeof controlarReal>) => {
        if (cortar) throw new Error("se cortó la red");
        return controlarReal(...a);
      },
    } as unknown as CasosDeLaCargaDeMateriasPrimas;
    await expect(
      cargarMateriasPrimas({
        modo: "aplicar",
        materiasPrimas: leidas(),
        contexto,
        casos: conCorte,
        consultas: m.consultas,
      }),
    ).rejects.toThrow("se cortó la red");
    expect(m.productos.size).toBe(4);
    expect(m.controlados.size).toBe(0);
    cortar = false;
    const informe = await cargarMateriasPrimas({
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos: conCorte,
      consultas: m.consultas,
    });
    expect(informe.ok).toBe(true);
    expect(m.productos.size).toBe(4);
    expect(m.controlados.size).toBe(4);
  });

  it("un nombre que ya existe con otro id es un RECHAZO y no se escribe NADA", async () => {
    const m = montar();
    m.productos.set("00000000-0000-4000-8000-000000000001", {
      id: "00000000-0000-4000-8000-000000000001",
      nombre: "harina",
      claseDeUso: "INSUMO",
      unidadBaseId: "KILOGRAMO",
      activo: true,
    });
    const informe = await cargarMateriasPrimas({
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos: m.casos,
      consultas: m.consultas,
    });
    expect(informe.ok).toBe(false);
    expect(informe.renglones.find((r) => r.accion === "RECHAZO")?.clave).toBe("HARINA");
    expect(m.llamadas).toEqual({ crear: 0, controlar: 0 });
    expect(m.productos.size).toBe(1);
  });

  it("el mismo id con otra clase es un RECHAZO; con otra unidad, otro nombre o desactivado, «difiere» y no se toca", async () => {
    const m = montar();
    const base = { activo: true, claseDeUso: "MATERIA_PRIMA" };
    m.productos.set(id("aceite"), {
      id: id("aceite"),
      nombre: "ACEITE",
      unidadBaseId: "LITRO",
      ...base,
      claseDeUso: "INSUMO",
    });
    const rechazo = await cargarMateriasPrimas({
      modo: "ver",
      materiasPrimas: leidas(),
      contexto,
      casos: m.casos,
      consultas: m.consultas,
    });
    expect(rechazo.renglones.find((r) => r.clave === "ACEITE")?.accion).toBe("RECHAZO");

    const n = montar();
    n.productos.set(id("aceite"), {
      id: id("aceite"),
      nombre: "ACEITE",
      unidadBaseId: "MILILITRO",
      ...base,
    });
    n.productos.set(id("harina"), {
      id: id("harina"),
      nombre: "HARINA",
      unidadBaseId: "KILOGRAMO",
      ...base,
      activo: false,
    });
    n.productos.set(id("sal"), {
      id: id("sal"),
      nombre: "Sal fina",
      unidadBaseId: "KILOGRAMO",
      ...base,
    });
    const informe = await cargarMateriasPrimas({
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos: n.casos,
      consultas: n.consultas,
    });
    expect(informe.ok).toBe(true);
    const accion = (c: string) =>
      informe.renglones.find((r) => r.tipo === "producto" && r.clave === c)?.accion;
    expect(accion("ACEITE")).toBe("DIFIERE");
    expect(accion("HARINA")).toBe("DIFIERE");
    expect(accion("SAL")).toBe("DIFIERE");
    // Lo que difiere no se pisa: ni se vuelve a crear ni se cambia.
    expect(n.productos.get(id("aceite"))?.unidadBaseId).toBe("MILILITRO");
    expect(n.productos.get(id("harina"))?.activo).toBe(false);
    // El desactivado y el de otra unidad no se controlan; el de otro nombre (activo) sí.
    expect(n.controlados.has(id("harina"))).toBe(false);
    expect(n.controlados.has(id("aceite"))).toBe(false);
    expect(n.controlados.has(id("sal"))).toBe(true);
  });

  it("sin stock disponible, «ver» lo informa y «aplicar» carga SOLO el catálogo sin fallar", async () => {
    const m = montar({ sinStock: true });
    const ver = await cargarMateriasPrimas({
      modo: "ver",
      materiasPrimas: leidas(),
      contexto,
      casos: m.casos,
      consultas: m.consultas,
    });
    expect(ver.stockDisponible).toBe(false);
    expect(ver.cuenta.NO_CARGADA).toBe(4);
    const aplicar = await cargarMateriasPrimas({
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos: m.casos,
      consultas: m.consultas,
    });
    expect(aplicar.ok).toBe(true);
    expect(aplicar.stockDisponible).toBe(false);
    expect(m.productos.size).toBe(4);
    expect(m.llamadas.controlar).toBe(0);
  });

  it("si el stock se cierra a mitad de la corrida, el catálogo se completa y el resto queda «no cargada»", async () => {
    const m = montar();
    const real = m.casos.controlarArticulo;
    let n = 0;
    const casos = {
      ...m.casos,
      controlarArticulo: async (...a: Parameters<typeof real>) => {
        n += 1;
        if (n === 2) m.sinStock.valor = true;
        return real(...a);
      },
    } as unknown as CasosDeLaCargaDeMateriasPrimas;
    const informe = await cargarMateriasPrimas({
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos,
      consultas: m.consultas,
    });
    expect(informe.ok).toBe(true);
    expect(informe.stockDisponible).toBe(false);
    expect(m.productos.size).toBe(4);
    expect(m.controlados.size).toBe(1);
    expect(informe.cuenta.NO_CARGADA).toBe(3);
  });

  it("un error del control que no es de módulo o permiso detiene la corrida con su nombre y lo ya cargado queda", async () => {
    const m = montar();
    const casos = {
      ...m.casos,
      controlarArticulo: () => Promise.resolve({ ok: false, error: "CLASE_NO_CONTROLABLE" }),
    } as unknown as CasosDeLaCargaDeMateriasPrimas;
    const informe = await cargarMateriasPrimas({
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos,
      consultas: m.consultas,
    });
    expect(informe.ok).toBe(false);
    expect(informe.renglones.at(-1)).toMatchObject({
      tipo: "control",
      accion: "FALLA",
      detalle: "CLASE_NO_CONTROLABLE",
    });
    expect(m.productos.size).toBe(4);
  });

  it("un error del alta detiene la corrida (el nombre del error, nunca su contenido)", async () => {
    const m = montar();
    const casos = {
      ...m.casos,
      crearProductoRapido: () =>
        Promise.resolve({ ok: false, error: { error: "SIN_PERMISO", secreto: "x" } }),
    } as unknown as CasosDeLaCargaDeMateriasPrimas;
    const informe = await cargarMateriasPrimas({
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos,
      consultas: m.consultas,
    });
    expect(informe.ok).toBe(false);
    expect(JSON.stringify(informe.renglones)).toContain("SIN_PERMISO");
    expect(JSON.stringify(informe.renglones)).not.toContain("secreto");
  });

  it("aislamiento: otra empresa recibe otros ids para los mismos nombres", async () => {
    const a = idDeMateriaPrima(EMPRESA, "harina");
    const b = idDeMateriaPrima("22222222-2222-4222-8222-222222222222", "harina");
    expect(a).not.toBe(b);
  });

  it("una falla al LEER (sin permiso) es un renglón FALLA y no se escribe nada", async () => {
    const m = montar();
    const consultas = {
      ...m.consultas,
      listarProductos: () => Promise.resolve({ ok: false, error: "SIN_PERMISO" }),
    } as unknown as ConsultasDeLaCargaDeMateriasPrimas;
    const informe = await cargarMateriasPrimas({
      modo: "aplicar",
      materiasPrimas: leidas(),
      contexto,
      casos: m.casos,
      consultas,
    });
    expect(informe.ok).toBe(false);
    expect(informe.cuenta.FALLA).toBe(1);
    expect(m.llamadas).toEqual({ crear: 0, controlar: 0 });
  });
});
