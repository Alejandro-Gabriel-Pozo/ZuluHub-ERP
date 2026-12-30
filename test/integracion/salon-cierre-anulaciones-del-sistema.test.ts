import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCasosDeUsoDeComandas } from "../../src/modulos/comandas/publico";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * El control «anulaciones» del cierre cuenta las anulaciones de las personas, no lo que anula el sistema: liberar una mesa vacía y las cuentas que quedan vacías al cobrar mesas unidas o una cuenta
 * dividida. Previene: un cierre que muestra anulaciones que nadie hizo, y que alguien esconda una anulación real escribiendo a mano el código del sistema.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const RESERVADOS = [
  "MESA_LIBERADA",
  "UNIDA_COBRADA",
  "DIVISION_COBRADA",
  "TRASLADADA",
  "SIN_ENVIAR",
];
const monto = (m: string) => ({ moneda: "ARS", monto: m });

describe.skipIf(base === null)("cierre: lo que anula el sistema no es una anulación", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let caja: Awaited<ReturnType<MundoDeSalon["cajaAbierta"]>>;
  let proxima = 0;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
  });
  afterAll(async () => {
    await m.cerrar();
  });
  const nuevoEscenario = async () => {
    e = await m.escenario();
    caja = await m.cajaAbierta(e);
  };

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
  const cobrar = async (cuentaId: string) => {
    const [fila] = await m.filas<{ t: string }>(
      "select total_provisorio::text as t from cuenta_consumo where id = $1",
      [cuentaId],
    );
    const total = fila?.t as string;
    valorDe(
      await m.salon.cobrarMesa(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        claveIdempotencia: nuevaClave(),
        cuentaId,
        ejemplarId: nuevoId(),
        totalEsperado: monto(total),
        cobro: {
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: monto(total),
            },
          ],
        },
      }),
    );
  };
  const anulaciones = async () => {
    const [jornada] = await m.filas<{ f: string }>(
      "select fecha_negocio::text as f from jornada_de_sucursal where sucursal_id = $1",
      [e.sucursal],
    );
    const r = valorDe(
      await m.consultasDeCierre.controlesDeLaJornada(e.gerente, {
        sucursalId: e.sucursal,
        fechaDeNegocio: jornada?.f as string,
      }),
    );
    return r.controles.find((c) => c.clave === "ventas.anulaciones")?.cantidad;
  };

  it("liberar una mesa vacía no cuenta", async () => {
    await nuevoEscenario();
    const cuenta = await abrirMesa();
    valorDe(await m.salon.liberarMesa(e.gerente, { cuentaId: cuenta }));
    expect(await anulaciones()).toBe(0);
  });

  it("cobrar mesas unidas no cuenta", async () => {
    await nuevoEscenario();
    const a = await abrirMesa();
    const b = await abrirMesa();
    await agregar(a);
    await agregar(b);
    await enviar(a);
    await enviar(b);
    valorDe(
      await m.salon.unirMesas(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        unionId: nuevoId(),
        cuentaDestinoId: a,
        cuentaOrigenId: b,
        clave: nuevaClave(),
      }),
    );
    await cobrar(a);
    expect(await anulaciones()).toBe(0);
  });

  it("cobrar una cuenta dividida no cuenta", async () => {
    await nuevoEscenario();
    const madre = await abrirMesa();
    const lineas = [await agregar(madre), await agregar(madre)];
    await enviar(madre);
    const r = valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId: madre,
        partes: 2,
        asignaciones: lineas.map((lineaId, i) => ({
          lineaId,
          forma: "ENTERO" as const,
          parte: i + 1,
        })),
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    for (const parte of r.cuentas) await cobrar(parte.cuentaId);
    const [dividida] = await m.filas<{ motivo: string }>(
      "select motivo from cuenta_consumo where id = $1",
      [madre],
    );
    expect(dividida?.motivo).toBe("DIVISION_COBRADA");
    expect(await anulaciones()).toBe(0);
  });

  it("las anulaciones de una persona siguen contando (por ahora también quitar un plato sin enviar)", async () => {
    await nuevoEscenario();
    const comandas = crearCasosDeUsoDeComandas({
      transacciones: m.entorno as unknown as Parameters<
        typeof crearCasosDeUsoDeComandas
      >[0]["transacciones"],
      reglas: m.reglas,
    });
    const cuenta = await abrirMesa();
    const enviada = await agregar(cuenta);
    await enviar(cuenta);
    valorDe(
      await m.salon.anularItemEnviado(e.gerente, {
        cuentaId: cuenta,
        lineaId: enviada,
        cantidad: "1",
        motivo: "Se cayó el plato",
        avisoId: nuevoId(),
        destino: "VOLVIO_O_NO_SE_PREPARO",
      }),
    );
    expect(await anulaciones()).toBe(1);
    const sinEnviar = await agregar(cuenta);
    valorDe(await comandas.quitarSinEnviar(e.gerente, { cuentaId: cuenta, lineaId: sinEnviar }));
    expect(await anulaciones()).toBe(2);
  });

  it("nadie puede escribir a mano un código del sistema al anular", async () => {
    await nuevoEscenario();
    const cuenta = await abrirMesa();
    const linea = await agregar(cuenta);
    await enviar(cuenta);
    for (const motivo of [...RESERVADOS, "  MESA_LIBERADA  "]) {
      const intentos = [
        await m.casos.anularCuenta(e.gerente, { cuentaId: cuenta, motivo }),
        await m.casos.anularLinea(e.gerente, { cuentaId: cuenta, lineaId: linea, motivo }),
        await m.salon.anularItemEnviado(e.gerente, {
          cuentaId: cuenta,
          lineaId: linea,
          cantidad: "1",
          motivo,
          avisoId: nuevoId(),
          destino: "VOLVIO_O_NO_SE_PREPARO",
        }),
        await m.salon.cerrarSinConsumo(e.gerente, {
          sucursalDeTrabajo: e.sucursal,
          cuentaId: cuenta,
          motivo,
          lineasVistas: [linea],
        }),
      ];
      for (const r of intentos) expect(r, motivo).toEqual({ ok: false, error: "MOTIVO_INVALIDO" });
    }
    expect(await anulaciones()).toBe(0);
    expect(
      await m.contar(
        "select count(*) as n from linea_cuenta where id = $1 and estado = 'VIGENTE'",
        [linea],
      ),
    ).toBe(1);
  });

  // Va última: saca de ESTA base (es propia del archivo) las restricciones que hoy impiden una anulación sin motivo.
  it("una anulación sin motivo sigue contando: ante la duda se muestra", async () => {
    await nuevoEscenario();
    const cuenta = await abrirMesa();
    const linea = await agregar(cuenta);
    await enviar(cuenta);
    valorDe(
      await m.casos.anularLinea(e.gerente, { cuentaId: cuenta, lineaId: linea, motivo: "Error" }),
    );
    valorDe(await m.casos.anularCuenta(e.gerente, { cuentaId: cuenta, motivo: "Error" }));
    expect(await anulaciones()).toBe(2);
    await m.filas("alter table cuenta_consumo drop constraint cuenta_resuelta_ck");
    await m.filas("alter table linea_cuenta drop constraint linea_anulada_ck");
    await m.filas("alter table cuenta_consumo disable trigger user");
    await m.filas("alter table linea_cuenta disable trigger user");
    await m.filas("update cuenta_consumo set motivo = null where id = $1", [cuenta]);
    await m.filas("update linea_cuenta set motivo_de_anulacion = null where id = $1", [linea]);
    expect(await anulaciones()).toBe(2);
  });
});
