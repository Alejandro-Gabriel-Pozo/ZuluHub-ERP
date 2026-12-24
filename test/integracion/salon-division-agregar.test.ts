import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCasosDeUsoDeComandas } from "../../src/modulos/comandas/publico";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * B4 (DEC-SAL-016): a cada cuenta hija de una mesa dividida se le pueden agregar productos, sin rehacer la división. Contra la base real: repetir no duplica, las otras cuentas no cambian, una hija cobrada no
 * admite nada, agregar a la vez que se cobra no deja un plato sin cobrar, y lo agregado se puede quitar, anotar, dejar para después y pedir que salga.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const monto = (m: string) => ({ moneda: "ARS", monto: m });

describe.skipIf(base === null)("salón: agregar a una cuenta de una mesa dividida", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  let caja: Awaited<ReturnType<MundoDeSalon["cajaAbierta"]>>;
  let comandas: ReturnType<typeof crearCasosDeUsoDeComandas>;
  let barato: string;
  let proxima = 0;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
    e = await m.escenario();
    caja = await m.cajaAbierta(e);
    barato = await m.productoVendible(e.empresa, "100");
    comandas = crearCasosDeUsoDeComandas({
      transacciones: m.entorno as unknown as Parameters<
        typeof crearCasosDeUsoDeComandas
      >[0]["transacciones"],
      reglas: m.reglas,
    });
  });
  afterAll(async () => {
    await m.cerrar();
  });

  /** Una mesa con dos platos ya enviados, dividida en dos: la cuenta 1 queda en 1000 y la cuenta 2 en 100. */
  const mesaDividida = async () => {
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
    const madre = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    const lineas = [nuevoId(), nuevoId()] as const;
    for (const [i, productoId] of [e.producto, barato].entries()) {
      valorDe(
        await m.salon.agregarAlPedido(e.gerente, {
          cuentaId: madre,
          lineaId: lineas[i] as string,
          productoId,
          opcionIds: [],
          cantidad: "1",
        }),
      );
    }
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId: madre,
        claveIdempotencia: nuevaClave(),
      }),
    );
    const division = valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId: madre,
        partes: 2,
        asignaciones: [
          { lineaId: lineas[0], forma: "ENTERO", parte: 1 },
          { lineaId: lineas[1], forma: "ENTERO", parte: 2 },
        ],
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    const [uno, dos] = division.cuentas.map((c) => c.cuentaId) as [string, string];
    return { mesaId, madre, uno, dos };
  };
  const agregar = (cuentaId: string, lineaId = nuevoId(), salida?: "AHORA" | "DESPUES") =>
    m.salon.agregarAlPedido(e.gerente, {
      cuentaId,
      lineaId,
      productoId: barato,
      opcionIds: [],
      cantidad: "1",
      ...(salida === undefined ? {} : { salida }),
    });
  const enviar = (cuentaId: string) =>
    m.salon.enviarACocina(e.gerente, {
      envioId: nuevoId(),
      cuentaId,
      claveIdempotencia: nuevaClave(),
    });
  const cobrar = (cuentaId: string, total: string, clave = nuevaClave()) =>
    m.salon.cobrarMesa(e.gerente, {
      sucursalDeTrabajo: e.sucursal,
      claveIdempotencia: clave,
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
    });
  const vigentes = (cuenta: string) =>
    m.contar("select count(*) as n from linea_cuenta where estado = 'VIGENTE' and cuenta_id = $1", [
      cuenta,
    ]);
  const cuentaEnBase = async (cuenta: string) =>
    (
      await m.filas<{ estado: string }>("select estado from cuenta_consumo where id = $1", [cuenta])
    )[0]?.estado;

  it("se agrega a una cuenta y solo a esa; repetir el mismo pedido no duplica; hay que enviarlo antes de cobrar", async () => {
    const d = await mesaDividida();
    const lineaId = nuevoId();
    const [primera, segunda] = await Promise.all([
      agregar(d.uno, lineaId),
      agregar(d.uno, lineaId),
    ]);
    expect([primera.ok, segunda.ok]).toContain(true);
    valorDe(await agregar(d.uno, lineaId));
    expect(await vigentes(d.uno)).toBe(2);
    expect(await vigentes(d.dos)).toBe(1);
    expect(await vigentes(d.madre)).toBe(0);
    expect(await cobrar(d.uno, "1100.00")).toEqual({ ok: false, error: "HAY_PLATOS_SIN_ENVIAR" });
    valorDe(await enviar(d.uno));
    // La otra cuenta sigue en su total.
    expect(valorDe(await cobrar(d.dos, "100.00")).estado).toBe("COBRADO");
    expect(valorDe(await cobrar(d.uno, "1100.00")).estado).toBe("COBRADO");
    expect(await cuentaEnBase(d.madre)).toBe("ANULADA");
  });

  it("una cuenta ya cobrada no admite más platos", async () => {
    const d = await mesaDividida();
    valorDe(await cobrar(d.dos, "100.00"));
    const r = await agregar(d.dos);
    expect(r.ok).toBe(false);
    expect(await vigentes(d.dos)).toBe(1);
    valorDe(await agregar(d.uno));
    expect(await vigentes(d.uno)).toBe(2);
  });

  it("agregar a la vez que se cobra esa cuenta: o entra y no se cobra, o se cobra y no entra; nunca queda un plato sin cobrar", async () => {
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const d = await mesaDividida();
      const [agregado, cobrado] = await Promise.all([agregar(d.uno), cobrar(d.uno, "1000.00")]);
      expect(agregado.ok).not.toBe(cobrado.ok);
      expect(await cuentaEnBase(d.uno)).toBe(cobrado.ok ? "CERRADA" : "ABIERTA");
      expect(await vigentes(d.uno)).toBe(cobrado.ok ? 1 : 2);
    }
  });

  it("lo agregado se puede anotar, dejar para después, pedir que salga y quitar", async () => {
    const d = await mesaDividida();
    const lineaId = nuevoId();
    valorDe(await agregar(d.uno, lineaId));
    valorDe(await comandas.cambiarNota(e.gerente, { cuentaId: d.uno, lineaId, nota: "sin sal" }));
    valorDe(
      await comandas.cambiarSalida(e.gerente, { cuentaId: d.uno, lineaId, salida: "DESPUES" }),
    );
    expect(await cobrar(d.uno, "1100.00")).toEqual({ ok: false, error: "HAY_PLATOS_SIN_ENVIAR" });
    valorDe(
      await m.salon.pedirQueSalga(e.gerente, {
        envioId: nuevoId(),
        cuentaId: d.uno,
        lineaIds: [lineaId],
        claveIdempotencia: nuevaClave(),
      }),
    );
    const otra = nuevoId();
    valorDe(await agregar(d.uno, otra));
    valorDe(await comandas.quitarSinEnviar(e.gerente, { cuentaId: d.uno, lineaId: otra }));
    expect(await vigentes(d.uno)).toBe(2);
    expect(valorDe(await cobrar(d.uno, "1100.00")).estado).toBe("COBRADO");
  });

  it("un plato con el que nació la cuenta no se puede quitar y lo agregado sí: la cuenta nunca queda vacía y se sigue pudiendo cobrar", async () => {
    const d = await mesaDividida();
    const [original] = await m.filas<{ id: string }>(
      "select id from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE'",
      [d.uno],
    );
    const agregada = nuevoId();
    valorDe(await agregar(d.uno, agregada));
    expect(
      await comandas.quitarSinEnviar(e.gerente, {
        cuentaId: d.uno,
        lineaId: original?.id as string,
      }),
    ).toEqual({ ok: false, error: "LINEA_YA_ENVIADA" });
    valorDe(await comandas.quitarSinEnviar(e.gerente, { cuentaId: d.uno, lineaId: agregada }));
    expect(await vigentes(d.uno)).toBe(1);
    expect(valorDe(await cobrar(d.uno, "1000.00")).estado).toBe("COBRADO");
  });
});
