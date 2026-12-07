import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  anularLaDevolucion,
  devolverAlProveedor,
  fichaDeLaDevolucion,
  hojaDeDevolver,
  listarLasDevoluciones,
  type DependenciasDeDevolucionesAlProveedorWeb,
} from "../../src/composicion/devoluciones-al-proveedor-web";
import { crearConsultasDeStock } from "../../src/modulos/stock/publico";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { motivoDeRechazo } from "./compras-devoluciones-apoyo";

/**
 * Compras N4, «Devoluciones al proveedor» por la composición web, con una base real. Los casos de uso (`devolverAlProveedor`, `anularDevolucion`) ya tienen sus pruebas de servidor
 * (`compras-n4-devoluciones.test.ts`); ésta prueba lo que agrega la pantalla: la frontera (el pedido tal como lo manda el navegador), la sucursal que pone el servidor, la lista con su cursor y ficha,
 * y de punta a punta lo que pidió el dueño: IDEMPOTENCIA (el mismo envío dos veces, también a la vez: una devolución y una salida de stock; anular dos veces, un solo espejo), CONCURRENCIA (dos
 * devoluciones a la vez que juntas se pasan de lo que hay: con el control en «Avisar» y sin confirmar entra una sola), AISLAMIENTO entre empresas y sucursales y AUTORIZACIÓN en el servidor.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const RONDAS = 3;
const sinPermiso = (r: unknown) =>
  expect(r).toMatchObject({ ok: false, error: { codigo: "SIN_PERMISO" } });
const esGenerico = (r: unknown) =>
  expect(r).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });

describe.skipIf(base === null)("composición web: Devoluciones al proveedor", () => {
  let c: MontajeDeCompras;
  let d: DependenciasDeDevolucionesAlProveedorWeb;
  let motivo: string;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
    motivo = await motivoDeRechazo(c.dueno);
    d = {
      consultas: () => c.consultas,
      consultasDeStock: () =>
        crearConsultasDeStock({
          transacciones: c.entorno,
          reglas: c.reglas,
        }),
      casosDeUso: () => c.casos,
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa en N4 con un proveedor y 10 kg de harina (10000 g) recibidos y confirmados en un depósito normal. */
  const mundo = async () => {
    const x: EscenarioDeCompras = await c.escenario();
    valorDe(await c.casos.configurarCompras(x.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }));
    const harina = await c.articulo(x, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(x.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    const deposito = await c.deposito(x);
    const r = valorDe(
      await c.casos.registrarRecepcion(x.operador, {
        clave: nuevoId(),
        sucursalId: x.sucursal,
        proveedorId: proveedor,
        renglones: [
          {
            productoId: harina.producto,
            unidadDeCompraId: "KILOGRAMO",
            cantidad: "10",
            precioPor: "UNIDAD",
            unidadDePrecioId: "KILOGRAMO",
            precio: "1000",
          },
        ],
      }),
    );
    valorDe(
      await c.casos.confirmarRecepcion(x.gerente, {
        recepcionId: r.recepcionId,
        depositoId: deposito,
      }),
    );
    return { x, m: { harina, proveedor, deposito } };
  };
  type Montaje = Awaited<ReturnType<typeof mundo>>["m"];

  /** Lo que manda el navegador: sin sucursal (la pone el servidor). */
  const pedido = (m: Montaje, gramos: string, extra: Record<string, unknown> = {}) => ({
    clave: nuevoId(),
    proveedorId: m.proveedor,
    depositoId: m.deposito,
    motivoId: motivo,
    lineas: [{ productoId: m.harina.producto, cantidad: gramos }],
    ...extra,
  });
  const devolver = (x: EscenarioDeCompras, crudo: unknown, sucursal: string = x.sucursal) =>
    devolverAlProveedor(d, x.gerente, sucursal, crudo);
  const devoluciones = (m: Montaje) =>
    c.contar("select count(*) as n from devolucion_a_proveedor where proveedor_id = $1", [
      m.proveedor,
    ]);
  const salidas = (x: EscenarioDeCompras) =>
    c.contar(
      "select count(*) as n from movimiento_de_stock where empresa_id = $1 and origen_tipo = 'DEVOLUCION_A_PROVEEDOR'",
      [x.empresa],
    );
  const idDe = (r: Awaited<ReturnType<typeof devolver>>): string => {
    if (!r.ok) throw new Error("no se pudo devolver");
    return r.dato.devolucionId;
  };

  it("devolver: descuenta del depósito, la respuesta no trae nada interno de más y audita quién", async () => {
    const { x, m } = await mundo();
    const r = await devolver(x, pedido(m, "2500.5"));
    expect(r).toMatchObject({ ok: true, dato: { numero: 1, yaExistia: false } });
    if (!r.ok) return;
    expect(Object.keys(r.dato).sort()).toEqual(["devolucionId", "numero", "yaExistia"]);
    expect(await c.existencia(m.deposito, m.harina.articulo)).toBe("7499.5000");
    expect((await c.auditoria(x.empresa, "DEVOLUCION_REGISTRADA")).at(-1)).toMatchObject({
      actor_persona_id: x.personaDelGerente,
      entidad_id: r.dato.devolucionId,
    });
  });

  it("devolver NO acepta nada que el navegador invente: la empresa, la sucursal, un campo de más, cantidad como número o sin líneas es el genérico y no queda nada", async () => {
    const { x, m } = await mundo();
    esGenerico(await devolver(x, pedido(m, "10", { empresaId: x.empresa })));
    esGenerico(await devolver(x, pedido(m, "10", { sucursalId: x.otraSucursal })));
    esGenerico(
      await devolver(
        x,
        pedido(m, "10", { lineas: [{ productoId: m.harina.producto, cantidad: 10 }] }),
      ),
    );
    esGenerico(await devolver(x, pedido(m, "10", { lineas: [] })));
    esGenerico(await devolver(x, pedido(m, "10", { motivoId: "no-es-un-id" })));
    expect(await devoluciones(m)).toBe(0);
    expect(await salidas(x)).toBe(0);
  });

  it("el remito de devolución es opcional: si se manda, queda y la ficha lo dice; incompleto o con una fecha imposible es el genérico y no descuenta", async () => {
    const { x, m } = await mundo();
    esGenerico(await devolver(x, pedido(m, "10", { remito: { numero: "", fecha: "2026-11-30" } })));
    // La fecha del remito vacía o imposible es corregible: dice que la fecha no es válida (DEC-PAN-122).
    for (const fecha of ["", "2026-02-30"]) {
      expect(
        await devolver(x, pedido(m, "10", { remito: { numero: "R-1", fecha } })),
      ).toMatchObject({ ok: false, error: { codigo: "COMPRAS_FECHA_INVALIDA" } });
    }
    expect(await devoluciones(m)).toBe(0);
    const id = idDe(
      await devolver(x, pedido(m, "10", { remito: { numero: "R-0001", fecha: "2026-11-30" } })),
    );
    const ficha = await fichaDeLaDevolucion(d, x.gerente, x.sucursal, id);
    expect(ficha).toMatchObject({
      ok: true,
      dato: { remito: { numero: "R-0001", fecha: "2026-11-30" } },
    });
    const sinRemito = idDe(await devolver(x, pedido(m, "10")));
    expect(await fichaDeLaDevolucion(d, x.gerente, x.sucursal, sinRemito)).toMatchObject({
      ok: true,
      dato: { remito: null },
    });
  });

  it("la sucursal la pone el servidor: devolver en una sucursal que no es la del depósito es el genérico y no descuenta", async () => {
    const { x, m } = await mundo();
    esGenerico(await devolver(x, pedido(m, "10"), x.otraSucursal));
    expect(await c.existencia(m.deposito, m.harina.articulo)).toBe("10000.0000");
    expect(await devoluciones(m)).toBe(0);
  });

  it("I1: el mismo envío dos veces (misma clave) es UNA devolución y UNA salida de stock; con otro contenido, el genérico", async () => {
    const { x, m } = await mundo();
    const p = pedido(m, "1000");
    const primera = await devolver(x, p);
    const segunda = await devolver(x, p);
    expect(segunda).toMatchObject({ ok: true, dato: { yaExistia: true } });
    expect(idDe(segunda)).toBe(idDe(primera));
    expect(await devoluciones(m)).toBe(1);
    expect(await salidas(x)).toBe(1);
    expect(await c.existencia(m.deposito, m.harina.articulo)).toBe("9000.0000");
    esGenerico(await devolver(x, { ...p, lineas: [{ ...p.lineas[0], cantidad: "2000" }] }));
    expect(await salidas(x)).toBe(1);
  });

  it("I1 a la vez: el mismo envío disparado varias veces en paralelo (doble clic, reintento) deja UNA devolución y UNA salida", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { x, m } = await mundo();
      const p = pedido(m, "1000");
      const rs = await Promise.all(Array.from({ length: 4 }, () => devolver(x, p)));
      for (const r of rs) expect(r.ok).toBe(true);
      expect(new Set(rs.map(idDe)).size).toBe(1);
      expect(await devoluciones(m)).toBe(1);
      expect(await salidas(x)).toBe(1);
      expect(await c.existencia(m.deposito, m.harina.articulo)).toBe("9000.0000");
    }
  });

  it("C1: dos devoluciones distintas a la vez que juntas se pasan de lo que hay, con el control en «Avisar» (sin confirmar): entra una sola y la existencia no queda en negativo", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { x, m } = await mundo();
      await c.dueno.query(
        "insert into nivel_de_control (empresa_id, sucursal_id, control, nivel) values ($1, null, 'stock.existencia_negativa', 'AVISAR')",
        [x.empresa],
      );
      const rs = await Promise.all([
        devolver(x, pedido(m, "6000")),
        devolver(x, pedido(m, "6000")),
      ]);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(rs.filter((r) => !r.ok)).toHaveLength(1);
      expect(await c.existencia(m.deposito, m.harina.articulo)).toBe("4000.0000");
      expect(await devoluciones(m)).toBe(1);
      expect(await salidas(x)).toBe(1);
    }
  });

  it("anular: devuelve la mercadería con un espejo, deja la devolución «ANULADA» con su motivo y no se puede dos veces ni a la vez (un solo espejo)", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { x, m } = await mundo();
      const id = idDe(await devolver(x, pedido(m, "3000")));
      expect(await c.existencia(m.deposito, m.harina.articulo)).toBe("7000.0000");
      const rs = await Promise.all([
        anularLaDevolucion(d, x.gerente, { devolucionId: id, motivo: "Error de carga" }),
        anularLaDevolucion(d, x.administrador, { devolucionId: id, motivo: "Error de carga" }),
      ]);
      for (const r of rs) expect(r).toMatchObject({ ok: true, dato: { anulada: true } });
      expect(await c.existencia(m.deposito, m.harina.articulo)).toBe("10000.0000");
      expect(await c.auditoria(x.empresa, "DEVOLUCION_ANULADA")).toHaveLength(1);
      const ficha = await fichaDeLaDevolucion(d, x.gerente, x.sucursal, id);
      expect(ficha).toMatchObject({
        ok: true,
        dato: { estado: "ANULADA", motivoDeAnulacion: "Error de carga" },
      });
    }
  });

  it("anular sin motivo o sin permiso no hace nada: el motivo es obligatorio y el operador no anula", async () => {
    const { x, m } = await mundo();
    const id = idDe(await devolver(x, pedido(m, "3000")));
    esGenerico(await anularLaDevolucion(d, x.gerente, { devolucionId: id, motivo: " " }));
    sinPermiso(await anularLaDevolucion(d, x.operador, { devolucionId: id, motivo: "Error" }));
    esGenerico(
      await anularLaDevolucion(d, x.gerente, { devolucionId: id, motivo: "Error", extra: 1 }),
    );
    expect(await c.existencia(m.deposito, m.harina.articulo)).toBe("7000.0000");
  });

  it("AUTORIZACIÓN: el operador ve las devoluciones pero no devuelve; la hoja y la lista piden su permiso", async () => {
    const { x, m } = await mundo();
    sinPermiso(await devolverAlProveedor(d, x.operador, x.sucursal, pedido(m, "10")));
    sinPermiso(await hojaDeDevolver(d, x.operador, x.sucursal));
    expect(await listarLasDevoluciones(d, x.operador, x.sucursal, {})).toMatchObject({ ok: true });
    expect(await devoluciones(m)).toBe(0);
  });

  it("la lista y la ficha: de la sucursal que pone el servidor, de la más nueva a la más vieja, con cursor, con el proveedor, el motivo y las líneas con su producto; la ficha ajena no existe", async () => {
    const { x, m } = await mundo();
    const primera = idDe(await devolver(x, pedido(m, "100")));
    const segunda = idDe(await devolver(x, pedido(m, "200")));
    const lista = await listarLasDevoluciones(d, x.gerente, x.sucursal, {});
    expect(lista).toMatchObject({ ok: true });
    if (!lista.ok) return;
    expect(lista.dato.devoluciones.map((f) => f.devolucionId)).toEqual([segunda, primera]);
    expect(lista.dato.devoluciones[0]).toMatchObject({
      numero: 2,
      estado: "CONFIRMADA",
      renglones: 1,
    });
    expect(lista.dato.devoluciones[0]?.proveedor).not.toBeNull();
    expect(lista.dato.siguiente).toBeNull();
    // Otra sucursal de la misma empresa: no ve estas devoluciones.
    const otra = await listarLasDevoluciones(d, x.gerente, x.otraSucursal, {});
    expect(otra).toMatchObject({ ok: true, dato: { devoluciones: [] } });
    // Un cursor mal formado no se adivina: es el genérico.
    esGenerico(
      await listarLasDevoluciones(d, x.gerente, x.sucursal, { despues: "cualquier cosa" }),
    );
    const ficha = await fichaDeLaDevolucion(d, x.gerente, x.sucursal, primera);
    expect(ficha).toMatchObject({
      ok: true,
      dato: { numero: 1, estado: "CONFIRMADA", motivoDeAnulacion: null },
    });
    if (ficha.ok) {
      expect(ficha.dato.lineas.map((l) => ({ ...l, producto: typeof l.producto }))).toEqual([
        { numero: 1, producto: "string", cantidad: "100.0000", unidadId: "GRAMO" },
      ]);
    }
    esGenerico(await fichaDeLaDevolucion(d, x.gerente, x.otraSucursal, primera));
    esGenerico(await fichaDeLaDevolucion(d, x.gerente, x.sucursal, "no-es-un-id"));
  });

  it("AISLAMIENTO: una devolución de otra empresa no se ve, no se anula y no cuenta", async () => {
    const a = await mundo();
    const b = await mundo();
    const id = idDe(await devolver(a.x, pedido(a.m, "100")));
    esGenerico(await fichaDeLaDevolucion(d, b.x.gerente, b.x.sucursal, id));
    esGenerico(await anularLaDevolucion(d, b.x.gerente, { devolucionId: id, motivo: "Error" }));
    expect(await listarLasDevoluciones(d, b.x.gerente, b.x.sucursal, {})).toMatchObject({
      ok: true,
      dato: { devoluciones: [] },
    });
    expect(await c.existencia(a.m.deposito, a.m.harina.articulo)).toBe("9900.0000");
  });

  it("la hoja: ofrece los motivos de la lista del sistema y los depósitos activos de la sucursal (normal, rechazo y cuarentena) con lo que hay (sin lo que está en cero)", async () => {
    const { x, m } = await mundo();
    const rechazo = await c.deposito(x, { uso: "RECHAZO" });
    const vacio = await c.deposito(x, { uso: "CUARENTENA" });
    const recibida = valorDe(
      await c.casos.registrarRecepcion(x.operador, {
        clave: nuevoId(),
        sucursalId: x.sucursal,
        proveedorId: m.proveedor,
        renglones: [
          {
            productoId: m.harina.producto,
            unidadDeCompraId: "KILOGRAMO",
            cantidad: "3",
            precioPor: "UNIDAD",
            unidadDePrecioId: "KILOGRAMO",
            precio: "1000",
          },
        ],
        controles: [{ linea: 1, condicion: "RECHAZADA", observacion: "Vencida" }],
      }),
    );
    valorDe(
      await c.casos.confirmarRecepcion(x.gerente, {
        recepcionId: recibida.recepcionId,
        depositoId: m.deposito,
      }),
    );
    const hoja = await hojaDeDevolver(d, x.gerente, x.sucursal);
    expect(hoja).toMatchObject({ ok: true });
    if (!hoja.ok) return;
    expect(hoja.dato.motivos.map((o) => o.id)).toContain(motivo);
    const ids = hoja.dato.depositos.map((o) => o.id);
    expect(ids).toContain(rechazo);
    expect(ids).toContain(vacio);
    expect(ids).toContain(m.deposito);
    expect(hoja.dato.depositos.find((o) => o.id === m.deposito)?.productos).toEqual([
      expect.objectContaining({ productoId: m.harina.producto, existencia: "10000.0000" }),
    ]);
    expect(hoja.dato.depositos.find((o) => o.id === rechazo)?.productos).toEqual([
      expect.objectContaining({
        productoId: m.harina.producto,
        existencia: "3000.0000",
        unidadId: "GRAMO",
      }),
    ]);
    expect(hoja.dato.depositos.find((o) => o.id === vacio)?.productos).toEqual([]);
    // Otra sucursal de la empresa: no ve estos depósitos.
    const otra = await hojaDeDevolver(d, x.gerente, x.otraSucursal);
    expect(otra).toMatchObject({ ok: true });
    if (otra.ok) expect(otra.dato.depositos).toEqual([]);
  });
});
