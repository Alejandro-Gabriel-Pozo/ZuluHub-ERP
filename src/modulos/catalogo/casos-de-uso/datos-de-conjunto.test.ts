import { describe, expect, it } from "vitest";
import { REGLAS_DE_EMPRESA } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { claveDeNombre } from "../../../primitivas/texto/nombre-de-producto";
import type { FilaDePrecio } from "../dominio/modelo";
import type { ComboGuardado } from "../persistencia/repositorio-de-conjuntos";
import { autorizar } from "./comun";
import type { DependenciasDeCatalogo, TxDeCatalogo } from "./contrato";
import {
  aplicarLosDatos,
  planearLosDatos,
  type CambioDeDatos,
  type DatosDeConjunto,
} from "./datos-de-conjunto";

/**
 * El nombre y el precio de una promoción (DEC-CAT-067) con una transacción simulada: lo que cambia y lo que no, el permiso POR CAMPO (el precio exige además `productos.cambiar_precio`),
 * el control de versión de cada uno, la repetición (el mismo `precioId` no duplica, un precio igual no escribe) y que un rechazo no escribe nada. La base real, la concurrencia y el
 * todo o nada con el contenido los prueba `test/integracion/combos-casos-de-uso.test.ts`. Previene: un precio cambiado sin el permiso del precio, un reintento que duplica la fila
 * de precio, un precio igual que ensucia el historial y un error que deja la mitad escrita.
 */
const EMPRESA = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const COMBO_ID = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";
const PRECIO_VIEJO = "2d1b8c3a-4e5f-4071-8c9d-1e2f3a4b5c6d";
const PRECIO_NUEVO = "3e2c9d4b-5f60-4182-9dae-2f3a4b5c6d7e";
const PERSONA = "4f3dae5c-6071-4293-aebf-3a4b5c6d7e8f";

const COMBO = {
  id: COMBO_ID,
  nombre: "Menú",
  nombreClave: "menu",
  activo: true,
} as unknown as ComboGuardado;

const fila = (id: string, precio: string | null, producto = COMBO_ID): FilaDePrecio =>
  ({
    id,
    productoId: producto,
    opcionId: null,
    sucursalId: null,
    precio,
    unidadId: "UNIDAD",
    pasoMinimo: "1",
    vigenteDesde: new Date("2026-01-01T00:00:00Z"),
  }) as unknown as FilaDePrecio;

const CONTEXTO = {
  empresaId: EMPRESA,
  personaId: PERSONA,
  ahora: new Date("2026-12-16T12:00:00Z"),
} as unknown as ContextoOperativo;

const DATOS: DatosDeConjunto = {
  nombre: "Menú",
  nombreEsperado: "Menú",
  precio: "5000",
  precioId: PRECIO_NUEVO,
  precioIdEsperado: PRECIO_VIEJO,
};

type Montaje = Readonly<{
  acciones?: readonly string[];
  ultima?: FilaDePrecio | null;
  porId?: FilaDePrecio | null;
  insertaNulo?: boolean;
  renombraNulo?: boolean;
}>;

function montar(m: Montaje = {}) {
  const escrituras: string[] = [];
  const auditoria: Array<Record<string, unknown>> = [];
  const insertados: Array<Record<string, unknown>> = [];
  const renombrados: Array<Record<string, unknown>> = [];
  const pedidas: string[][] = [];
  const ultima = m.ultima === undefined ? fila(PRECIO_VIEJO, "5000.000000") : m.ultima;
  const tx = {
    autorizacion: {
      delActor: () =>
        Promise.resolve({
          rol: "GERENTE",
          modulosActivados: ["catalogo"],
          modulosHabilitados: ["catalogo"],
          acciones: m.acciones ?? ["productos.editar", "productos.cambiar_precio"],
        }),
    },
    empresas: { obtener: () => Promise.resolve({ estado: "ACTIVE", tenantId: "t" }) },
    tenants: { obtener: () => Promise.resolve({ estado: "ACTIVE" }) },
    precios: {
      obtener: () => Promise.resolve(m.porId ?? null),
      ultimaDelAlcance: () => Promise.resolve(ultima),
      insertar: (_e: string, n: Record<string, unknown>) => {
        escrituras.push("precio");
        insertados.push(n);
        return Promise.resolve(m.insertaNulo === true ? null : { ...n, id: n["id"] });
      },
    },
    conjuntos: {
      renombrar: (_e: string, id: string, nombre: string, nombreClave: string) => {
        escrituras.push("nombre");
        renombrados.push({ id, nombre, nombreClave });
        return Promise.resolve(m.renombraNulo === true ? null : COMBO);
      },
    },
    auditoria: {
      registrar: (a: Record<string, unknown>) => {
        escrituras.push(`auditoria:${String(a["accion"])}`);
        auditoria.push(a);
        return Promise.resolve();
      },
    },
  } as unknown as TxDeCatalogo;
  const dependencias = { reglas: REGLAS_DE_EMPRESA } as unknown as DependenciasDeCatalogo;
  return { tx, dependencias, escrituras, auditoria, insertados, renombrados, pedidas };
}

