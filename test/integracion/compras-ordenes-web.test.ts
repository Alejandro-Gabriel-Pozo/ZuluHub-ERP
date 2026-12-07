import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  anularLaOrden,
  crearLaOrden,
  fichaDeLaOrden,
  listarLasOrdenes,
  pedirLaOrden,
  type DependenciasDeOrdenesWeb,
} from "../../src/composicion/ordenes-web";
import { registrarLaRecepcion } from "../../src/composicion/recepciones-web";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";

/**
 * Compras N4, «Órdenes de compra» por la composición web, con una base real. Los casos de uso (`crearOrden`, `pedirOrden`, `anularOrden`) ya tienen sus pruebas de servidor (`compras-n4-ordenes.test.ts`); ésta
 * prueba lo que agrega la pantalla: la frontera (el pedido tal como lo manda el navegador), las lecturas con nombres y «cuánto llegó» calculado, y de punta a punta lo que pidió el dueño: IDEMPOTENCIA (el mismo envío
 * dos veces, también a la vez: una orden; pedir dos veces o a la vez: un solo número), CONCURRENCIA (dos órdenes pedidas a la vez no repiten número; anular y pedir a la vez dejan un estado consistente), AISLAMIENTO
 * entre empresas y sucursales, AUTORIZACIÓN en el servidor (el operador mira y no escribe; sin costos no ve precios) y recibir contra la orden por la frontera de recepciones.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const RONDAS = 3;
const sinPermiso = (r: unknown) =>
  expect(r).toMatchObject({ ok: false, error: { codigo: "SIN_PERMISO" } });
const esGenerico = (r: unknown) =>
  expect(r).toMatchObject({ ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } });

describe.skipIf(base === null)("composición web: Órdenes de compra", () => {
  let c: MontajeDeCompras;
  let d: DependenciasDeOrdenesWeb;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
    d = {
      consultas: () => c.consultas,
      casosDeUso: () => c.casos,
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa en N4 con un proveedor, dos productos en gramos y un depósito. */
  const mundo = async () => {
    const x: EscenarioDeCompras = await c.escenario();
    valorDe(await c.casos.configurarCompras(x.gerente, { nivel: "TRES_VIAS", versionEsperada: 1 }));
    const harina = (await c.articulo(x, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
    const azucar = (await c.articulo(x, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
    const proveedor = await c.proveedor(x.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    const deposito = await c.deposito(x);
    return { x, m: { harina, azucar, proveedor, deposito } };
  };
  type Montaje = Awaited<ReturnType<typeof mundo>>["m"];

  /** Lo que manda el navegador: 10 kg de harina con precio y 500 g de azúcar sin precio. */
  const pedido = (m: Montaje, x: EscenarioDeCompras, extra: Record<string, unknown> = {}) => ({
    clave: nuevoId(),
    proveedorId: m.proveedor,
    sucursalId: x.sucursal,
    entrega: null,
    lineas: [
      { productoId: m.harina, cantidad: "10000", precio: "1.5" },
      { productoId: m.azucar, cantidad: "500", precio: null },
    ],
    ...extra,
  });
  const crear = (x: EscenarioDeCompras, crudo: unknown) => crearLaOrden(d, x.gerente, crudo);
  const idDe = (r: Awaited<ReturnType<typeof crear>>): string => {
    if (!r.ok) throw new Error("no se pudo crear");
    return r.dato.ordenId;
  };
  const pedir = (x: EscenarioDeCompras, ordenId: string) => pedirLaOrden(d, x.gerente, { ordenId });
  const ordenes = (m: Montaje) =>
    c.contar("select count(*) as n from orden_de_compra where proveedor_id = $1", [m.proveedor]);
  const numeroDe = (r: Awaited<ReturnType<typeof pedir>>): number => {
    if (!r.ok) throw new Error("no se pudo pedir");
    return r.dato.numero;
  };

  it("crear: queda en BORRADOR sin número, la respuesta no trae nada interno de más, «sin precio» queda null (nunca cero) y audita", async () => {
    const { x, m } = await mundo();
    const r = await crear(x, pedido(m, x));
    expect(r).toMatchObject({ ok: true, dato: { yaExistia: false } });
    if (!r.ok) return;
    expect(Object.keys(r.dato).sort()).toEqual(["ordenId", "yaExistia"]);
    const fila = (
      await c.filas<{ estado: string; numero: number | null }>(
        "select estado, numero from orden_de_compra where id = $1",
        [r.dato.ordenId],
      )
    )[0];
    expect(fila).toEqual({ estado: "BORRADOR", numero: null });
    const precios = await c.filas<{ producto_id: string; precio: string | null }>(
      "select producto_id, precio_unitario::text as precio from linea_de_orden where orden_id = $1 order by numero",
      [r.dato.ordenId],
    );
    expect(precios.map((p) => p.precio)).toEqual(["1.500000", null]);
    expect((await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_CREADA")).at(-1)).toMatchObject({
      actor_persona_id: x.personaDelGerente,
      entidad_id: r.dato.ordenId,
    });
  });

  it("crear NO acepta nada que el navegador invente: empresa, estado, número, descripción, cantidades como number o una fecha mal escrita son el genérico y no queda nada", async () => {
    const { x, m } = await mundo();
    for (const extra of [
      { empresaId: x.empresa },
      { estado: "PEDIDA" },
      { numero: 1 },
      { lineas: [{ productoId: m.harina, cantidad: 10, precio: null }] },
      { lineas: [{ productoId: m.harina, cantidad: "1", precio: null, descripcion: "x" }] },
      { lineas: [] },
    ]) {
      esGenerico(await crear(x, pedido(m, x, extra)));
    }
    // La fecha de entrega mal escrita es corregible: dice que la fecha no es válida (DEC-PAN-122).
    expect(await crear(x, pedido(m, x, { entrega: "10/12/2026" }))).toMatchObject({
      ok: false,
      error: { codigo: "COMPRAS_FECHA_INVALIDA" },
    });
    expect(await ordenes(m)).toBe(0);
  });

  it("autorización en el servidor: el operador mira (lista y detalle) pero no crea, no pide y no anula; el gerente sí", async () => {
    const { x, m } = await mundo();
    sinPermiso(await crearLaOrden(d, x.operador, pedido(m, x)));
    expect(await ordenes(m)).toBe(0);
    const ordenId = idDe(await crear(x, pedido(m, x)));
    sinPermiso(await pedirLaOrden(d, x.operador, { ordenId }));
    sinPermiso(await anularLaOrden(d, x.operador, { ordenId, motivo: "Se equivocó" }));
    expect(
      await c.filas<{ estado: string }>("select estado from orden_de_compra where id = $1", [
        ordenId,
      ]),
    ).toEqual([{ estado: "BORRADOR" }]);
    const lista = await listarLasOrdenes(d, x.operador, {});
    expect(lista).toMatchObject({ ok: true });
    expect(lista.ok && lista.dato.ordenes.map((o) => o.ordenId)).toContain(ordenId);
    expect(await fichaDeLaOrden(d, x.operador, ordenId, false)).toMatchObject({ ok: true });
  });

  it("los precios solo salen si se piden con costos: sin ellos la línea no trae el campo; con ellos, «sin precio» es null", async () => {
    const { x, m } = await mundo();
    const ordenId = idDe(await crear(x, pedido(m, x)));
    const sin = await fichaDeLaOrden(d, x.operador, ordenId, false);
    expect(sin.ok && sin.dato.lineas.every((l) => !("precio" in l))).toBe(true);
    const con = await fichaDeLaOrden(d, x.gerente, ordenId, true);
    expect(con.ok && con.dato.lineas.map((l) => l.precio)).toEqual(["1.500000", null]);
    // Pedir precios exige además `costos.ver` en el servidor: el operador no los consigue aunque los pida.
    sinPermiso(await fichaDeLaOrden(d, x.operador, ordenId, true));
  });

  it("la ficha trae el proveedor y el producto con su nombre, la unidad base y lo que falta recibir; la lista, el proveedor", async () => {
    const { x, m } = await mundo();
    const ordenId = idDe(await crear(x, pedido(m, x)));
    const ficha = await fichaDeLaOrden(d, x.gerente, ordenId, true);
    expect(ficha).toMatchObject({
      ok: true,
      dato: {
        estado: "BORRADOR",
        numero: null,
        cobertura: "SIN_RECIBIR",
        sucursalDestinoId: x.sucursal,
      },
    });
    if (!ficha.ok) return;
    expect(typeof ficha.dato.proveedor).toBe("string");
    expect(ficha.dato.lineas.map((l) => [l.unidad, l.cantidadPedida, l.cantidadPendiente])).toEqual(
      [
        ["GRAMO", "10000.0000", "10000"],
        ["GRAMO", "500.0000", "500"],
      ],
    );
    expect(ficha.dato.lineas.every((l) => typeof l.producto === "string")).toBe(true);
    const lista = await listarLasOrdenes(d, x.gerente, {});
    expect(lista.ok && lista.dato.ordenes.find((o) => o.ordenId === ordenId)).toMatchObject({
      numero: null,
      estado: "BORRADOR",
      cobertura: "SIN_RECIBIR",
    });
  });

  it("I1: el mismo envío dos veces (doble toque, reintento) es UNA orden y UNA auditoría; la segunda dice yaExistia; la misma clave con otro contenido se rechaza", async () => {
    const { x, m } = await mundo();
    const mismo = pedido(m, x);
    const primera = await crear(x, mismo);
    const antes = (await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_CREADA")).length;
    const segunda = await crear(x, mismo);
    expect(segunda).toMatchObject({ ok: true, dato: { ordenId: idDe(primera), yaExistia: true } });
    expect(await ordenes(m)).toBe(1);
    expect((await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_CREADA")).length).toBe(antes);
    esGenerico(
      await crear(x, {
        ...mismo,
        lineas: [{ productoId: m.harina, cantidad: "1", precio: null }],
      }),
    );
    expect(await ordenes(m)).toBe(1);
  });

  it("I2: el mismo envío a la vez (varias rondas) deja UNA orden y UNA auditoría", async () => {
    for (let i = 0; i < RONDAS; i++) {
      const { x, m } = await mundo();
      const mismo = pedido(m, x);
      const antes = (await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_CREADA")).length;
      const r = await Promise.all([crear(x, mismo), crear(x, mismo), crear(x, mismo)]);
      expect(r.every((v) => v.ok)).toBe(true);
      expect(new Set(r.map(idDe)).size).toBe(1);
      expect(r.filter((v) => v.ok && !v.dato.yaExistia)).toHaveLength(1);
      expect(await ordenes(m)).toBe(1);
      expect((await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_CREADA")).length).toBe(antes + 1);
    }
  });

  it("pedir: asigna el número, queda PEDIDA y audita; pedir otra vez devuelve el MISMO número sin escribir ni auditar de nuevo", async () => {
    const { x, m } = await mundo();
    const ordenId = idDe(await crear(x, pedido(m, x)));
    const primera = await pedir(x, ordenId);
    expect(primera).toMatchObject({ ok: true, dato: { yaEstaba: false } });
    const numero = numeroDe(primera);
    const auditadas = (await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_PEDIDA")).length;
    const segunda = await pedir(x, ordenId);
    expect(segunda).toEqual({ ok: true, dato: { numero, yaEstaba: true } });
    expect((await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_PEDIDA")).length).toBe(auditadas);
    const ficha = await fichaDeLaOrden(d, x.gerente, ordenId, false);
    expect(ficha).toMatchObject({ ok: true, dato: { estado: "PEDIDA", numero } });
  });

  it("I3/C1: pedir la misma orden a la vez deja UN número y UNA auditoría; dos órdenes pedidas a la vez no repiten número", async () => {
    for (let i = 0; i < RONDAS; i++) {
      const { x, m } = await mundo();
      const ordenId = idDe(await crear(x, pedido(m, x)));
      const antes = (await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_PEDIDA")).length;
      const r = await Promise.all([pedir(x, ordenId), pedir(x, ordenId), pedir(x, ordenId)]);
      expect(new Set(r.map(numeroDe)).size).toBe(1);
      expect(r.filter((v) => v.ok && !v.dato.yaEstaba)).toHaveLength(1);
      expect((await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_PEDIDA")).length).toBe(antes + 1);
      const otra = idDe(await crear(x, pedido(m, x)));
      const otra2 = idDe(await crear(x, pedido(m, x)));
      const numeros = (await Promise.all([pedir(x, otra), pedir(x, otra2)])).map(numeroDe);
      expect(new Set([...numeros, numeroDe(await pedir(x, ordenId))]).size).toBe(3);
    }
  });

  it("una orden pedida no se vuelve a crear ni cambia: los datos quedan como se pidieron", async () => {
    const { x, m } = await mundo();
    const mismo = pedido(m, x);
    const ordenId = idDe(await crear(x, mismo));
    numeroDe(await pedir(x, ordenId));
    // Repetir el envío original después de pedir devuelve la misma orden, sin tocarla.
    expect(await crear(x, mismo)).toMatchObject({ ok: true, dato: { ordenId, yaExistia: true } });
    const lineas = await c.filas<{ n: string }>(
      "select count(*) as n from linea_de_orden where orden_id = $1",
      [ordenId],
    );
    expect(Number(lineas[0]?.n)).toBe(2);
  });

  it("anular: pide motivo (sin él, el genérico), deja quién y cuándo, nada se borra; repetirlo no escribe ni audita de nuevo", async () => {
    const { x, m } = await mundo();
    const ordenId = idDe(await crear(x, pedido(m, x)));
    esGenerico(await anularLaOrden(d, x.gerente, { ordenId, motivo: "" }));
    esGenerico(await anularLaOrden(d, x.gerente, { ordenId }));
    expect(await anularLaOrden(d, x.gerente, { ordenId, motivo: "Se pidió dos veces" })).toEqual({
      ok: true,
      dato: { yaEstaba: false },
    });
    const auditadas = (await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_ANULADA")).length;
    expect(await anularLaOrden(d, x.gerente, { ordenId, motivo: "Se pidió dos veces" })).toEqual({
      ok: true,
      dato: { yaEstaba: true },
    });
    expect((await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_ANULADA")).length).toBe(auditadas);
    expect(await ordenes(m)).toBe(1);
    const ficha = await fichaDeLaOrden(d, x.gerente, ordenId, false);
    expect(ficha).toMatchObject({ ok: true, dato: { estado: "ANULADA" } });
    // Una anulada no se pide.
    esGenerico(await pedir(x, ordenId));
  });

  it("anular y pedir a la vez dejan la orden ANULADA, con una sola anulación y como mucho un pedido (el número solo existe si se alcanzó a pedir)", async () => {
    for (let i = 0; i < RONDAS; i++) {
      const { x, m } = await mundo();
      const ordenId = idDe(await crear(x, pedido(m, x)));
      await Promise.all([
        pedir(x, ordenId),
        anularLaOrden(d, x.gerente, { ordenId, motivo: "Carrera" }),
      ]);
      const fila = (
        await c.filas<{ estado: string; numero: number | null }>(
          "select estado, numero from orden_de_compra where id = $1",
          [ordenId],
        )
      )[0];
      // Pedir y después anular, o anular y después pedir (que ya no puede): en los dos órdenes queda ANULADA, una sola anulación y, como mucho, un pedido.
      expect(fila?.estado).toBe("ANULADA");
      const pedidas = (await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_PEDIDA")).filter(
        (a) => a.entidad_id === ordenId,
      ).length;
      const anuladas = (await c.auditoria(x.empresa, "ORDEN_DE_COMPRA_ANULADA")).filter(
        (a) => a.entidad_id === ordenId,
      ).length;
      expect(anuladas).toBe(1);
      expect(pedidas).toBeLessThanOrEqual(1);
      expect(fila?.numero !== null).toBe(pedidas === 1);
    }
  });

  it("aislamiento: una orden de otra empresa no se ve, no se pide y no se anula, y no aparece en la lista; el alcance de sucursales la esconde al operador", async () => {
    const a = await mundo();
    const b = await mundo();
    const ordenA = idDe(await crear(a.x, pedido(a.m, a.x)));
    esGenerico(await fichaDeLaOrden(d, b.x.gerente, ordenA, false));
    esGenerico(await pedirLaOrden(d, b.x.gerente, { ordenId: ordenA }));
    esGenerico(await anularLaOrden(d, b.x.gerente, { ordenId: ordenA, motivo: "ajena" }));
    const listaB = await listarLasOrdenes(d, b.x.gerente, {});
    expect(listaB.ok && listaB.dato.ordenes).toEqual([]);
    expect(
      await c.filas<{ estado: string }>("select estado from orden_de_compra where id = $1", [
        ordenA,
      ]),
    ).toEqual([{ estado: "BORRADOR" }]);
    // Una orden con destino en otra sucursal no la ve el operador (asignado a «Casa central»).
    const enNorte = idDe(await crear(a.x, pedido(a.m, a.x, { sucursalId: a.x.otraSucursal })));
    esGenerico(await fichaDeLaOrden(d, a.x.operador, enNorte, false));
    const listaOp = await listarLasOrdenes(d, a.x.operador, {});
    expect(listaOp.ok && listaOp.dato.ordenes.map((o) => o.ordenId)).toEqual([ordenA]);
  });

  it("sin el nivel de tres vías la empresa no puede crear órdenes: dice que hay que activar ese nivel (DEC-PAN-122) y no queda nada", async () => {
    const x = await c.escenario();
    const harina = (await c.articulo(x, { unidadBase: "GRAMO", dimension: "MASA" })).producto;
    const proveedor = await c.proveedor(x.operador);
    const r = await crear(x, {
      clave: nuevoId(),
      proveedorId: proveedor,
      sucursalId: x.sucursal,
      lineas: [{ productoId: harina, cantidad: "1", precio: null }],
    });
    expect(r).toMatchObject({
      ok: false,
      error: { codigo: "COMPRAS_NIVEL_SIN_ORDEN_Y_RECEPCION" },
    });
    expect(await ordenes({ proveedor } as Montaje)).toBe(0);
  });

  it("cuánto llegó se CALCULA con lo recibido confirmado: sin recibir → recibida parcial → recibida; recibir contra la orden pasa por la frontera de recepciones; el exceso no pasa sin confirmar", async () => {
    const { x, m } = await mundo();
    const ordenId = idDe(await crear(x, pedido(m, x)));
    numeroDe(await pedir(x, ordenId));
    const recibirContra = async (kilos: string, lineaDeOrden: number, producto: string) =>
      registrarLaRecepcion(
        {
          consultas: () => c.consultas,
          casosDeUso: () => c.casos,
          respuesta: { registrar: () => undefined },
        },
        x.operador,
        x.sucursal,
        {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          renglones: [{ productoId: producto, unidadDeCompraId: "KILOGRAMO", cantidad: kilos }],
          contraOrden: [{ linea: 1, ordenId, lineaDeOrden }],
        },
      );
    const cobertura = async () => {
      const f = await fichaDeLaOrden(d, x.gerente, ordenId, false);
      if (!f.ok) throw new Error("sin ficha");
      return f.dato;
    };
    expect((await cobertura()).cobertura).toBe("SIN_RECIBIR");
    // Registrar la recepción no mueve lo recibido: recién al confirmar entra al saldo.
    const primera = await recibirContra("4", 1, m.harina);
    expect(primera).toMatchObject({ ok: true });
    expect((await cobertura()).cobertura).toBe("SIN_RECIBIR");
    if (primera.ok) {
      valorDe(
        await c.casos.confirmarRecepcion(x.gerente, {
          recepcionId: primera.dato.recepcionId,
          depositoId: m.deposito,
        }),
      );
    }
    const parcial = await cobertura();
    expect(parcial.cobertura).toBe("RECIBIDA_PARCIAL");
    expect(parcial.lineas.map((l) => [l.cantidadRecibida, l.cantidadPendiente])).toEqual([
      ["4000.0000", "6000"],
      ["0.0000", "500"],
    ]);
    const lista = await listarLasOrdenes(d, x.gerente, {});
    expect(lista.ok && lista.dato.ordenes.find((o) => o.ordenId === ordenId)?.cobertura).toBe(
      "RECIBIDA_PARCIAL",
    );
    // Lo que falta, completo, deja la orden «Recibida».
    const resto = await recibirContra("6", 1, m.harina);
    const azucar = await registrarLaRecepcion(
      {
        consultas: () => c.consultas,
        casosDeUso: () => c.casos,
        respuesta: { registrar: () => undefined },
      },
      x.operador,
      x.sucursal,
      {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        renglones: [{ productoId: m.azucar, unidadDeCompraId: "GRAMO", cantidad: "500" }],
        contraOrden: [{ linea: 1, ordenId, lineaDeOrden: 2 }],
      },
    );
    for (const r of [resto, azucar]) {
      if (!r.ok) throw new Error("no se pudo recibir");
      valorDe(
        await c.casos.confirmarRecepcion(x.gerente, {
          recepcionId: r.dato.recepcionId,
          depositoId: m.deposito,
        }),
      );
    }
    const completa = await cobertura();
    expect(completa.cobertura).toBe("RECIBIDA");
    expect(completa.lineas.map((l) => l.cantidadPendiente)).toEqual(["0", "0"]);
  });

  it("se recibe en CUALQUIER sucursal con alcance (decisión del dueño, 01/12/2026): una orden con destino A se recibe en B, el stock entra en el depósito de B, la recepción guarda B, la orden queda «Recibida parcial»; sin alcance sobre B, rechazo", async () => {
    const { x, m } = await mundo();
    const ordenId = idDe(await crear(x, pedido(m, x, { sucursalId: x.sucursal })));
    numeroDe(await pedir(x, ordenId));
    const depositoDeB = await c.deposito({ ...x, sucursal: x.otraSucursal });
    const dependencias = {
      consultas: () => c.consultas,
      casosDeUso: () => c.casos,
      respuesta: { registrar: () => undefined },
    };
    const crudo = () => ({
      clave: nuevoId(),
      proveedorId: m.proveedor,
      renglones: [{ productoId: m.harina, unidadDeCompraId: "KILOGRAMO", cantidad: "4" }],
      contraOrden: [{ linea: 1, ordenId, lineaDeOrden: 1 }],
    });
    // El operador solo tiene alcance sobre «Casa central»: recibir en «Norte» se rechaza y no queda nada.
    esGenerico(await registrarLaRecepcion(dependencias, x.operador, x.otraSucursal, crudo()));
    expect(
      await c.contar("select count(*) as n from recepcion where proveedor_id = $1", [m.proveedor]),
    ).toBe(0);
    // El gerente (todas las sucursales) recibe en B la orden de A.
    const r = await registrarLaRecepcion(dependencias, x.gerente, x.otraSucursal, crudo());
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    const fila = (
      await c.filas<{ sucursal_id: string }>("select sucursal_id from recepcion where id = $1", [
        r.dato.recepcionId,
      ])
    )[0];
    expect(fila?.sucursal_id).toBe(x.otraSucursal);
    valorDe(
      await c.casos.confirmarRecepcion(x.gerente, {
        recepcionId: r.dato.recepcionId,
        depositoId: depositoDeB,
      }),
    );
    expect(
      Number(
        await c.existencia(
          depositoDeB,
          (
            await c.filas<{ id: string }>(
              "select id from articulo_de_stock where producto_id = $1",
              [m.harina],
            )
          )[0]?.id ?? "",
        ),
      ),
    ).toBe(4000);
    expect(
      Number(
        await c.existencia(
          m.deposito,
          (
            await c.filas<{ id: string }>(
              "select id from articulo_de_stock where producto_id = $1",
              [m.harina],
            )
          )[0]?.id ?? "",
        ),
      ),
    ).toBe(0);
    const ficha = await fichaDeLaOrden(d, x.gerente, ordenId, false);
    expect(ficha).toMatchObject({
      ok: true,
      dato: { cobertura: "RECIBIDA_PARCIAL", sucursalDestinoId: x.sucursal },
    });
    // Aislamiento por empresa intacto: otra empresa no ve ni recibe contra esta orden.
    const otra = await mundo();
    esGenerico(await fichaDeLaOrden(d, otra.x.gerente, ordenId, false));
    esGenerico(
      await registrarLaRecepcion(dependencias, otra.x.gerente, otra.x.sucursal, {
        ...crudo(),
        proveedorId: otra.m.proveedor,
      }),
    );
  });

  it("el operador ve y recibe TODAS las órdenes PEDIDAS de su empresa (dueño, 01/12/2026) aunque el destino sea otra sucursal, sin precios; los borradores y las anuladas de otro destino siguen fuera de su vista; anular y pedir siguen siendo del gerente", async () => {
    const { x, m } = await mundo();
    const enNorte = pedido(m, x, { sucursalId: x.otraSucursal });
    const pedidaEnNorte = idDe(await crear(x, enNorte));
    numeroDe(await pedir(x, pedidaEnNorte));
    const sinDestino = idDe(await crear(x, pedido(m, x, { sucursalId: null })));
    numeroDe(await pedir(x, sinDestino));
    const borradorEnNorte = idDe(await crear(x, pedido(m, x, { sucursalId: x.otraSucursal })));
    const anuladaEnNorte = idDe(await crear(x, pedido(m, x, { sucursalId: x.otraSucursal })));
    valorDe(await c.casos.anularOrden(x.gerente, { ordenId: anuladaEnNorte, motivo: "Prueba" }));
    const lista = await listarLasOrdenes(d, x.operador, {});
    const ids = lista.ok ? lista.dato.ordenes.map((o) => o.ordenId) : [];
    expect(ids.sort()).toEqual([pedidaEnNorte, sinDestino].sort());
    expect(ids).not.toContain(borradorEnNorte);
    expect(ids).not.toContain(anuladaEnNorte);
    for (const oculta of [borradorEnNorte, anuladaEnNorte]) {
      esGenerico(await fichaDeLaOrden(d, x.operador, oculta, false));
    }
    const ficha = await fichaDeLaOrden(d, x.operador, pedidaEnNorte, false);
    expect(ficha).toMatchObject({ ok: true, dato: { estado: "PEDIDA" } });
    expect(ficha.ok && ficha.dato.lineas.every((l) => !("precio" in l))).toBe(true);
    sinPermiso(await fichaDeLaOrden(d, x.operador, pedidaEnNorte, true));
    sinPermiso(await anularLaOrden(d, x.operador, { ordenId: pedidaEnNorte, motivo: "No puede" }));
    // Recibe en su sucursal («Casa central») contra la orden con destino «Norte».
    const recibida = await registrarLaRecepcion(
      {
        consultas: () => c.consultas,
        casosDeUso: () => c.casos,
        respuesta: { registrar: () => undefined },
      },
      x.operador,
      x.sucursal,
      {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        renglones: [{ productoId: m.harina, unidadDeCompraId: "KILOGRAMO", cantidad: "1" }],
        contraOrden: [{ linea: 1, ordenId: pedidaEnNorte, lineaDeOrden: 1 }],
      },
    );
    expect(recibida).toMatchObject({ ok: true });
    // Otra empresa no ve nada de esto.
    const otra = await mundo();
    const listaOtra = await listarLasOrdenes(d, otra.x.operador, {});
    expect(listaOtra.ok && listaOtra.dato.ordenes).toEqual([]);
    esGenerico(await fichaDeLaOrden(d, otra.x.operador, pedidaEnNorte, false));
  });

  it("el vínculo con una línea de la orden de otro proveedor o con una orden que no existe se rechaza y no deja recepción", async () => {
    const { x, m } = await mundo();
    const ordenId = idDe(await crear(x, pedido(m, x)));
    numeroDe(await pedir(x, ordenId));
    const otroProveedor = await c.proveedor(x.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    const dependencias = {
      consultas: () => c.consultas,
      casosDeUso: () => c.casos,
      respuesta: { registrar: () => undefined },
    };
    const intento = (proveedorId: string, vinculo: Record<string, unknown>) =>
      registrarLaRecepcion(dependencias, x.operador, x.sucursal, {
        clave: nuevoId(),
        proveedorId,
        renglones: [{ productoId: m.harina, unidadDeCompraId: "KILOGRAMO", cantidad: "1" }],
        contraOrden: [vinculo],
      });
    esGenerico(await intento(otroProveedor, { linea: 1, ordenId, lineaDeOrden: 1 }));
    esGenerico(await intento(m.proveedor, { linea: 1, ordenId: nuevoId(), lineaDeOrden: 1 }));
    esGenerico(await intento(m.proveedor, { linea: 1, ordenId, lineaDeOrden: 9 }));
    esGenerico(
      await intento(m.proveedor, { linea: 1, ordenId, lineaDeOrden: 1, confirmoExceso: true }),
    );
    expect(
      await c.contar("select count(*) as n from recepcion where proveedor_id = $1", [
        otroProveedor,
      ]),
    ).toBe(0);
    expect(
      await c.contar("select count(*) as n from recepcion where proveedor_id = $1", [m.proveedor]),
    ).toBe(0);
  });
});
