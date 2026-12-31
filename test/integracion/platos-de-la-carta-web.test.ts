import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  guardarLaFotoDelPlato,
  moverElRenglon,
  verLosPlatos,
  type DependenciasDePlatosDeLaCartaWeb,
  type RenglonDeLaPantalla,
} from "../../src/composicion/platos-de-la-carta-web";
import { crearMemoriaDeLogos } from "../../src/capacidades/activos/memoria-de-logos";
import {
  montarCatalogo,
  precioDeBase,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";
import { nombreUnico } from "./unicos";

/**
 * Los platos de «Carta en línea» por secciones (DEC-CAT-048) contra una base real, por la composición (`platos-de-la-carta-web.ts`): la lectura (renglones en su orden, precio de la sucursal con la
 * regla de la carta pública, «Oculto» y los sin sección) y ↑/↓ sobre `ordenarRenglonesDeSeccion`. Críticos: el doble toque (una sola escritura y una sola auditoría), dos personas moviendo a la vez
 * (nunca un orden roto: la segunda se rechaza entera), el aislamiento (otra empresa no lee ni reordena) y el permiso.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("platos de la carta en línea", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let d: DependenciasDePlatosDeLaCartaWeb;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    d = {
      casosDeUso: () => c.casos,
      consultas: () => c.consultas,
      respuesta: { registrar: () => undefined },
      traedorDeImagen: () => ({
        traerImagenDelPortal: () => Promise.resolve({ ok: false, error: "OCUPADO" as const }),
      }),
      memoriaDeImagenes: () => crearMemoriaDeLogos(() => Date.now()),
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una sección con «Agua», «Té» y «Café» (con precio de empresa y uno propio en la sucursal), y un plato sin sección. */
  const ensayo = async () => {
    const e = await c.escenario();
    const seccion = randomUUID();
    await c.dueno.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, lower($3), 0)",
      [seccion, e.empresa, nombreUnico("Bebidas")],
    );
    const producto = async (nombre: string, conSeccion = true) => {
      const id = await productoDeBase(c.dueno, e.empresa, { nombre });
      if (conSeccion)
        await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
          id,
          seccion,
        ]);
      return id;
    };
    const p = {
      agua: await producto("Agua"),
      te: await producto("Té"),
      cafe: await producto("Café"),
      suelto: await producto("Soda", false),
    };
    await precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto: p.cafe,
      precio: "3300",
      desde: "2020-01-01T00:00:00Z",
    });
    await precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto: p.te,
      precio: "2000",
      desde: "2020-01-01T00:00:00Z",
    });
    await precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto: p.te,
      sucursal: e.sucursal,
      precio: "2500",
      desde: "2020-01-01T00:00:00Z",
    });
    return { e, seccion, p };
  };

  const nombres = (renglones: readonly RenglonDeLaPantalla[]) => renglones.map((r) => r.nombre);
  const verSeccion = async (x: Awaited<ReturnType<typeof ensayo>>, ctx = x.e.gerente) => {
    const r = await verLosPlatos(d, ctx, { sucursalId: x.e.sucursal, seccionId: x.seccion });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    const elegida = r.dato.elegida;
    if (elegida === null) throw new Error("sin sección elegida");
    return { ...r.dato, elegida };
  };
  const mover = (
    x: Awaited<ReturnType<typeof ensayo>>,
    vista: Awaited<ReturnType<typeof verSeccion>>,
    posicion: number,
    hacia: "SUBIR" | "BAJAR",
    ctx = x.e.gerente,
  ) =>
    moverElRenglon(d, ctx, {
      seccionId: x.seccion,
      versionDelOrden: vista.elegida.versionDelOrden,
      renglones: vista.elegida.renglones.map((r) => ({ tipo: r.tipo, id: r.id })),
      posicion,
      hacia,
    });
  const auditorias = async (e: EscenarioDeCatalogo) =>
    (await c.auditoria(e.empresa, "ORDEN_DE_CARTA_CAMBIADO")).length;

  it("lee la sección en orden alfabético, con el precio de la sucursal (la regla de la carta pública), «Sin precio» en null y la cantidad de cada chip; los sin sección aparte", async () => {
    const x = await ensayo();
    const vista = await verSeccion(x);
    expect(nombres(vista.elegida.renglones)).toEqual(["Agua", "Café", "Té"]);
    const precios = Object.fromEntries(
      vista.elegida.renglones.map((r) => [r.nombre, r.tipo === "PRODUCTO" ? r.precio : "?"]),
    );
    expect(precios).toEqual({ Agua: null, Café: "$ 3.300", Té: "$ 2.500" });
    expect(vista.secciones).toEqual([
      { id: x.seccion, nombre: expect.any(String) as string, cantidad: 3 },
    ]);
    expect(vista.sinSeccion).toBe(1);
    const sin = await verLosPlatos(d, x.e.gerente, { sucursalId: x.e.sucursal, seccionId: null });
    expect(sin.ok && sin.dato.elegida?.renglones.map((r) => r.nombre)).toEqual(["Soda"]);
    expect(sin.ok && sin.dato.elegida?.versionDelOrden).toBeNull();
  });

  it("«Oculto»: oculto en el local de la carta o en toda la empresa; oculto en OTRO local no", async () => {
    const x = await ensayo();
    valorDe(
      await c.casos.ocultarProducto(x.e.gerente, {
        productoId: x.p.agua,
        alcance: { tipo: "SUCURSAL", sucursalId: x.e.sucursal },
        oculto: true,
      }),
    );
    valorDe(
      await c.casos.ocultarProducto(x.e.gerente, {
        productoId: x.p.cafe,
        alcance: { tipo: "EMPRESA" },
        oculto: true,
      }),
    );
    valorDe(
      await c.casos.ocultarProducto(x.e.gerente, {
        productoId: x.p.te,
        alcance: { tipo: "SUCURSAL", sucursalId: x.e.otraSucursal },
        oculto: true,
      }),
    );
    const vista = await verSeccion(x);
    expect(
      Object.fromEntries(
        vista.elegida.renglones.map((r) => [r.nombre, r.tipo === "PRODUCTO" && r.oculto]),
      ),
    ).toEqual({ Agua: true, Café: true, Té: false });
  });

  it("↓ mueve un lugar y la lectura siguiente lo muestra en su nuevo orden, con UNA auditoría", async () => {
    const x = await ensayo();
    const vista = await verSeccion(x);
    expect(await mover(x, vista, 0, "BAJAR")).toEqual({ ok: true, dato: { yaEstaba: false } });
    const despues = await verSeccion(x);
    expect(nombres(despues.elegida.renglones)).toEqual(["Café", "Agua", "Té"]);
    expect(despues.elegida.versionDelOrden).toBe((vista.elegida.versionDelOrden ?? 0) + 1);
    expect(await auditorias(x.e)).toBe(1);
  });

  it("doble toque: la misma flecha con la misma vista dos veces es UN movimiento (la segunda, «ya estaba», sin escribir ni auditar)", async () => {
    const x = await ensayo();
    const vista = await verSeccion(x);
    const [uno, dos] = [await mover(x, vista, 2, "SUBIR"), await mover(x, vista, 2, "SUBIR")];
    expect(uno).toEqual({ ok: true, dato: { yaEstaba: false } });
    expect(dos).toEqual({ ok: true, dato: { yaEstaba: true } });
    expect(nombres((await verSeccion(x)).elegida.renglones)).toEqual(["Agua", "Té", "Café"]);
    expect(await auditorias(x.e)).toBe(1);
  });

  it("dos personas mueven a la vez desde la misma vista: gana una, la otra se rechaza ENTERA (el genérico) y el orden queda completo y válido", async () => {
    const x = await ensayo();
    const vista = await verSeccion(x);
    c.armarBarrera(2);
    const [a, b] = await Promise.all([
      mover(x, vista, 0, "BAJAR", x.e.gerente),
      mover(x, vista, 2, "SUBIR", x.e.administrador),
    ]);
    c.soltarBarrera();
    const resultados = [a, b];
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    const perdedor = resultados.find((r) => !r.ok);
    expect(perdedor !== undefined && !perdedor.ok && perdedor.error.codigo).toBe(GENERICO);
    const final = nombres((await verSeccion(x)).elegida.renglones);
    expect([...final].sort()).toEqual(["Agua", "Café", "Té"]);
    expect([
      ["Café", "Agua", "Té"],
      ["Agua", "Té", "Café"],
    ]).toContainEqual(final);
    expect(await auditorias(x.e)).toBe(1);
  });

  it("aislamiento: otra empresa no ve la sección ni la puede reordenar (el genérico), y nada cambia", async () => {
    const x = await ensayo();
    const otra = await c.escenario();
    const vista = await verSeccion(x);
    const ajena = await verLosPlatos(d, otra.gerente, {
      sucursalId: otra.sucursal,
      seccionId: x.seccion,
    });
    expect(ajena.ok && ajena.dato.elegida).toBeNull();
    expect(ajena.ok && ajena.dato.secciones.map((s) => s.id)).not.toContain(x.seccion);
    // Su sucursal tampoco: la de otra empresa es indistinguible de una inexistente.
    const conSucursalAjena = await verLosPlatos(d, otra.gerente, {
      sucursalId: x.e.sucursal,
      seccionId: x.seccion,
    });
    expect(conSucursalAjena.ok).toBe(false);
    const r = await mover(x, vista, 0, "BAJAR", otra.gerente);
    expect(!r.ok && r.error.codigo).toBe(GENERICO);
    expect(nombres((await verSeccion(x)).elegida.renglones)).toEqual(["Agua", "Café", "Té"]);
    expect(await auditorias(x.e)).toBe(0);
  });

  it("permiso: el operador (sin `productos.editar`) no puede mover ni cambiar la foto; nada cambia", async () => {
    const x = await ensayo();
    const vista = await verSeccion(x);
    const r = await mover(x, vista, 0, "BAJAR", x.e.operador);
    expect(r.ok).toBe(false);
    const foto = await guardarLaFotoDelPlato(
      d,
      x.e.operador,
      { productoId: x.p.agua, versionEsperada: 1 },
      { foto: "" },
    );
    expect(foto.ok).toBe(false);
    expect(await auditorias(x.e)).toBe(0);
  });

  it("un movimiento imposible (el primero hacia arriba, una posición fuera de la lista) es el genérico sin tocar nada", async () => {
    const x = await ensayo();
    const vista = await verSeccion(x);
    expect((await mover(x, vista, 0, "SUBIR")).ok).toBe(false);
    expect((await mover(x, vista, 9, "BAJAR")).ok).toBe(false);
    expect(await auditorias(x.e)).toBe(0);
  });
});