const planear = (m: Montaje, datos: Partial<DatosDeConjunto> = {}) => {
  const x = montar(m);
  return {
    x,
    resultado: planearLosDatos(x.tx, CONTEXTO, COMBO, { ...DATOS, ...datos }, (acciones) => {
      x.pedidas.push([...acciones]);
      return autorizar(x.tx, CONTEXTO, x.dependencias.reglas, acciones);
    }),
  };
};

const SIN_CAMBIOS: CambioDeDatos = { nombre: null, precio: null };

describe("planearLosDatos: qué cambia", () => {
  it("lo mismo de siempre no cambia nada (el precio se compara como importe, no como texto)", async () => {
    const { resultado } = planear({});
    expect(await resultado).toEqual({ ok: true, valor: SIN_CAMBIOS });
    expect(
      await planear({ ultima: fila(PRECIO_VIEJO, "5000.000000") }, { precio: "5000.00" }).resultado,
    ).toEqual({
      ok: true,
      valor: SIN_CAMBIOS,
    });
  });

  it("un precio igual al vigente no cambia nada ni mira la versión esperada (un reintento tras un éxito no da un falso conflicto)", async () => {
    const r = await planear({}, { precioIdEsperado: "otro" }).resultado;
    expect(r).toEqual({ ok: true, valor: SIN_CAMBIOS });
  });

  it("un nombre igual no cambia nada ni mira el nombre esperado", async () => {
    const r = await planear({}, { nombreEsperado: "Otro nombre" }).resultado;
    expect(r).toEqual({ ok: true, valor: SIN_CAMBIOS });
  });

  it("cambia el nombre: anterior y nuevo, sin tocar el precio", async () => {
    const r = await planear({}, { nombre: "  Menú de verano " }).resultado;
    expect(r).toEqual({
      ok: true,
      valor: { nombre: { anterior: "Menú", nuevo: "Menú de verano" }, precio: null },
    });
  });

  it("cambia el precio: la fila nueva, la anterior y el importe normalizado, sin tocar el nombre", async () => {
    const r = await planear({}, { precio: "6000,5" }).resultado;
    expect(r.ok).toBe(false);
    const buena = await planear({}, { precio: "6000.5" }).resultado;
    expect(buena).toEqual({
      ok: true,
      valor: {
        nombre: null,
        precio: {
          anteriorId: PRECIO_VIEJO,
          anterior: "5000.000000",
          nuevoId: PRECIO_NUEVO,
          nuevo: "6000.500000",
        },
      },
    });
  });

  it("una promoción sin fila de precio se fija con precioIdEsperado nulo", async () => {
    const r = await planear({ ultima: null }, { precioIdEsperado: null }).resultado;
    expect(r).toEqual({
      ok: true,
      valor: {
        nombre: null,
        precio: { anteriorId: null, anterior: null, nuevoId: PRECIO_NUEVO, nuevo: "5000.000000" },
      },
    });
  });

  it("cambian los dos a la vez", async () => {
    const r = await planear({}, { nombre: "Otro", precio: "7000" }).resultado;
    expect(r.ok && r.valor.nombre).toEqual({ anterior: "Menú", nuevo: "Otro" });
    expect(r.ok && r.valor.precio?.nuevo).toBe("7000.000000");
  });
});

