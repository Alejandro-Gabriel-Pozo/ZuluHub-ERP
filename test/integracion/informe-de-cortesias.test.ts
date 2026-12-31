import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { ayudantesDeCuentaCorriente } from "./ventas-a-cuenta-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * Las cortesías de ventas contra una base real (DEC-VEN-182 y 192): solo quien tiene `cortesias.dar` puede dejar una línea en $ 0, y un rechazo no escribe nada; el reporte dice quién, cuándo, qué y cuánto por día y persona;
 * unir mesas no cambia quién regaló; repetir no duplica; lo anulado no cuenta y no se cruza entre sucursales ni empresas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("cortesías de ventas", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let gratis: string;
  let proxima = 0;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { conexiones: 8, cuentaCorriente: true });
    e = await m.escenario();
    gratis = await m.productoVendible(e.empresa, "0");
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const mesa = async () => {
    const n = ++proxima;
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero: n,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((n - 1) % 7) * 2,
        fila: 1 + Math.floor((n - 1) / 7) * 2,
      }),
    );
    return valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
  };
  const cuenta = async (contexto = e.gerente) => {
    const id = nuevoId();
    valorDe(await m.casos.abrirCuenta(contexto, { cuentaId: id, sucursalId: e.sucursal }));
    return id;
  };
  const linea = (cuentaId: string, productoId: string, lineaId = nuevoId()) => ({
    cuentaId,
    lineaId,
    productoId,
    opcionIds: [],
    cantidad: "2",
    confirmaciones: ["VENTA_A_CERO"],
  });
  const cerrar = (cuentaId: string, contexto = e.gerente, ejemplarId = nuevoId()) =>
    m.casos.cerrarCuenta(contexto, { cuentaId, ejemplarId, confirmaciones: ["VENTA_A_CERO"] });
  const jornada = async () => {
    const [fila] = await m.filas<{ f: string }>(
      "select fecha_negocio::text as f from jornada_de_sucursal where sucursal_id = $1",
      [e.sucursal],
    );
    return fila?.f as string;
  };
  const reporte = async (contexto = e.gerente, sucursalId: string = e.sucursal) =>
    m.consultas.informeDeCortesias(contexto, {
      sucursalId,
      desde: await jornada(),
      hasta: await jornada(),
    });
  const lineas = (cuentaId: string) =>
    m.filas("select id from linea_cuenta where cuenta_id = $1", [cuentaId]);

  /** Vende como el operador, pero con un rol propio al que la empresa no le dio `cortesias.dar`. */
  const sinCortesias = () =>
    personaConRolPropio(m.dueno, {
      empresa: e.empresa,
      sucursal: e.sucursal,
      acciones: [
        "mesas.ver",
        "ventas.ver",
        "cuentas.abrir",
        "cuentas.agregar_linea",
        "cuentas.cerrar",
        "tickets.cobrar",
        "cuenta_corriente.cargar_a_cuenta",
      ],
      ahora: e.gerente.ahora,
    });
  const escrito = async (cuentaId: string) =>
    m.contar(
      "select (select count(*) from cuenta_consumo where id = $1) + (select count(*) from linea_cuenta where cuenta_id = $1) as n",
      [cuentaId],
    );
  const lineasDe = (productos: readonly string[]) =>
    productos.map((productoId) => ({
      lineaId: nuevoId(),
      productoId,
      opcionIds: [],
      cantidad: "1",
    }));
  const esperado = { ok: false, error: "SIN_PERMISO_DE_CORTESIA" };

  it("sin el permiso no se deja una línea en $ 0 en el mostrador ni en el salón y no se escribe nada; el operador de fábrica sí", async () => {
    const quien = await sinCortesias();
    const c = await cuenta(quien);
    expect(await m.casos.agregarLinea(quien, linea(c, gratis))).toEqual(esperado);
    const deMesa = await mesa();
    expect(await m.salon.agregarAlPedido(quien, linea(deMesa, gratis))).toEqual(esperado);
    expect(await lineas(c)).toEqual([]);
    expect(await lineas(deMesa)).toEqual([]);
    // Lo que tiene precio lo sigue cargando como siempre.
    valorDe(await m.casos.agregarLinea(quien, linea(c, e.producto)));
    valorDe(await m.casos.agregarLinea(e.operador, linea(await cuenta(e.operador), gratis)));
  });

  it("venta rápida y venta a cuenta: con una línea a $ 0 entre las pagas se rechaza entera", async () => {
    const quien = await sinCortesias();
    const caja = await m.cajaAbierta(e);
    const total = { moneda: "ARS", monto: "1000.00" };
    const rapida = {
      claveIdempotencia: nuevaClave(),
      cuentaId: nuevoId(),
      ejemplarId: nuevoId(),
      sucursalId: e.sucursal,
      lineas: lineasDe([e.producto, gratis]),
      totalEsperado: total,
      confirmaciones: ["VENTA_A_CERO"],
      cobro: {
        cajaId: caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios["EFECTIVO"] as string,
            cuentaDeCobroId: null,
            importe: total,
          },
        ],
      },
    };
    expect(await m.casos.venderYCobrar(quien, rapida)).toEqual(esperado);
    expect(await escrito(rapida.cuentaId)).toBe(0);
    const aCuenta = {
      cuentaId: nuevoId(),
      ejemplarId: nuevoId(),
      sucursalId: e.sucursal,
      lineas: lineasDe([e.producto, gratis]),
      totalEsperado: total,
      confirmaciones: ["VENTA_A_CERO"],
      clienteId: await ayudantesDeCuentaCorriente(m).cliente(e),
    };
    expect(await m.casos.venderACuenta(quien, aCuenta)).toEqual(esperado);
    expect(await escrito(aCuenta.cuentaId)).toBe(0);
  });

  it("gerente y administrador regalan; repetir el pedido o el cierre, o mandarlo dos veces a la vez, no duplica la cortesía", async () => {
    const c = await cuenta();
    const pedido = linea(c, gratis);
    const [a, b] = await Promise.all([
      m.casos.agregarLinea(e.gerente, pedido),
      m.casos.agregarLinea(e.gerente, pedido),
    ]);
    // Una de las dos puede perder contra la otra; repetida después, devuelve lo hecho.
    expect([a.ok, b.ok]).toContain(true);
    expect(valorDe(await m.casos.agregarLinea(e.gerente, pedido)).yaExistia).toBe(true);
    const ejemplarId = nuevoId();
    valorDe(await cerrar(c, e.gerente, ejemplarId));
    valorDe(await cerrar(c, e.gerente, ejemplarId));

    const del = await cuenta(e.administrador);
    valorDe(await m.casos.agregarLinea(e.administrador, linea(del, gratis)));
    valorDe(await cerrar(del, e.administrador));

    const r = valorDe(await reporte());
    expect(r.detalle.map((d) => [d.quien, Number(d.cantidad)]).sort()).toEqual(
      [
        [e.administrador.personaId, 2],
        [e.gerente.personaId, 2],
      ].sort(),
    );
    const dia = await jornada();
    expect(r.porPersona).toEqual(
      [e.administrador.personaId, e.gerente.personaId]
        .map(String)
        .sort((x, y) => x.localeCompare(y))
        .map((quien) => ({ dia, quien, cortesias: 1 })),
    );
  });

  it("unir mesas no cambia quién regaló, y un ticket anulado deja de contar", async () => {
    const antes = valorDe(await reporte()).detalle.length;
    const origen = await mesa();
    const destino = await mesa();
    valorDe(await m.salon.agregarAlPedido(e.gerente, linea(origen, gratis)));
    valorDe(await m.salon.agregarAlPedido(e.gerente, linea(destino, e.producto)));
    valorDe(
      await m.salon.unirMesas(e.administrador, {
        sucursalDeTrabajo: e.sucursal,
        unionId: nuevoId(),
        cuentaDestinoId: destino,
        cuentaOrigenId: origen,
        clave: nuevaClave(),
      }),
    );
    const ejemplarId = nuevoId();
    const ticket = valorDe(await cerrar(destino, e.administrador, ejemplarId));
    const conLaUnion = valorDe(await reporte()).detalle;
    expect(conLaUnion).toHaveLength(antes + 1);
    expect(conLaUnion.filter((d) => d.ticket === ticket.numero).map((d) => d.quien)).toEqual([
      e.gerente.personaId,
    ]);

    valorDe(
      await m.casos.anularTicket(e.gerente, {
        claveIdempotencia: nuevaClave(),
        ticketId: ticket.ticketId,
        ejemplarBaseId: ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "Error de carga",
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    expect(valorDe(await reporte()).detalle).toHaveLength(antes);
  });

  it("el operador no lo ve; otra sucursal y otra empresa no ven nada", async () => {
    expect(await reporte(e.operador)).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(valorDe(await reporte(e.gerente, e.otraSucursal)).detalle).toEqual([]);
    const ajena = await m.escenario();
    const r = await reporte(ajena.gerente);
    expect(r.ok ? r.valor.detalle : []).toEqual([]);
  });

  // Va último: apaga los disparadores para fabricar las filas en esta base (propia del archivo).
  it("con más de 2000 cortesías no muestra una lista que parezca completa", async () => {
    const c = await cuenta();
    valorDe(await m.casos.agregarLinea(e.gerente, linea(c, gratis)));
    valorDe(await cerrar(c));
    for (const tabla of ["linea_cuenta", "ejemplar_linea"]) {
      await m.filas(`alter table ${tabla} disable trigger user`);
    }
    const columnasDe = async (tabla: string, sin: readonly string[]) => {
      const [fila] = await m.filas<{ columnas: string }>(
        "select string_agg(column_name, ', ' order by ordinal_position) as columnas from information_schema.columns where table_name = $1 and column_name <> all($2) and is_generated = 'NEVER'",
        [tabla, sin],
      );
      return fila?.columnas as string;
    };
    const deLinea = await columnasDe("linea_cuenta", ["id", "posicion"]);
    const deRenglon = await columnasDe("ejemplar_linea", ["id", "linea_cuenta_id"]);
    await m.filas(
      `with origen as (select * from linea_cuenta where cuenta_id = $1 limit 1),
            nuevas as (insert into linea_cuenta (id, posicion, ${deLinea}) select gen_random_uuid(), 1000 + g, ${deLinea} from origen, generate_series(1, 2001) g returning id)
       insert into ejemplar_linea (linea_cuenta_id, ${deRenglon})
       select nuevas.id, ${deRenglon} from nuevas, (select * from ejemplar_linea where linea_cuenta_id = (select id from origen) limit 1) r`,
      [c],
    );
    expect(await reporte()).toEqual({ ok: false, error: "DEMASIADAS_CORTESIAS" });
  });
});
