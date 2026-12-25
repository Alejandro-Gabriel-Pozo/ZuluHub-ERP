import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { cajaParaVentas } from "../../src/modulos/caja/publico";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import { cobrarComoVentas, entradaDeCobro, importe } from "./caja-cobrar-apoyo";
import { claveNueva, pesos } from "./caja-operacion-apoyo";
import { conteoDe } from "./caja-cierre-del-dia-apoyo";
import { armarApoyoDeFactura, valorDe, type MundoConFactura } from "./caja-con-factura-apoyo";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * CCB-2 (DEC-CVC-029; dueño, 09/12/2026): no se devuelve plata de una cobranza de ticket mientras algún cobro suyo tenga un vínculo vigente con un comprobante de venta cargado; primero se desvincula.
 * Con una base real, por los dos caminos que devuelven plata de un cobro: «Devolver» (`devolverDinero`) y anular un ticket cobrado (`devolverElRestoEnTx`, en la transacción de ventas). Cubre: el
 * rechazo sin escribir nada (todo o nada, con un solo cobro vinculado de varios), desvincular y devolver, la idempotencia (repetir una devolución ya hecha no mira vínculos), el vínculo que gana la carrera (devolver
 * espera la sesión, reintenta y ve el vínculo), la carrera libre en los dos órdenes (sin deadlock ni errores raros), otra empresa y el puerto sin cablear (falla cerrada).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const BLOQUEADA = { ok: false, error: "COBRO_CON_FACTURA_VINCULADA" };
