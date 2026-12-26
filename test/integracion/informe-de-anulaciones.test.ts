import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { crearCasosDeUsoDeComandas } from "../../src/modulos/comandas/publico";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * El informe de anulaciones contra una base real: entran los productos, cuentas y tickets que anuló una persona (también lo quitado sin enviar), no lo que anula el sistema; una misma venta
 * no se cuenta dos veces; ningún total suma productos, cuentas y tickets; los importes son exactos; lo ven gerente y administrador, nunca el operador, y no se cruza entre sucursales ni empresas. Solo lee.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const monto = (m: string) => ({ moneda: "ARS", monto: m });

describe.skipIf(base === null)("informe de anulaciones", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let caja: Awaited<ReturnType<MundoDeSalon["cajaAbierta"]>>;
  let proxima = 0;
  let dia: string;

  const abrirMesa = async () => {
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
  const agregar = async (cuentaId: string) => {
    const lineaId = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId,
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    return lineaId;
  };
  const enviar = async (cuentaId: string) =>
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId,
        claveIdempotencia: nuevaClave(),
      }),
    );
  const total = async (cuentaId: string) => {
    const [fila] = await m.filas<{ t: string }>(
      "select total_provisorio::text as t from cuenta_consumo where id = $1",
      [cuentaId],
    );
    return fila?.t as string;
  };
  const pedir = (
    contexto = e.gerente,
    cambios: Partial<{ sucursalId: string; desde: string; hasta: string }> = {},
  ) =>
    m.consultas.informeDeAnulaciones(contexto, {
      sucursalId: e.sucursal,
      desde: dia,
      hasta: dia,
      ...cambios,
    });

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
    // Como al desplegar: las plantillas de rol de la base reciben el permiso nuevo (sin esto el administrador no lo tiene).
    await aplicarMigraciones(m.propia.base.dueno, join(import.meta.dirname, "../../migraciones"), {
      sincronizarPlantillas: true,
    });
    e = await m.escenario();
    caja = await m.cajaAbierta(e);
    const comandas = crearCasosDeUsoDeComandas({
      transacciones: m.entorno as unknown as Parameters<
        typeof crearCasosDeUsoDeComandas
      >[0]["transacciones"],
      reglas: m.reglas,
    });

    // Cuenta A: tres platos. Uno se anula ya enviado, otro se quita sin enviar y el tercero se cobra; después se anula el ticket.
    const a = await abrirMesa();
    const enviada = await agregar(a);
    await agregar(a);
    await enviar(a);
    valorDe(
      await m.salon.anularItemEnviado(e.gerente, {
        cuentaId: a,
        lineaId: enviada,
        cantidad: "1",
        motivo: "Se cayó el plato",
        avisoId: nuevoId(),
        destino: "VOLVIO_O_NO_SE_PREPARO",
      }),
    );
    const sinEnviar = await agregar(a);
    valorDe(await comandas.quitarSinEnviar(e.gerente, { cuentaId: a, lineaId: sinEnviar }));
    const ejemplarId = nuevoId();
    const aCobrar = await total(a);
    valorDe(
      await m.salon.cobrarMesa(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        claveIdempotencia: nuevaClave(),
        cuentaId: a,
        ejemplarId,
        totalEsperado: monto(aCobrar),
        cobro: {
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: monto(aCobrar),
            },
          ],
        },
      }),
    );
    const [ticket] = await m.filas<{ id: string }>("select id from ticket where cuenta_id = $1", [
      a,
    ]);
    valorDe(
      await m.casos.anularTicket(e.gerente, {
        claveIdempotencia: nuevaClave(),
        ticketId: ticket?.id as string,
        ejemplarBaseId: ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "Se cobró mal",
        sucursalDeTrabajo: e.sucursal,
        cajaId: caja.cajaId,
      }),
    );

    // Cuenta B: tres platos enviados y la cuenta entera anulada.
    const b = await abrirMesa();
    await agregar(b);
    await agregar(b);
    await agregar(b);
    await enviar(b);
    valorDe(await m.casos.anularCuenta(e.gerente, { cuentaId: b, motivo: "Se fueron" }));

    // Una mesa que solo se ocupa y se libera: la anula el sistema, no entra.
    const c = await abrirMesa();
    valorDe(await m.salon.liberarMesa(e.gerente, { cuentaId: c }));

    const [jornada] = await m.filas<{ f: string }>(
      "select fecha_negocio::text as f from jornada_de_sucursal where sucursal_id = $1",
      [e.sucursal],
    );
    dia = jornada?.f as string;
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  it("seis platos cargados, seis platos en el informe: nada se cuenta dos veces ni se pierde", async () => {
    const r = valorDe(await pedir());
    expect(r.detalle.map((d) => [d.tipo, d.importe, d.enviada, d.quePaso]).sort()).toEqual([
      ["CUENTA", "3000.00", null, null],
      ["PRODUCTO", "1000.00", false, null],
      ["PRODUCTO", "1000.00", true, "VOLVIO_O_NO_SE_PREPARO"],
      ["TICKET", "1000.00", null, null],
    ]);
    expect(r.detalle.every((d) => d.mesa !== null)).toBe(true);
    expect(r.detalle.find((d) => d.tipo === "TICKET")?.ticket).not.toBeNull();
  });

  it("lo quitado sin enviar no muestra el código interno como motivo; el estado dice que no se envió", async () => {
    const productos = valorDe(await pedir()).detalle.filter((d) => d.tipo === "PRODUCTO");
    expect(productos.map((d) => [d.enviada, d.motivo]).sort()).toEqual([
      [false, ""],
      [true, "Se cayó el plato"],
    ]);
  });

  it("las líneas, las cuentas y los tickets anulados tienen totales separados y ninguno los suma entre sí", async () => {
    const r = valorDe(await pedir());
    const quien = e.gerente.personaId;
    // La misma persona y el mismo producto en los tres tipos: tres filas de cada uno, nunca una de $ 6000.
    expect(r.porPersona).toEqual([
      { tipo: "CUENTA", quien, anulaciones: 1, importe: "3000.00" },
      { tipo: "PRODUCTO", quien, anulaciones: 2, importe: "2000.00" },
      { tipo: "TICKET", quien, anulaciones: 1, importe: "1000.00" },
    ]);
    expect(r.porProducto.map((p) => [p.tipo, p.cantidad, p.importe])).toEqual([
      ["CUENTA", "3.0000", "3000.00"],
      ["PRODUCTO", "2.0000", "2000.00"],
      ["TICKET", "1.0000", "1000.00"],
    ]);
    expect(new Set(r.porProducto.map((p) => p.producto)).size).toBe(1);
    expect(Object.keys(r).sort()).toEqual(["detalle", "porPersona", "porProducto"]);
  });

  it("lo ve el administrador y no el operador", async () => {
    expect((await pedir(e.administrador)).ok).toBe(true);
    expect(await pedir(e.operador)).toEqual({ ok: false, error: "SIN_PERMISO" });
  });

  it("otra sucursal y otra empresa no ven nada de esto", async () => {
    expect(valorDe(await pedir(e.gerente, { sucursalId: e.otraSucursal })).detalle).toEqual([]);
    const ajena = await m.escenario();
    const r = await pedir(ajena.gerente);
    expect(r.ok ? r.valor : { detalle: [] }).toMatchObject({ detalle: [] });
  });

  it("un período al revés, demasiado largo o mal escrito se rechaza, cada uno con su nombre", async () => {
    const rechaza = async (cambios: Parameters<typeof pedir>[1], error: string) =>
      expect(await pedir(e.gerente, cambios)).toEqual({ ok: false, error });
    await rechaza({ desde: "2026-03-02", hasta: "2026-03-01" }, "PERIODO_INVERTIDO");
    await rechaza({ desde: "2026-01-01", hasta: "2026-04-03" }, "PERIODO_DEMASIADO_LARGO");
    await rechaza({ desde: "ayer" }, "FECHA_DESDE_INVALIDA");
    await rechaza({ hasta: "2026-02-30" }, "FECHA_HASTA_INVALIDA");
    expect((await pedir(e.gerente, { desde: "2026-01-01", hasta: "2026-04-02" })).ok).toBe(true);
  });

  // Saca el registro en ESTA base (es propia del archivo): así queda como una anulación anterior a 0260.
  it("una anulación ya enviada sin registro dice «sin dato»; no se inventa qué pasó", async () => {
    await m.filas("alter table anulacion_posterior disable trigger user");
    await m.filas("delete from anulacion_posterior where empresa_id = $1", [e.empresa]);
    const r = valorDe(await pedir());
    expect(
      r.detalle
        .filter((d) => d.tipo === "PRODUCTO")
        .map((d) => [d.enviada, d.quePaso])
        .sort(),
    ).toEqual([
      [false, null],
      [true, "SIN_DATO"],
    ]);
  });

  it("con más de 2000 anulaciones no muestra una lista que parezca completa", async () => {
    await m.filas("alter table linea_cuenta disable trigger user");
    const [origen] = await m.filas<{ columnas: string }>(
      "select string_agg(column_name, ', ' order by ordinal_position) as columnas from information_schema.columns where table_name = 'linea_cuenta' and column_name not in ('id', 'posicion') and is_generated = 'NEVER'",
    );
    const columnas = origen?.columnas as string;
    await m.filas(
      `insert into linea_cuenta (id, posicion, ${columnas}) select gen_random_uuid(), 1000 + g, ${columnas} from (select * from linea_cuenta where empresa_id = $1 and estado = 'ANULADA' limit 1) l, generate_series(1, 2001) g`,
      [e.empresa],
    );
    expect(await pedir()).toEqual({ ok: false, error: "DEMASIADAS_ANULACIONES" });
  });
});