describe("planearLosDatos: control de versión", () => {
  it("un nombre nuevo sobre un nombre que otra persona ya cambió es CONJUNTO_DESACTUALIZADO", async () => {
    const r = await planear({}, { nombre: "Otro", nombreEsperado: "Menú viejo" }).resultado;
    expect(r).toEqual({ ok: false, error: "CONJUNTO_DESACTUALIZADO" });
  });

  it("un precio nuevo sobre un precio que otra persona ya cambió es CONJUNTO_DESACTUALIZADO", async () => {
    const r = await planear({}, { precio: "9000", precioIdEsperado: "otra-fila" }).resultado;
    expect(r).toEqual({ ok: false, error: "CONJUNTO_DESACTUALIZADO" });
  });

  it("un precio nuevo sin fila vigente exige que no se haya visto ninguna; si se vio una, está desactualizado", async () => {
    const r = await planear({ ultima: null }, { precio: "9000" }).resultado;
    expect(r).toEqual({ ok: false, error: "CONJUNTO_DESACTUALIZADO" });
  });
});

describe("planearLosDatos: el permiso se pide por campo", () => {
  it("cambiar solo el nombre alcanza con productos.editar (ya lo exigió quien llama)", async () => {
    const r = await planear({ acciones: [] }, { nombre: "Otro" }).resultado;
    expect(r.ok).toBe(true);
  });

  it("cambiar el precio sin productos.cambiar_precio es SIN_PERMISO, aunque tenga productos.editar", async () => {
    const r = await planear({ acciones: ["productos.editar"] }, { precio: "9000" }).resultado;
    expect(r).toMatchObject({ ok: false });
    expect(r.ok === false && JSON.stringify(r.error)).toContain("SIN_PERMISO");
  });

  it("cambiar el precio con productos.cambiar_precio pero sin productos.editar tampoco pasa", async () => {
    const r = await planear({ acciones: ["productos.cambiar_precio"] }, { precio: "9000" })
      .resultado;
    expect(r.ok).toBe(false);
  });

  it("un precio que no cambia no pide el permiso del precio", async () => {
    const { x, resultado } = planear({ acciones: ["productos.editar"] });
    expect(await resultado).toEqual({ ok: true, valor: SIN_CAMBIOS });
    expect(x.pedidas).toEqual([]);
  });

  it("un precio que cambia pide las dos acciones, y solo esas", async () => {
    const { x, resultado } = planear({}, { precio: "9000" });
    expect((await resultado).ok).toBe(true);
    expect(x.pedidas).toEqual([["productos.editar", "productos.cambiar_precio"]]);
  });
});

describe("planearLosDatos: validación y repetición", () => {
  it.each([
    ["un nombre vacío", { nombre: "   " }, "NOMBRE_DE_PRODUCTO_INVALIDO"],
    ["un precio vacío", { precio: "" }, "PRECIO_INVALIDO"],
    ["un precio con letras", { precio: "mil" }, "PRECIO_INVALIDO"],
    ["un precio negativo", { precio: "-1" }, "PRECIO_INVALIDO"],
    ["un precioId que no es uuid", { precioId: "x" }, "IDENTIFICADOR_INVALIDO"],
  ])("%s se rechaza sin escribir", async (_caso, cambios, error) => {
    const { x, resultado } = planear({}, cambios);
    expect(await resultado).toEqual({ ok: false, error });
    expect(x.escrituras).toEqual([]);
  });

  it("el mismo precioId ya guardado con el mismo precio es una repetición: no cambia el precio", async () => {
    const r = await planear(
      { porId: fila(PRECIO_NUEVO, "9000.000000"), ultima: fila(PRECIO_NUEVO, "9000.000000") },
      { precio: "9000", precioIdEsperado: PRECIO_VIEJO },
    ).resultado;
    expect(r).toEqual({ ok: true, valor: SIN_CAMBIOS });
  });

  it.each([
    ["con otro precio", fila(PRECIO_NUEVO, "1.000000")],
    ["de otro producto", fila(PRECIO_NUEVO, "9000.000000", "5a4ebf6d-7182-43a4-bfc0-4b5c6d7e8f90")],
    ["de una sucursal", { ...fila(PRECIO_NUEVO, "9000.000000"), sucursalId: "s" } as FilaDePrecio],
    ["de una opción", { ...fila(PRECIO_NUEVO, "9000.000000"), opcionId: "o" } as FilaDePrecio],
  ])("un precioId ya usado %s es ID_REUTILIZADO", async (_caso, existente) => {
    const r = await planear({ porId: existente }, { precio: "9000" }).resultado;
    expect(r).toEqual({ ok: false, error: "ID_REUTILIZADO" });
  });
});