const DEVUELTO = { ok: false, error: "COBRO_DEVUELTO" };
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe.skipIf(base === null)(
  "caja: no se devuelve plata de una cobranza con un cobro vinculado a una factura",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
    let entorno: ReturnType<typeof crearEntornoDeCaja>;
    let entornoVinculos: ReturnType<typeof crearEntornoDeVentaSinEmision>;
    let dueno: pg.Client;
    let caja: ReturnType<typeof armarCaja>;
    let comprobantes: ReturnType<typeof armarCasosDeVentaSinEmision>;
    let apoyo: ReturnType<typeof armarApoyoDeFactura>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entornoBase = crearEntornoDePrueba(propia.base, 4);
      entorno = crearEntornoDeCaja(propia.base, 8);
      caja = armarCaja(entorno);
      entornoVinculos = crearEntornoDeVentaSinEmision(propia.base, 8);
      comprobantes = armarCasosDeVentaSinEmision(entornoVinculos);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      apoyo = armarApoyoDeFactura({ entornoBase, dueno, caja, comprobantes });
    });
    afterAll(async () => {
      await dueno.end();
      await entornoVinculos.cerrar();
      await entorno.cerrar();
      await entornoBase.cerrar();
      await propia.destruir();
    });

    const casos = () => caja.casos;
    const filas = async <T extends Record<string, unknown> = Record<string, unknown>>(
      texto: string,
      parametros: unknown[] = [],
    ) => (await dueno.query<T>(texto, parametros)).rows;
    const contar = async (texto: string, parametros: unknown[] = []) =>
      Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
    const ctxEn = (w: MundoConFactura, minutos = 5) => apoyo.ctxEn(w.m, minutos);

    /** Una cobranza de ticket con un cobro por medio (efectivo y transferencia), todos del mismo origen. Devuelve el id de la cobranza y los ids de los cobros. */
    const cobranza = async (w: MundoConFactura) => {
      const id = randomUUID();
      const cobros: string[] = [];
      let orden = 1;
      for (const [medio, monto, cuenta] of [
        [w.m.medios.EFECTIVO, "600.00", null],
        [w.m.medios.TRANSFERENCIA, "400.00", w.m.cuentas.banco],
      ] as const) {
        const r = await cobrarComoVentas(
          entorno,
          ctxEn(w, 1),
          entradaDeCobro(w.m, {
            origen: { tipo: "ventas.cobranza_de_ticket", id },
            origenOrden: orden++,
            medioDePagoId: medio,
            cuentaDeCobroId: cuenta,
            importe: importe(monto),
          }),
        );
        cobros.push(valorDe(r).cobroId);
      }
      return { id, cobros };
    };
    const lineas = (w: MundoConFactura) => [
      { medioDePagoId: w.m.medios.EFECTIVO, cuentaDeCobroId: null, importe: pesos("600.00") },
      {
        medioDePagoId: w.m.medios.TRANSFERENCIA,
        cuentaDeCobroId: w.m.cuentas.banco,
        importe: pesos("400.00"),
      },
    ];
    const devolver = (w: MundoConFactura, cobranzaId: string, claveDeIdempotencia = claveNueva()) =>
      casos().devolverDinero(ctxEn(w, 10), {
        claveDeIdempotencia,
        cajaId: w.m.cajaId,
        cobranzaId,
        lineas: lineas(w),
        motivo: "Producto en mal estado",
      });
    /** Anular un ticket cobrado: la devolución del resto en la transacción de ventas, con el puerto de caja. */
    const devolverElResto = (
      w: MundoConFactura,
      cobranzaId: string,
      claveDeIdempotencia = claveNueva(),
    ) =>
      entorno.ejecutar({ contexto: ctxEn(w, 10) }, (tx) =>
        cajaParaVentas.devolverElRestoEnTx(tx, ctxEn(w, 10), {
          claveDeIdempotencia,
          cajaId: w.m.cajaId,
          cobranzaId,
          sucursalDelTicket: w.m.sucursal,
          motivo: "Se anuló el ticket",
        }),
      );
    const egresosDeDevolucion = (w: MundoConFactura) =>
      contar(
        "select count(*) as n from movimiento_de_dinero where empresa_id = $1 and categoria = 'DEVOLUCION_DE_UN_COBRO'",
        [w.m.empresa],
      );
    const foto = async (w: MundoConFactura) =>
      JSON.stringify({
        movimientos: await filas(
          "select * from movimiento_caja where empresa_id = $1 order by id",
          [w.m.empresa],
        ),
        actos: await filas("select * from movimiento_de_dinero where empresa_id = $1 order by id", [
          w.m.empresa,
        ]),
        auditoria: await contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1",
          [w.m.empresa],
        ),
      });

    /** Un vínculo escrito por el dueño de la base sin disparadores: como uno que ya existía antes de la regla de 0216. */
    const vincularSinReglas = async (
      w: MundoConFactura,
      comprobanteId: string,
      cobroId: string,
      cubierto: string,
    ) => {
      await dueno.query("set session_replication_role = replica");
      try {
        await dueno.query(
          "insert into vinculo_de_cobro_de_venta_cargada (empresa_id, comprobante_id, cobro_id, importe_cubierto, vinculado_por) values ($1, $2, $3, $4, $5)",
          [w.m.empresa, comprobanteId, cobroId, cubierto, w.m.persona],
        );
      } finally {
        await dueno.query("set session_replication_role = origin");
      }
    };

    for (const camino of ["devolverDinero", "devolverElResto"] as const) {
      const pedir = (w: MundoConFactura, cobranzaId: string, clave = claveNueva()) =>
        camino === "devolverDinero"
          ? devolver(w, cobranzaId, clave)
          : devolverElResto(w, cobranzaId, clave);

      it(`${camino}: con un cobro vinculado no se devuelve nada (todo o nada) y, desvinculado, sí`, async () => {
        const w = await apoyo.mundo();
        const c = await cobranza(w);
        const comp = await apoyo.comprobante(w);
        // Vinculado el SEGUNDO cobro (transferencia): el efectivo se podría devolver solo, y no debe salir.
        valorDe(await apoyo.vincular(w, comp.id, c.cobros[1] as string, "400.00"));
        const antes = await foto(w);
        expect(await pedir(w, c.id)).toEqual(BLOQUEADA);
        expect(await foto(w)).toBe(antes);
        expect(await egresosDeDevolucion(w)).toBe(0);
        valorDe(await apoyo.desvincular(w, comp.id, c.cobros[1] as string));
        expect((await pedir(w, c.id)).ok).toBe(true);
        expect(await egresosDeDevolucion(w)).toBe(2);
      });

      it(`${camino}: repetir una devolución ya hecha con la misma clave devuelve lo hecho aunque el cobro se vincule después`, async () => {
        const w = await apoyo.mundo();
        const c = await cobranza(w);
        const clave = claveNueva();
        expect((await pedir(w, c.id, clave)).ok).toBe(true);
        const comp = await apoyo.comprobante(w);
        // Desde 0216 un cobro devuelto ya no se vincula; el vínculo se escribe como uno ANTERIOR a esa regla (sin los disparadores), que es el que la repetición no tiene que mirar.
        expect(await apoyo.vincular(w, comp.id, c.cobros[0] as string, "600.00")).toEqual(DEVUELTO);
        await vincularSinReglas(w, comp.id, c.cobros[0] as string, "600.00");
        const antes = await foto(w);
        const repetida = await pedir(w, c.id, clave);
        if (camino === "devolverDinero") {
          expect(repetida.ok && (repetida.valor as { yaExistia: boolean }).yaExistia).toBe(true);
        }
        expect(await foto(w)).toBe(antes);
      });
    }

    it("el vínculo gana PRIMERO (todavía sin confirmar): devolver espera la sesión, reintenta, ve el vínculo y se niega", async () => {
      const w = await apoyo.mundo();
      const c = await cobranza(w);
      const comp = await apoyo.comprobante(w);
      let soltar: () => void = () => undefined;
      const confirmar = new Promise<void>((r) => {
        soltar = r;
      });
      let vinculado: () => void = () => undefined;
      const yaVinculo = new Promise<void>((r) => {
        vinculado = r;
      });
      // La transacción del vínculo queda abierta (con la sesión del cobro tomada FOR SHARE) hasta que se la suelte.
      const retenida = entornoVinculos.ejecutar({ contexto: w.m.ctx() }, async (tx) => {
        await tx.vinculosDeCobros.insertar(w.m.empresa, {
          comprobanteId: comp.id,
          cobroId: c.cobros[0] as string,
          importeCubierto: "600.00",
          vinculadoPor: w.m.persona,
        });
        vinculado();
        await confirmar;
        return { ok: true as const, valor: undefined };
      });
      await yaVinculo;
      let termino = false;
      const pedido = devolver(w, c.id).then((r) => {
        termino = true;
        return r;
      });
      await esperar(700);
      expect(termino, "devolver tendría que esperar al vínculo sin confirmar").toBe(false);
      soltar();
      valorDe(await retenida);
      expect(await pedido).toEqual(BLOQUEADA);
      expect(await egresosDeDevolucion(w)).toBe(0);
    });

    it("CARRERA LIBRE: devolver y vincular a la vez, en los dos órdenes: sin deadlock y queda UNA de las dos (0216)", async () => {
      for (const devuelvePrimero of [true, false]) {
        for (let vuelta = 0; vuelta < 3; vuelta++) {
          const w = await apoyo.mundo();
          const c = await cobranza(w);
          const comp = await apoyo.comprobante(w);
          const pedirDevolver = () => devolver(w, c.id);
          const pedirVincular = () => apoyo.vincular(w, comp.id, c.cobros[0] as string, "600.00");
          // Se lanzan en el orden elegido (el primero arranca antes) y se esperan los dos.
          let pd: ReturnType<typeof pedirDevolver>;
          let pv: ReturnType<typeof pedirVincular>;
          if (devuelvePrimero) {
            pd = pedirDevolver();
            pv = pedirVincular();
          } else {
            pv = pedirVincular();
            pd = pedirDevolver();
          }
          const [rd, rv] = await Promise.all([pd, pv]);
          // O se devolvió (y el vínculo se niega) o se vinculó (y la devolución se niega): nunca las dos.
          if (rd.ok) {
            expect(rv).toEqual(DEVUELTO);
            expect(await egresosDeDevolucion(w)).toBe(2);
            expect(await apoyo.vigentes(c.cobros[0] as string)).toBe(0);
          } else {
            expect(rd).toEqual(BLOQUEADA);
            expect(rv.ok, JSON.stringify(rv)).toBe(true);
            expect(await egresosDeDevolucion(w)).toBe(0);
            expect(await apoyo.vigentes(c.cobros[0] as string)).toBe(1);
          }
        }
      }
    });

    /** Demora cada alta de vínculo DESPUÉS de que el disparador controló y antes de confirmar: así la otra operación corre seguro en el medio. */
    const conVinculoLento = async <T>(accion: () => Promise<T>): Promise<T> => {
      await dueno.query(
        `create function prueba_vinculo_lento() returns trigger language plpgsql as
           $$ begin perform pg_sleep(1); return null; end $$`,
      );
      await dueno.query(
        `create trigger zz_prueba_vinculo_lento after insert on vinculo_de_cobro_de_venta_cargada
           for each row execute function prueba_vinculo_lento()`,
      );
      try {
        return await accion();
      } finally {
        await dueno.query(
          "drop trigger zz_prueba_vinculo_lento on vinculo_de_cobro_de_venta_cargada",
        );
        await dueno.query("drop function prueba_vinculo_lento()");
      }
    };
    const vincularVarios = (
      w: MundoConFactura,
      comprobanteId: string,
      cobros: readonly (readonly [string, string])[],
    ) =>
      comprobantes.vincularCobrosAlComprobante(w.m.ctx(), {
        comprobanteId,
        cobros: cobros.map(([cobroId, importeCubierto]) => ({ cobroId, importeCubierto })),
      });
    const vinculado = async (w: MundoConFactura) =>
      contar(
        "select coalesce(sum(importe_cubierto), 0) as n from vinculo_de_cobro_de_venta_cargada where empresa_id = $1 and vigente",
        [w.m.empresa],
      );
    const devolverEfectivo = (w: MundoConFactura, cobranzaId: string) =>
      casos().devolverDinero(ctxEn(w, 10), {
        claveDeIdempotencia: claveNueva(),
        cajaId: w.m.cajaId,
        cobranzaId,
        lineas: lineas(w).slice(0, 1),
        motivo: "Se cancela una parte",
      });
    const EXCEDIDO = { ok: false, error: "COBRO_EXCEDIDO" };
    const EXCEDE_EL_TOTAL = { ok: false, error: "COBRO_EXCEDE_EL_TOTAL" };

    it("6.B: con una devolución parcial se vincula solo lo no devuelto, y la lista muestra cuánto queda", async () => {
      const w = await apoyo.mundo();
      const c = await cobranza(w);
      const [efectivo, transferencia] = c.cobros as [string, string];
      valorDe(await devolverEfectivo(w, c.id)); // cobrado 1000, devuelto 600 (en efectivo): quedan 400 de ese origen
      const disponibles = async () =>
        valorDe(
          await armarConsultasDeVentaSinEmision(entornoVinculos).cobrosParaVincular(w.m.ctx(), {
            soloLibres: true,
            limite: 100,
          }),
        ).filas.map((f) => [f.cobroId, f.disponible] as const);
      expect(new Map(await disponibles())).toEqual(
        new Map([
          [efectivo, "400.00"],
          [transferencia, "400.00"],
        ]),
      );
      const comp = await apoyo.comprobante(w);
      expect(await apoyo.vincular(w, comp.id, efectivo, "600.00")).toEqual(EXCEDIDO);
      valorDe(await apoyo.vincular(w, comp.id, efectivo, "300.00"));
      expect(new Map(await disponibles())).toEqual(new Map([[transferencia, "100.00"]]));
      expect(await apoyo.vincular(w, comp.id, transferencia, "100.01")).toEqual(EXCEDIDO);
      valorDe(await apoyo.vincular(w, comp.id, transferencia, "100.00"));
      expect(valorDe(await apoyo.vincular(w, comp.id, transferencia, "100.00")).yaEstaba).toBe(
        true,
      );
      expect(await vinculado(w)).toBe(400);
    });

    const cerrarYReabrir = async (w: MundoConFactura) => {
      valorDe(
        await casos().cerrarSesion(ctxEn(w, 5), {
          sesionId: w.sesion,
          conteo: conteoDe("1600.00"),
          otros: [],
          conformeGeneral: true,
          observacion: null,
        }),
      );
      valorDe(
        await casos().abrirSesion(ctxEn(w, 6), {
          claveDeIdempotencia: claveNueva(),
          sucursalId: w.m.sucursal,
          cajaId: w.m.cajaId,
          fondoInicial: pesos("1000.00"),
        }),
      );
    };

    it("un cobro de una caja YA CERRADA se vincula a su factura", async () => {
      const w = await apoyo.mundo();
      const c = await cobranza(w);
      const comp = await apoyo.comprobante(w);
      await cerrarYReabrir(w);
      valorDe(await apoyo.vincular(w, comp.id, c.cobros[0] as string, "600.00"));
      expect(await vinculado(w)).toBe(600);
    });

    it("TOPE DE LA FACTURA (0222): lo vinculado no supera su total; la suma exacta entra y repetirla es «ya estaba»", async () => {
      const w = await apoyo.mundo();
      const a = await cobranza(w);
      const b = await cobranza(w);
      const comp = await apoyo.comprobante(w); // total 1210
      valorDe(
        await vincularVarios(w, comp.id, [
          [a.cobros[0] as string, "600.00"],
          [a.cobros[1] as string, "400.00"],
        ]),
      );
      expect(await apoyo.vincular(w, comp.id, b.cobros[0] as string, "210.01")).toEqual(
        EXCEDE_EL_TOTAL,
      );
      valorDe(await apoyo.vincular(w, comp.id, b.cobros[0] as string, "210.00"));
      expect(
        valorDe(await apoyo.vincular(w, comp.id, b.cobros[0] as string, "210.00")).yaEstaba,
      ).toBe(true);
      expect(await vinculado(w)).toBe(1210);
    });

    it("CARRERA con la caja CERRADA: vincular un cobro mientras se devuelve por otro medio; queda UNA de las dos", async () => {
      const w = await apoyo.mundo();
      const c = await cobranza(w);
      const comp = await apoyo.comprobante(w);
      await cerrarYReabrir(w);
      // Cobrado 1000. Vincular el cobro de 600 y devolver 600 en efectivo no pueden quedar los dos: quedarían 600 vinculados sobre 400 no devueltos. UNA sola fila, para que nada vuelva a controlar después.
      const [vinculo, devolucion] = await conVinculoLento(async () => {
        const pv = apoyo.vincular(w, comp.id, c.cobros[0] as string, "600.00");
        await esperar(300);
        return Promise.all([pv, devolverEfectivo(w, c.id)]);
      });
      expect([vinculo.ok, devolucion.ok].filter(Boolean)).toHaveLength(1);
      expect(await vinculado(w)).toBe(vinculo.ok ? 600 : 0);
      if (!devolucion.ok) expect(devolucion).toEqual(BLOQUEADA);
      if (!vinculo.ok) expect(vinculo).toEqual(EXCEDIDO);
    });

    it("CARRERA de dos facturas sobre el mismo origen: entre las dos no pasan del saldo", async () => {
      const w = await apoyo.mundo();
      const c = await cobranza(w);
      valorDe(await devolverEfectivo(w, c.id)); // quedan 400
      const una = await apoyo.comprobante(w);
      const otra = await apoyo.comprobante(w);
      const resultados = await conVinculoLento(() =>
        Promise.all([
          apoyo.vincular(w, una.id, c.cobros[0] as string, "400.00"),
          apoyo.vincular(w, otra.id, c.cobros[1] as string, "400.00"),
        ]),
      );
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.find((r) => !r.ok)).toEqual(DEVUELTO);
      expect(await vinculado(w)).toBe(400);
    });

    it("CARRERA de dos cobros contra la misma factura: entre los dos no pasan del total", async () => {
      const w = await apoyo.mundo();
      const a = await cobranza(w);
      const b = await cobranza(w);
      const comp = await apoyo.comprobante(w); // total 1210
      valorDe(await apoyo.vincular(w, comp.id, a.cobros[1] as string, "400.00"));
      const resultados = await conVinculoLento(() =>
        Promise.all([
          apoyo.vincular(w, comp.id, a.cobros[0] as string, "600.00"),
          apoyo.vincular(w, comp.id, b.cobros[0] as string, "600.00"),
        ]),
      );
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.find((r) => !r.ok)).toEqual(EXCEDE_EL_TOTAL);
      expect(await vinculado(w)).toBe(1000);
    });

    it("0222 EN LA BASE (sin la aplicación, READ COMMITTED): dos vínculos a la misma factura que juntos pasan el total: el segundo espera al primero y se rechaza", async () => {
      if (base === null) return;
      const w = await apoyo.mundo();
      const a = await cobranza(w);
      const b = await cobranza(w);
      const comp = await apoyo.comprobante(w); // total 1210
      valorDe(await apoyo.vincular(w, comp.id, a.cobros[1] as string, "400.00"));
      const uno = new pg.Client({ connectionString: propia.base.dueno });
      const dos = new pg.Client({ connectionString: propia.base.dueno });
      await uno.connect();
      await dos.connect();
      try {
        const insertar = (c: pg.Client, cobroId: string) =>
          c.query(
            "insert into vinculo_de_cobro_de_venta_cargada (empresa_id, comprobante_id, cobro_id, importe_cubierto, vinculado_por) values ($1, $2, $3, '600.00', $4)",
            [w.m.empresa, comp.id, cobroId, w.m.persona],
          );
        await uno.query("begin");
        await dos.query("begin");
        await insertar(uno, a.cobros[0] as string);
        let termino = false;
        const segundo = insertar(dos, b.cobros[0] as string)
          .then(() => "entró")
          .catch((e: unknown) => (e as { constraint?: string }).constraint)
          .finally(() => {
            termino = true;
          });
        await esperar(700);
        expect(termino, "el segundo tendría que esperar al primero").toBe(false);
        await uno.query("commit");
        expect(await segundo).toBe("vcvc_importe_excede_el_total");
        await dos.query("rollback");
      } finally {
        await uno.end();
        await dos.end();
      }
      expect(await vinculado(w)).toBe(1000);
    });

    it("0222: repetir un vínculo IDÉNTICO que ya excedía (de antes del tope) sigue siendo «ya estaba»; sumar otro se rechaza", async () => {
      const w = await apoyo.mundo();
      const a = await cobranza(w);
      const b = await cobranza(w);
      const comp = await apoyo.comprobante(w); // total 1210
      await vincularSinReglas(w, comp.id, a.cobros[0] as string, "600.00");
      await vincularSinReglas(w, comp.id, a.cobros[1] as string, "400.00");
      await vincularSinReglas(w, comp.id, b.cobros[0] as string, "600.00"); // 1600 sobre 1210
      expect(
        valorDe(await apoyo.vincular(w, comp.id, b.cobros[0] as string, "600.00")).yaEstaba,
      ).toBe(true);
      expect(await apoyo.vincular(w, comp.id, b.cobros[1] as string, "0.01")).toEqual(
        EXCEDE_EL_TOTAL,
      );
      expect(await vinculado(w)).toBe(1600);
    });

    it("0222: dos facturas vinculadas a la vez con los mismos dos orígenes en orden cruzado terminan las dos, sin colgarse", async () => {
      for (let vuelta = 0; vuelta < 3; vuelta++) {
        const w = await apoyo.mundo();
        const a = await cobranza(w);
        const b = await cobranza(w);
        const una = await apoyo.comprobante(w);
        const otra = await apoyo.comprobante(w);
        const [x, y] = await conVinculoLento(() =>
          Promise.all([
            vincularVarios(w, una.id, [
              [a.cobros[0] as string, "600.00"],
              [b.cobros[0] as string, "600.00"],
            ]),
            vincularVarios(w, otra.id, [
              [b.cobros[1] as string, "400.00"],
              [a.cobros[1] as string, "400.00"],
            ]),
          ]),
        );
        expect([x.ok, y.ok], JSON.stringify([x, y])).toEqual([true, true]);
        expect(await vinculado(w)).toBe(2000);
      }
    });

    it("0222: el resto sin facturar de un TIQUE también queda a la vista en el control", async () => {
      const w = await apoyo.mundo();
      const c = await cobranza(w);
      const comp = await apoyo.comprobante(w);
      valorDe(await apoyo.vincular(w, comp.id, c.cobros[0] as string, "500.00")); // cobro de 600: sobran 100 (el origen tiene además 400 sin vincular, que no cuentan acá)
      await dueno.query("set session_replication_role = replica");
      try {
        await dueno.query(
          "update comprobante_de_venta_cargado set clase = 'TIQUE', tipo = 'TIQUE' where id = $1",
          [comp.id],
        );
      } finally {
        await dueno.query("set session_replication_role = origin");
      }
      const filas = valorDe(
        await armarConsultasDeVentaSinEmision(entornoVinculos).diferenciasContraLaCaja(w.m.ctx(), {
          limite: 100,
        }),
      ).filas;
      expect(filas.find((f) => f.comprobanteId === comp.id)?.restoSinFacturar).toBe("100.00");
    });

    it("0222 revertida vuelve a la función de 0216 y se puede volver a aplicar", async () => {
      if (base === null) return;
      const limpia = await crearBaseAparte(base);
      const cliente = new pg.Client({ connectionString: limpia.base.dueno });
      await cliente.connect();
      try {
        const nombre = "tope_de_vinculos_por_total_del_comprobante.sql";
        const reversion = readFileSync(`migraciones/reversiones/0222_revertir_${nombre}`, "utf8");
        const fuente = async () =>
          (
            await cliente.query<{ src: string }>(
              "select prosrc as src from pg_proc where proname = 'ventas_cargadas_vinculo_validar'",
            )
          ).rows[0]?.src;
        await cliente.query(reversion);
        expect(await fuente()).not.toContain("vcvc_importe_excede_el_total");
        expect(await fuente()).toContain("vcvc_cobro_devuelto");
        await expect(cliente.query(reversion)).rejects.toMatchObject({ code: "55000" });
        await cliente.query(readFileSync(`migraciones/0222_${nombre}`, "utf8"));
        expect(await fuente()).toContain("vcvc_importe_excede_el_total");
      } finally {
        await cliente.end();
        await limpia.destruir();
      }
    });

    it("OTRA EMPRESA: el vínculo de una empresa no bloquea la devolución de otra", async () => {
      const a = await apoyo.mundo();
      const b = await apoyo.mundo();
      const ca = await cobranza(a);
      valorDe(
        await apoyo.vincular(a, (await apoyo.comprobante(a)).id, ca.cobros[0] as string, "600.00"),
      );
      const cb = await cobranza(b);
      expect((await devolver(b, cb.id)).ok).toBe(true);
      expect(await devolver(a, ca.id)).toEqual(BLOQUEADA);
    });

    it("FALLA CERRADA: sin el puerto cableado, devolver no se hace (y no escribe nada)", async () => {
      const sinPuerto = crearEntornoDeCaja(propia.base, 4, (tx) => ({
        ...tx,
        cobrosConVinculoVigente: undefined,
      }));
      try {
        const w = await apoyo.mundo();
        const c = await cobranza(w);
        const antes = await foto(w);
        await expect(
          armarCaja(sinPuerto).casos.devolverDinero(ctxEn(w, 10), {
            claveDeIdempotencia: claveNueva(),
            cajaId: w.m.cajaId,
            cobranzaId: c.id,
            lineas: lineas(w),
            motivo: "Producto en mal estado",
          }),
        ).rejects.toThrow(/cobrosConVinculoVigente/);
        expect(await foto(w)).toBe(antes);
      } finally {
        await sinPuerto.cerrar();
      }
    });
  },
);
