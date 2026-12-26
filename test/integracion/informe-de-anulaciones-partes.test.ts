import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * El informe de anulaciones cuando la línea se partió (anular una parte de la cantidad, mesa dividida, plato compartido): cuenta solo lo que salió de la
 * cuenta, con su mesa y con el envío de la línea original. Previene: plata inflada («anulé 1 de 3» contado como 3) y «Sin enviar» en algo que fue a cocina.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("informe de anulaciones: líneas partidas", () => {
  let m: MundoDeSalon;

  beforeAll(async () => {
    if (base !== null) m = await montarSalon(base);
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  /** Una mesa de una empresa nueva con las cantidades pedidas de un producto de $500, ya enviadas a cocina. */
  const mesaEnviada = async (cantidades: readonly string[]) => {
    const e: EscenarioDeVentas = await m.escenario();
    await m.cajaAbierta(e);
    await m.precio({
      empresa: e.empresa,
      producto: e.producto,
      precio: "500",
      desde: "2026-01-02T00:00:00Z",
    });
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero: 7,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1,
        fila: 1,
      }),
    );
    const cuentaId = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    const lineas: string[] = [];
    for (const cantidad of cantidades) {
      const lineaId = nuevoId();
      lineas.push(lineaId);
      valorDe(
        await m.salon.agregarAlPedido(e.gerente, {
          cuentaId,
          lineaId,
          productoId: e.producto,
          opcionIds: [],
          cantidad,
        }),
      );
    }
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId,
        claveIdempotencia: nuevaClave(),
      }),
    );
    return { e, cuentaId, lineas };
  };
  const anular = async (e: EscenarioDeVentas, cuentaId: string, lineaId: string, cantidad = "1") =>
    valorDe(
      await m.salon.anularItemEnviado(e.gerente, {
        cuentaId,
        lineaId,
        cantidad,
        motivo: "se arrepintió",
        destino: "SE_PERDIO",
        avisoId: nuevoId(),
      }),
    );
  const informe = async (e: EscenarioDeVentas) => {
    const [jornada] = await m.filas<{ f: string }>(
      "select fecha_negocio::text as f from jornada_de_sucursal where sucursal_id = $1",
      [e.sucursal],
    );
    const dia = jornada?.f as string;
    return valorDe(
      await m.consultas.informeDeAnulaciones(e.gerente, {
        sucursalId: e.sucursal,
        desde: dia,
        hasta: dia,
      }),
    );
  };
  const filas = (r: Awaited<ReturnType<typeof informe>>) =>
    r.detalle.map((d) => [d.cantidad, d.importe, d.mesa, d.enviada, d.quePaso]).sort();
  /** Lo que las cuentas siguen cobrando, sumado por la base. */
  const vigente = async (e: EscenarioDeVentas) => {
    const [f] = await m.filas<{ t: string }>(
      "select sum(coalesce(importe_fijo, precio_unitario * cantidad))::numeric(18,2)::text as t from linea_cuenta where empresa_id = $1 and estado = 'VIGENTE'",
      [e.empresa],
    );
    return f?.t as string;
  };
  const dividirEnDos = async (
    e: EscenarioDeVentas,
    cuentaId: string,
    asignaciones: Parameters<MundoDeSalon["salon"]["dividirCuenta"]>[1]["asignaciones"],
  ) =>
    valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId,
        partes: 2,
        asignaciones,
        sucursalDeTrabajo: e.sucursal,
      }),
    ).cuentas.map((c) => c.cuentaId) as [string, string];
  const lineaVigente = async (cuentaId: string, compartida = false) =>
    (
      await m.filas<{ id: string }>(
        `select id from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE' and importe_fijo is ${compartida ? "not " : ""}null order by posicion limit 1`,
        [cuentaId],
      )
    )[0]?.id as string;

  it("anular 1 de 3 y después otro: cuenta 1 cada vez, y la suma es lo que dejó de estar en la cuenta", async () => {
    const { e, cuentaId, lineas } = await mesaEnviada(["3"]);
    expect(await vigente(e)).toBe("1500.00");
    const primera = await anular(e, cuentaId, lineas[0] as string);
    const una = ["1.0000", "500.00", 7, true, "SE_PERDIO"];
    expect(filas(await informe(e))).toEqual([una]);
    await anular(e, cuentaId, primera.lineaDelResto as string);
    const r = await informe(e);
    expect(filas(r)).toEqual([una, una]);
    expect(await vigente(e)).toBe("500.00");
    expect(r.porPersona.map((p) => [p.anulaciones, p.importe])).toEqual([[2, "1000.00"]]);
    expect(r.porProducto.map((p) => [p.cantidad, p.importe])).toEqual([["2.0000", "1000.00"]]);
  });

  it("entero en una mesa dividida: conserva la mesa y que se había enviado, también sin el registro del destino", async () => {
    const { e, cuentaId, lineas } = await mesaEnviada(["1", "1", "1"]);
    const [uno] = await dividirEnDos(e, cuentaId, [
      { lineaId: lineas[0] as string, forma: "ENTERO", parte: 1 },
      { lineaId: lineas[1] as string, forma: "ENTERO", parte: 2 },
      { lineaId: lineas[2] as string, forma: "ENTERO", parte: 1 },
    ]);
    await anular(e, uno, await lineaVigente(uno));
    expect(filas(await informe(e))).toEqual([["1.0000", "500.00", 7, true, "SE_PERDIO"]]);
    expect(await vigente(e)).toBe("1000.00");

    await m.filas("alter table anulacion_posterior disable trigger user");
    await m.filas("delete from anulacion_posterior where empresa_id = $1", [e.empresa]);
    await m.filas("alter table anulacion_posterior enable trigger user");
    expect(filas(await informe(e))).toEqual([["1.0000", "500.00", 7, true, "SIN_DATO"]]);
  });

  it("la parte de un plato compartido vale su mitad, con su mesa y su envío", async () => {
    const { e, cuentaId, lineas } = await mesaEnviada(["1", "1"]);
    const [uno] = await dividirEnDos(e, cuentaId, [
      { lineaId: lineas[0] as string, forma: "COMPARTIDO", partes: [1, 2] },
      { lineaId: lineas[1] as string, forma: "ENTERO", parte: 1 },
    ]);
    await anular(e, uno, await lineaVigente(uno, true));
    const r = await informe(e);
    expect(filas(r).map(([, importe, mesa, enviada]) => [importe, mesa, enviada])).toEqual([
      ["250.00", 7, true],
    ]);
    expect(r.porPersona.map((p) => p.importe)).toEqual(["250.00"]);
    expect(await vigente(e)).toBe("750.00");
  });

  it("las dos mitades de un plato compartido son un plato, con los dos importes", async () => {
    const { e, cuentaId, lineas } = await mesaEnviada(["1", "1", "1"]);
    const [uno, dos] = await dividirEnDos(e, cuentaId, [
      { lineaId: lineas[0] as string, forma: "COMPARTIDO", partes: [1, 2] },
      { lineaId: lineas[1] as string, forma: "ENTERO", parte: 1 },
      { lineaId: lineas[2] as string, forma: "ENTERO", parte: 2 },
    ]);
    await anular(e, uno, await lineaVigente(uno, true));
    await anular(e, dos, await lineaVigente(dos, true));
    const r = await informe(e);
    expect(r.porProducto.map((p) => [p.cantidad, p.importe])).toEqual([["1.0000", "500.00"]]);
    expect(r.porPersona.map((p) => [p.anulaciones, p.importe])).toEqual([[2, "500.00"]]);
  });

  it("un renglón de 2 unidades compartido y anulado en sus dos mitades son 2 unidades, no 4", async () => {
    const { e, cuentaId, lineas } = await mesaEnviada(["2", "1", "1"]);
    const [uno, dos] = await dividirEnDos(e, cuentaId, [
      { lineaId: lineas[0] as string, forma: "COMPARTIDO", partes: [1, 2] },
      { lineaId: lineas[1] as string, forma: "ENTERO", parte: 1 },
      { lineaId: lineas[2] as string, forma: "ENTERO", parte: 2 },
    ]);
    await anular(e, uno, await lineaVigente(uno, true), "2");
    await anular(e, dos, await lineaVigente(dos, true), "2");
    const r = await informe(e);
    expect(r.porProducto.map((p) => [p.cantidad, p.importe])).toEqual([["2.0000", "1000.00"]]);
    // En el detalle cada mitad sigue nombrando las 2 unidades del plato, con su mitad de importe.
    expect(r.detalle.map((d) => [d.cantidad, d.importe])).toEqual([
      ["2.0000", "500.00"],
      ["2.0000", "500.00"],
    ]);
  });

  it("anulado en una mesa y después cambiada la cuenta: cada anulación dice la mesa donde se hizo", async () => {
    const { e, cuentaId, lineas } = await mesaEnviada(["3"]);
    const primera = await anular(e, cuentaId, lineas[0] as string);
    const mudar = async (numero: number, columna: number) => {
      const mesaId = nuevoId();
      valorDe(
        await m.salon.crearMesa(e.gerente, {
          mesaId,
          sucursalId: e.sucursal,
          numero,
          forma: "CUADRADA",
          tamano: "CHICA",
          sillas: 4,
          columna,
          fila: 1,
        }),
      );
      valorDe(await m.salon.cambiarDeMesa(e.gerente, { cuentaId, mesaDestinoId: mesaId }));
    };
    await mudar(8, 3);
    await anular(e, cuentaId, primera.lineaDelResto as string);
    await mudar(9, 5);
    expect((await informe(e)).detalle.map((d) => d.mesa).sort()).toEqual([7, 8]);
  });
});