describe("aplicarLosDatos: escribe y audita un registro por campo", () => {
  const CAMBIO: CambioDeDatos = {
    nombre: { anterior: "Menú", nuevo: "Menú de verano" },
    precio: {
      anteriorId: PRECIO_VIEJO,
      anterior: "5000.000000",
      nuevoId: PRECIO_NUEVO,
      nuevo: "6000.000000",
    },
  };

  it("sin cambios no escribe ni audita", async () => {
    const x = montar();
    expect(await aplicarLosDatos(x.tx, CONTEXTO, COMBO, SIN_CAMBIOS)).toEqual({
      ok: true,
      valor: null,
    });
    expect(x.escrituras).toEqual([]);
  });

  it("cambia nombre y precio: renombra, inserta una fila nueva de la empresa y audita antes y después de cada uno", async () => {
    const x = montar();
    expect(await aplicarLosDatos(x.tx, CONTEXTO, COMBO, CAMBIO)).toEqual({ ok: true, valor: null });
    expect(x.escrituras).toEqual([
      "nombre",
      "auditoria:CONJUNTO_RENOMBRADO",
      "precio",
      "auditoria:CONJUNTO_PRECIO_CAMBIADO",
    ]);
    expect(x.renombrados).toEqual([
      { id: COMBO_ID, nombre: "Menú de verano", nombreClave: claveDeNombre("Menú de verano") },
    ]);
    expect(x.insertados).toEqual([
      {
        id: PRECIO_NUEVO,
        productoId: COMBO_ID,
        opcionId: null,
        sucursalId: null,
        precio: "6000.000000",
        unidadId: "UNIDAD",
        pasoMinimo: "1",
        ahora: CONTEXTO.ahora,
        cargadoPor: PERSONA,
      },
    ]);
    expect(x.auditoria).toEqual([
      {
        empresaId: EMPRESA,
        actorPersonaId: PERSONA,
        accion: "CONJUNTO_RENOMBRADO",
        entidad: "producto",
        entidadId: COMBO_ID,
        antes: { nombre: "Menú" },
        despues: { nombre: "Menú de verano" },
      },
      {
        empresaId: EMPRESA,
        actorPersonaId: PERSONA,
        accion: "CONJUNTO_PRECIO_CAMBIADO",
        entidad: "producto",
        entidadId: COMBO_ID,
        antes: { precioId: PRECIO_VIEJO, precio: "5000.000000" },
        despues: { precioId: PRECIO_NUEVO, precio: "6000.000000" },
      },
    ]);
  });

  it("solo el nombre: no toca los precios; solo el precio: no renombra", async () => {
    const a = montar();
    await aplicarLosDatos(a.tx, CONTEXTO, COMBO, { ...CAMBIO, precio: null });
    expect(a.escrituras).toEqual(["nombre", "auditoria:CONJUNTO_RENOMBRADO"]);
    const b = montar();
    await aplicarLosDatos(b.tx, CONTEXTO, COMBO, { ...CAMBIO, nombre: null });
    expect(b.escrituras).toEqual(["precio", "auditoria:CONJUNTO_PRECIO_CAMBIADO"]);
  });

  it("un precio sin fila anterior se audita con antes nulo en sus campos", async () => {
    const x = montar();
    await aplicarLosDatos(x.tx, CONTEXTO, COMBO, {
      nombre: null,
      precio: { anteriorId: null, anterior: null, nuevoId: PRECIO_NUEVO, nuevo: "1.000000" },
    });
    expect(x.auditoria[0]?.["antes"]).toEqual({ precioId: null, precio: null });
  });

  it("si el combo no está (renombrar no devuelve nada), no sigue ni audita: PRODUCTO_NO_ENCONTRADO", async () => {
    const x = montar({ renombraNulo: true });
    expect(await aplicarLosDatos(x.tx, CONTEXTO, COMBO, CAMBIO)).toEqual({
      ok: false,
      error: "PRODUCTO_NO_ENCONTRADO",
    });
    expect(x.escrituras).toEqual(["nombre"]);
  });

  it("si el precioId apareció en medio (otra transacción), no audita un precio que no escribió: ID_REUTILIZADO", async () => {
    const x = montar({ insertaNulo: true });
    expect(await aplicarLosDatos(x.tx, CONTEXTO, COMBO, { ...CAMBIO, nombre: null })).toEqual({
      ok: false,
      error: "ID_REUTILIZADO",
    });
    expect(x.auditoria).toEqual([]);
  });
});
