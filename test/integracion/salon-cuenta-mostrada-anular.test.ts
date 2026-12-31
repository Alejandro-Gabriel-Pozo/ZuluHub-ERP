import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearCasosDeUsoDeComandas, type TxDeComandas } from "../../src/modulos/comandas/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { articuloDeBase } from "./stock-apoyo";
import { montarSalon, reglasDeSalon, type MundoDeSalon } from "./salon-apoyo";
import {
  REGLAS_DE_PRUEBA,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
} from "./ventas-apoyo";

/** DEC-CAJ-182: con la cuenta ya mostrada, sacar algo pide `cuentas.anular_mostrada` (gerente y administrador); la regla vive en el servidor. */
const base = inject("baseDePruebas");

describe.skipIf(base === null)("sacar algo de una cuenta ya mostrada", () => {
  let m: MundoDeSalon;
  let proxima = 0;
  let comandas: ReturnType<typeof crearCasosDeUsoDeComandas>;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
    comandas = crearCasosDeUsoDeComandas({
      transacciones: m.entorno as unknown as Transacciones<TxDeComandas>,
      reglas: reglasDeSalon(REGLAS_DE_PRUEBA),
    });
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const mundo = async () => {
    const e: EscenarioDeVentas = await m.escenario();
    const mesaId = nuevoId();
    const numero = ++proxima;
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + ((numero - 1) % 7) * 2,
        fila: 1,
      }),
    );
    const cuenta = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    const agregar = async () => {
      const lineaId = nuevoId();
      valorDe(
        await m.salon.agregarAlPedido(e.gerente, {
          cuentaId: cuenta,
          lineaId,
          productoId: e.producto,
          opcionIds: [],
          cantidad: "1",
          confirmaciones: ["VENTA_A_CERO"],
        }),
      );
      return lineaId;
    };
    const enviar = async () =>
      valorDe(
        await m.salon.enviarACocina(e.gerente, {
          envioId: nuevoId(),
          cuentaId: cuenta,
          claveIdempotencia: nuevaClave(),
        }),
      );
    const imprimir = () =>
      m.salon.imprimirCuenta(e.gerente, {
        cuentaId: cuenta,
        claveIdempotencia: nuevaClave(),
        sucursalDeTrabajo: e.sucursal,
      });
    const anular = (lineaId: string, avisoId = nuevoId()) => ({
      cuentaId: cuenta,
      lineaId,
      cantidad: "1",
      motivo: "No salió",
      destino: "VOLVIO_O_NO_SE_PREPARO" as const,
      avisoId,
    });
    const vigentes = () =>
      m.contar(
        "select count(*) as n from linea_cuenta where cuenta_id = $1 and estado = 'VIGENTE'",
        [cuenta],
      );
    return { e, cuenta, agregar, enviar, imprimir, anular, vigentes };
  };

  const RECHAZO = { ok: false, error: "SIN_PERMISO" };

  it("enviado: antes de mostrarla el operador lo saca; mostrada, no, y el gerente sí (una sola vez, con dos toques a la vez)", async () => {
    const x = await mundo();
    const [primero, segundo, tercero] = [await x.agregar(), await x.agregar(), await x.agregar()];
    await x.enviar();
    valorDe(await m.salon.anularItemEnviado(x.e.operador, x.anular(primero)));
    valorDe(await x.imprimir());
    expect(await m.salon.anularItemEnviado(x.e.operador, x.anular(segundo))).toEqual(RECHAZO);
    expect(await x.vigentes()).toBe(2);
    const pedido = x.anular(segundo);
    const [a, b] = await Promise.all([
      m.salon.anularItemEnviado(x.e.gerente, pedido),
      m.salon.anularItemEnviado(x.e.gerente, pedido),
    ]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect(await x.vigentes()).toBe(1);
    expect(tercero).not.toBe(segundo);
  });

  it("sin enviar: mostrada, el operador no lo quita ni con motivo; el gerente sí; repetirlo lo que ya se quitó no escribe", async () => {
    const x = await mundo();
    const linea = await x.agregar();
    await x.agregar();
    valorDe(await x.imprimir());
    const pedido = { cuentaId: x.cuenta, lineaId: linea, motivo: "Error del mozo" };
    expect(await comandas.quitarSinEnviar(x.e.operador, pedido)).toEqual(RECHAZO);
    expect(await x.vigentes()).toBe(2);
    valorDe(await comandas.quitarSinEnviar(x.e.gerente, pedido));
    expect(valorDe(await comandas.quitarSinEnviar(x.e.operador, pedido))).toEqual({
      yaEstabaQuitada: true,
    });
    expect(await x.vigentes()).toBe(1);
  });

  it("por ventas (anular línea o cuenta) tampoco: la regla está en un solo lugar del servidor", async () => {
    const x = await mundo();
    const linea = await x.agregar();
    valorDe(await x.imprimir());
    expect(
      await m.casos.anularLinea(x.e.operador, {
        cuentaId: x.cuenta,
        lineaId: linea,
        motivo: "Error",
      }),
    ).toEqual(RECHAZO);
    expect(
      await m.casos.anularCuenta(x.e.operador, { cuentaId: x.cuenta, motivo: "Se fue" }),
    ).toEqual(RECHAZO);
    expect(await x.vigentes()).toBe(1);
    valorDe(await m.casos.anularCuenta(x.e.gerente, { cuentaId: x.cuenta, motivo: "Se fue" }));
  });

  it("mostrar y sacar a la vez: nunca quedan las dos cosas cruzadas (o se sacó antes de mostrarla, o se rechaza)", async () => {
    for (let i = 0; i < 6; i++) {
      const x = await mundo();
      const linea = await x.agregar();
      await x.agregar();
      await x.enviar();
      const [impresa, anulada] = await Promise.all([
        x.imprimir(),
        m.salon.anularItemEnviado(x.e.operador, x.anular(linea)),
      ]);
      expect(impresa.ok).toBe(true);
      if (anulada.ok) {
        // Se sacó primero: la impresión ya salió sin ese plato.
        expect(
          await m.contar(
            `select count(*) as n from linea_cuenta l join cuenta_mostrada c on c.cuenta_id = l.cuenta_id and c.empresa_id = l.empresa_id
              where l.id = $1 and l.anulada_en > c.mostrada_en`,
            [linea],
          ),
        ).toBe(0);
      } else {
        expect(anulada).toEqual(RECHAZO);
        expect(await x.vigentes()).toBe(2);
      }
    }
  });

  it("un plato de $ 0 no baja lo que se cobra: el operador lo saca de una cuenta mostrada, y anula la que quedó en $ 0", async () => {
    const x = await mundo();
    const gratis = await articuloDeBase(m.dueno, x.e, { clase: "REVENTA" });
    const desde = "2026-01-01T00:00:00Z";
    await m.precio({ empresa: x.e.empresa, producto: gratis.producto, precio: "0", desde });
    const agregarGratis = async () => {
      const lineaId = nuevoId();
      valorDe(
        await m.salon.agregarAlPedido(x.e.gerente, {
          cuentaId: x.cuenta,
          lineaId,
          productoId: gratis.producto,
          opcionIds: [],
          cantidad: "1",
          confirmaciones: ["VENTA_A_CERO"],
        }),
      );
      return lineaId;
    };
    const cortesia = await agregarGratis();
    await agregarGratis();
    valorDe(await x.imprimir());
    valorDe(
      await comandas.quitarSinEnviar(x.e.operador, {
        cuentaId: x.cuenta,
        lineaId: cortesia,
        motivo: "No lo quiso",
      }),
    );
    valorDe(await m.casos.anularCuenta(x.e.operador, { cuentaId: x.cuenta, motivo: "Se fue" }));
  });
});
