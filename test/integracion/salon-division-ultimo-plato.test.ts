import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCasosDeUsoDeComandas } from "../../src/modulos/comandas/publico";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * Migración 0248 (DEC-SAL-023): una cuenta de una mesa dividida abierta no queda sin platos, por ningún camino ni con dos personas a la vez; lo decide la base. Contra la base real: anular el último se rechaza y no
 * escribe nada; anular una parte o habiendo otro, sí; dos anulaciones de los dos últimos a la vez pasa una; anular contra cobrar pasa una; «Quitar» contra anular pasa una; la mesa sin dividir no cambia.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const monto = (m: string) => ({ moneda: "ARS", monto: m });

describe.skipIf(base === null)("salón: una cuenta dividida no queda sin platos", () => {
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

  const agregar = async (cuentaId: string, cantidad = "1") => {
    const lineaId = nuevoId();
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId,
        productoId: barato,
        opcionIds: [],
        cantidad,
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
  const vigentes = async (cuenta: string) =>
    (
      await m.filas<{ id: string; cantidad: string }>(
        "select id, cantidad::text as cantidad from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE' order by posicion",
        [cuenta],
      )
    ).map((l) => l.id);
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
  /** Una mesa dividida en dos: la cuenta 1 queda con `enUno` platos enviados (de 100 cada uno). */
  const dividida = async (enUno: number, cantidad = "1") => {
    const madre = await abrirMesa();
    const lineas: string[] = [];
    for (let i = 0; i <= enUno; i++) lineas.push(await agregar(madre, i === 0 ? cantidad : "1"));
    await enviar(madre);
    const r = valorDe(
      await m.salon.dividirCuenta(e.gerente, {
        divisionId: nuevoId(),
        cuentaId: madre,
        partes: 2,
        asignaciones: lineas.map((lineaId, i) => ({
          lineaId,
          forma: "ENTERO" as const,
          parte: i < enUno ? 1 : 2,
        })),
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    const uno = r.cuentas[0]?.cuentaId as string;
    return { madre, uno, platos: await vigentes(uno) };
  };
  const anular = (cuentaId: string, lineaId: string, cantidad = "1", avisoId = nuevoId()) =>
    m.salon.anularItemEnviado(e.gerente, {
      cuentaId,
      lineaId,
      cantidad,
      motivo: "se arrepintió",
      destino: "VOLVIO_O_NO_SE_PREPARO",
      avisoId,
    });
  const cobrar = (cuentaId: string, total: string) =>
    m.salon.cobrarMesa(e.gerente, {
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
    });
  const UNICO = { ok: false, error: "UNICO_PLATO_DE_LA_CUENTA" };

  it("anular el único plato se rechaza y no escribe nada (ni aviso); con otro cargado, sí; repetirlo devuelve lo hecho", async () => {
    const d = await dividida(1);
    const [primero] = d.platos as [string];
    expect(await anular(d.uno, primero)).toEqual(UNICO);
    expect(await vigentes(d.uno)).toEqual([primero]);
    expect(
      await m.contar("select count(*) as n from aviso_de_anulacion where cuenta_id = $1", [d.uno]),
    ).toBe(0);
    const correcto = await agregar(d.uno);
    const avisoId = nuevoId();
    valorDe(await anular(d.uno, primero, "1", avisoId));
    expect(valorDe(await anular(d.uno, primero, "1", avisoId)).yaExistia).toBe(true);
    expect(await vigentes(d.uno)).toEqual([correcto]);
    // Y el que quedó, sin enviar, tampoco se puede quitar: es el único.
    expect(
      await comandas.quitarSinEnviar(e.gerente, { cuentaId: d.uno, lineaId: correcto }),
    ).toEqual(UNICO);
  });

  it("anular una PARTE del único plato sí se puede: queda una línea con lo que sigue", async () => {
    const d = await dividida(1, "3");
    valorDe(await anular(d.uno, d.platos[0] as string, "1"));
    expect(await vigentes(d.uno)).toHaveLength(1);
  });

  it("dos personas anulan a la vez los dos últimos platos: pasa UNA sola", async () => {
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const d = await dividida(2);
      const [a, b] = d.platos as [string, string];
      const r = await Promise.all([anular(d.uno, a), anular(d.uno, b)]);
      expect(r.filter((x) => x.ok)).toHaveLength(1);
      expect(r.find((x) => !x.ok)).toEqual(UNICO);
      expect(await vigentes(d.uno)).toHaveLength(1);
    }
  });

  it("anular mientras otra persona cobra esa cuenta: pasa una sola", async () => {
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const d = await dividida(2);
      const [anulado, cobrado] = await Promise.all([
        anular(d.uno, d.platos[0] as string),
        cobrar(d.uno, "200.00"),
      ]);
      expect(anulado.ok).not.toBe(cobrado.ok);
    }
  });

  it("«Quitar» el agregado a la vez que se anula el original: pasa una sola", async () => {
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const d = await dividida(1);
      const agregado = await agregar(d.uno);
      const r = await Promise.all([
        comandas.quitarSinEnviar(e.gerente, { cuentaId: d.uno, lineaId: agregado }),
        anular(d.uno, d.platos[0] as string),
      ]);
      expect(r.filter((x) => x.ok)).toHaveLength(1);
      expect(await vigentes(d.uno)).toHaveLength(1);
    }
  });

  it("la mesa sin dividir no cambia: su último plato se anula", async () => {
    const cuenta = await abrirMesa();
    const linea = await agregar(cuenta);
    await enviar(cuenta);
    valorDe(await anular(cuenta, linea));
    expect(await vigentes(cuenta)).toEqual([]);
  });

  it("la reversión quita el disparador, se puede repetir y no pierde datos", async () => {
    const sql = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones", "0248_revertir_cuenta_dividida_sin_platos.sql"),
      "utf8",
    );
    const antes = await m.contar("select count(*) as n from linea_cuenta", []);
    await m.dueno.query(sql);
    await m.dueno.query(sql);
    expect(
      await m.contar(
        "select count(*) as n from pg_trigger where tgname = 'cuenta_hija_sin_platos'",
        [],
      ),
    ).toBe(0);
    expect(await m.contar("select count(*) as n from linea_cuenta", [])).toBe(antes);
    const d = await dividida(1);
    valorDe(await anular(d.uno, d.platos[0] as string));
  });
});
