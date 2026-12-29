import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { FacturacionDeLaCobranza } from "../../src/modulos/caja/publico";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  armarCaja,
  crearEntornoDeCaja,
  sumarPersona,
  type TxDeCajaDePrueba,
} from "./caja-configuracion-apoyo";
import {
  cobrarComoVentas,
  crearMundoDeCobro,
  entradaDeCobro,
  importe,
  type MundoDeCobro,
} from "./caja-cobrar-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";

/**
 * C2 (DEC-VEN-112; dueño, 17/12/2026): devolver dinero de un ticket FACTURADO exige la nota de crédito que lo respalde, salvo con el permiso `devoluciones.registrar_sin_nota_de_credito`
 * (solo gerente), con motivo, y deja la constancia `devolucion_sin_nota_de_credito` y su auditoría. Con una base real; lo que dice fiscal («¿facturado? ¿cuánto acreditado en firme?») se
 * INYECTA por la transacción de prueba (la regla de fiscal la prueban `acreditacion.test.ts` y la composición real, `armarFacturacionDeLaCobranza`). Cubre: sin factura sigue igual, facturado sin
 * nota rechaza sin escribir, el borde exacto, la excepción con permiso (y sin él), la idempotencia (misma clave con y sin la excepción), la concurrencia (dos devoluciones que no caben en el
 * respaldo: una sola), que la excepción no gasta el respaldo, la atomicidad (la constancia falla y no queda nada), el puerto ausente (falla cerrada) y que la constancia no se toca ni se
 * inventa. NO corre sin Postgres 18 (`uuidv7()`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

type Fila = Record<string, unknown>;
type TipoDeMedio = keyof MundoDeCobro["medios"];
const SIN_PERMISO = { ok: false, error: "SIN_PERMISO" };
const REQUIERE_NOTA = { ok: false, error: "DEVOLUCION_REQUIERE_NOTA_DE_CREDITO" };

describe.skipIf(base === null)(
  "caja: devolver dinero de un ticket facturado exige nota de crédito",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
    let entorno: ReturnType<typeof crearEntornoDeCaja>;
    let dueno: pg.Client;
    let caja: ReturnType<typeof armarCaja>;
    /** Lo que «dice fiscal» en la prueba: se pone por prueba. `AUSENTE`: la transacción no trae la lectura. */
    let facturacion: FacturacionDeLaCobranza | "AUSENTE" = {
      facturado: false,
      acreditadoFirme: importe("0.00"),
      puestoAFavor: importe("0.00"),
    };
    let fallaLaConstancia = false;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entornoBase = crearEntornoDePrueba(propia.base, 4);
      const conFiscalInyectado = (tx: TxDeCajaDePrueba): TxDeCajaDePrueba => {
        const dicho = facturacion;
        return {
          ...tx,
          facturacionDeLaCobranza: dicho === "AUSENTE" ? undefined : () => Promise.resolve(dicho),
          ...(tx.devolucionesSinNota === undefined
            ? {}
            : {
                devolucionesSinNota: {
                  ...tx.devolucionesSinNota,
                  insertar: async (nueva) => {
                    if (fallaLaConstancia)
                      throw new Error("falla inyectada al guardar la constancia");
                    return tx.devolucionesSinNota?.insertar(nueva);
                  },
                },
              }),
        };
      };
      entorno = crearEntornoDeCaja(propia.base, 8, conFiscalInyectado);
      caja = armarCaja(entorno);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
    });
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await entornoBase.cerrar();
      await propia.destruir();
    });

    const casos = () => caja.casos;
    const filas = async <T extends Fila = Fila>(texto: string, parametros: unknown[] = []) =>
      (await dueno.query<T>(texto, parametros)).rows;
    const contar = async (texto: string, parametros: unknown[] = []) =>
      Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
    const mundo = () => crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE" });
    const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
    const ctxEn = (m: MundoDeCobro, minutos = 5) => conAhora(m.ctx(), en(minutos));
    const facturado = (acreditado: string) => {
      facturacion = {
        facturado: true,
        acreditadoFirme: importe(acreditado),
        puestoAFavor: importe("0.00"),
      };
    };

    const abrir = async (m: MundoDeCobro): Promise<void> => {
      const r = await casos().abrirSesion(ctxEn(m, 0), {
        claveDeIdempotencia: claveNueva(),
        sucursalId: m.sucursal,
        cajaId: m.cajaId,
        fondoInicial: pesos("1000.00"),
      });
      if (!r.ok) throw new Error(`no se pudo abrir la sesión: ${JSON.stringify(r.error)}`);
    };
    const cobranza = async (m: MundoDeCobro, monto: string): Promise<string> => {
      const id = randomUUID();
      const r = await cobrarComoVentas(
        entorno,
        ctxEn(m, 1),
        entradaDeCobro(m, {
          origen: { tipo: "ventas.cobranza_de_ticket", id },
          origenOrden: 1,
          medioDePagoId: m.medios.EFECTIVO,
          importe: importe(monto),
        }),
      );
      if (!r.ok) throw new Error(`no se pudo cobrar: ${JSON.stringify(r.error)}`);
      return id;
    };
    const linea = (m: MundoDeCobro, tipo: TipoDeMedio, monto: string) => ({
      medioDePagoId: m.medios[tipo],
      cuentaDeCobroId: null,
      importe: pesos(monto),
    });
    const devolver = (
      m: MundoDeCobro,
      cobranzaId: string,
      monto: string,
      {
        sinNotaDeCredito = false,
        ...resto
      }: Partial<Parameters<ReturnType<typeof casos>["devolverDinero"]>[1]> & {
        sinNotaDeCredito?: boolean;
      } = {},
      ctx: ContextoOperativo = ctxEn(m),
    ) =>
      (sinNotaDeCredito ? casos().devolverDineroSinNotaDeCredito : casos().devolverDinero)(ctx, {
        claveDeIdempotencia: claveNueva(),
        cajaId: m.cajaId,
        cobranzaId,
        lineas: [linea(m, "TRANSFERENCIA", monto)],
        motivo: "Producto en mal estado",
        ...resto,
      });
    const constancias = (m: MundoDeCobro) =>
      filas(
        `select devolucion_id, cobranza_id, importe::text as importe, moneda, motivo, autorizada_por, autorizada_en
         from devolucion_sin_nota_de_credito where empresa_id = $1 order by creado_en, id`,
        [m.empresa],
      );
    const auditorias = (m: MundoDeCobro, accion: string) =>
      contar("select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2", [
        m.empresa,
        accion,
      ]);
    const foto = async (m: MundoDeCobro) =>
      JSON.stringify({
        movimientos: await filas(
          "select * from movimiento_caja where empresa_id = $1 order by id",
          [m.empresa],
        ),
        actos: await filas("select * from movimiento_de_dinero where empresa_id = $1 order by id", [
          m.empresa,
        ]),
        constancias: await constancias(m),
        auditoria: await contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1",
          [m.empresa],
        ),
      });

    it("un ticket SIN factura se devuelve como siempre: sin nota, sin constancia", async () => {
      facturacion = {
        facturado: false,
        acreditadoFirme: importe("0.00"),
        puestoAFavor: importe("0.00"),
      };
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      const r = await devolver(m, c, "10000.00");
      expect(r.ok).toBe(true);
      expect(await constancias(m)).toHaveLength(0);
      expect(await auditorias(m, "DEVOLUCION_SIN_NOTA_DE_CREDITO")).toBe(0);
    });

    it("FACTURADO sin nota autorizada: rechaza con el error propio y no escribe nada", async () => {
      facturado("0.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      const antes = await foto(m);
      expect(await devolver(m, c, "1.00")).toEqual(REQUIERE_NOTA);
      expect(await foto(m)).toBe(antes);
    });

    it("el borde exacto: con 3.000 acreditados entra 3.000 en total y un centavo más, no", async () => {
      facturado("3000.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      expect((await devolver(m, c, "1000.00")).ok).toBe(true);
      expect((await devolver(m, c, "2000.00")).ok).toBe(true);
      const antes = await foto(m);
      expect(await devolver(m, c, "0.01")).toEqual(REQUIERE_NOTA);
      expect(await foto(m)).toBe(antes);
      expect(await constancias(m)).toHaveLength(0);
    });

    it("la EXCEPCIÓN con el permiso: devuelve, deja la constancia (quién, cuándo, cuánto, motivo) y su auditoría", async () => {
      facturado("0.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      const r = await devolver(m, c, "4000.00", {
        sinNotaDeCredito: true,
        motivo: "El cliente se fue sin esperar la nota",
      });
      expect(r.ok).toBe(true);
      const guardadas = await constancias(m);
      expect(guardadas).toHaveLength(1);
      expect(guardadas[0]).toMatchObject({
        cobranza_id: c,
        importe: "4000.00",
        moneda: "ARS",
        motivo: "El cliente se fue sin esperar la nota",
        autorizada_por: m.persona,
      });
      expect(guardadas[0]?.autorizada_en).toEqual(en(5));
      expect(await auditorias(m, "DEVOLUCION_SIN_NOTA_DE_CREDITO")).toBe(1);
    });

    it("SIN el permiso (administrador): SIN_PERMISO y no escribe nada; con el permiso de un gerente, entra", async () => {
      facturado("0.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      const administrador = await sumarPersona(dueno, m, "ADMINISTRADOR");
      const antes = await foto(m);
      expect(
        await devolver(
          m,
          c,
          "1000.00",
          { sinNotaDeCredito: true },
          conAhora(administrador(), en(5)),
        ),
      ).toEqual(SIN_PERMISO);
      expect(await foto(m)).toBe(antes);
      expect((await devolver(m, c, "1000.00", { sinNotaDeCredito: true })).ok).toBe(true);
    });

    it("pedir la excepción cuando NO hace falta (ya respaldada) no deja constancia", async () => {
      facturado("10000.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      expect((await devolver(m, c, "2000.00", { sinNotaDeCredito: true })).ok).toBe(true);
      expect(await constancias(m)).toHaveLength(0);
      expect(await auditorias(m, "DEVOLUCION_SIN_NOTA_DE_CREDITO")).toBe(0);
    });

    it("toda devolución gasta la nota: con 700 devueltos sin nota, una nota de 500 no habilita nada y una de 1.000 habilita 300 (DEC-CAJ-151)", async () => {
      facturado("0.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      expect((await devolver(m, c, "700.00", { sinNotaDeCredito: true })).ok).toBe(true);
      facturado("500.00");
      expect(await devolver(m, c, "500.00")).toEqual(REQUIERE_NOTA);
      facturado("1000.00");
      expect((await devolver(m, c, "300.00")).ok).toBe(true);
      expect(await devolver(m, c, "0.01")).toEqual(REQUIERE_NOTA);
      expect(await constancias(m)).toHaveLength(1);
    });

    it("IDEMPOTENCIA: la misma devolución sin nota dos veces con la misma clave: la segunda devuelve yaExistia y no escribe otra constancia ni otra auditoría", async () => {
      facturado("0.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      const clave = claveNueva();
      const pedido = { claveDeIdempotencia: clave, sinNotaDeCredito: true };
      const primera = await devolver(m, c, "3000.00", pedido);
      expect(primera.ok).toBe(true);
      const antes = await foto(m);
      const segunda = await devolver(m, c, "3000.00", pedido);
      expect(segunda.ok && segunda.valor.yaExistia).toBe(true);
      expect(await foto(m)).toBe(antes);
      expect(await constancias(m)).toHaveLength(1);
      expect(await auditorias(m, "DEVOLUCION_SIN_NOTA_DE_CREDITO")).toBe(1);
      // La misma clave pidiendo OTRA cosa (sin la excepción) no es una repetición.
      expect(await devolver(m, c, "3000.00", { claveDeIdempotencia: clave })).toEqual({
        ok: false,
        error: "CLAVE_REUTILIZADA",
      });
      expect(await foto(m)).toBe(antes);
    });

    it("CONCURRENCIA: dos devoluciones de 400 sobre 600 de respaldo, a la vez, en los dos órdenes: entra una sola y a la otra le dice cuánto queda", async () => {
      facturado("600.00");
      const m = await mundo();
      await abrir(m);
      const segundo = await sumarPersona(dueno, m, "ADMINISTRADOR");
      for (const orden of ["A primero", "B primero"]) {
        const c = await cobranza(m, "10000.00");
        const a = () => devolver(m, c, "400.00");
        const b = () =>
          devolver(
            m,
            c,
            "400.00",
            { lineas: [linea(m, "QR", "400.00")] },
            conAhora(segundo(), en(5)),
          );
        const resultados =
          orden === "A primero"
            ? await Promise.all([a(), b()])
            : (await Promise.all([b(), a()])).reverse();
        expect(
          resultados.filter((r) => r.ok),
          JSON.stringify(resultados),
        ).toHaveLength(1);
        for (const r of resultados.filter((r) => !r.ok)) {
          expect(r).toEqual({
            ok: false,
            error: {
              error: "DEVOLUCION_SUPERA_EL_TOPE",
              parametros: {
                importe: "200.00",
                cobrado: "10000.00",
                devuelto: "400.00",
                afavor: "0.00",
              },
            },
          });
        }
        expect(
          await contar(
            "select coalesce(sum(importe), 0) as n from movimiento_de_dinero where devuelve_origen_id = $1",
            [c],
          ),
        ).toBe(400);
      }
    });

    it("ATOMICIDAD: si la constancia falla, la devolución entera se deshace (ni egreso, ni acto, ni auditoría)", async () => {
      facturado("0.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      const antes = await foto(m);
      fallaLaConstancia = true;
      try {
        await expect(devolver(m, c, "1000.00", { sinNotaDeCredito: true })).rejects.toThrow(
          "falla inyectada",
        );
      } finally {
        fallaLaConstancia = false;
      }
      expect(await foto(m)).toBe(antes);
    });

    it("FALLA CERRADA: sin la lectura de facturación, devolver no se hace (y no escribe nada)", async () => {
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      const antes = await foto(m);
      facturacion = "AUSENTE";
      try {
        expect(await devolver(m, c, "1000.00")).toEqual({
          ok: false,
          error: "DEVOLUCION_NO_DISPONIBLE",
        });
      } finally {
        facturacion = {
          facturado: false,
          acreditadoFirme: importe("0.00"),
          puestoAFavor: importe("0.00"),
        };
      }
      expect(await foto(m)).toBe(antes);
    });

    it("anular la devolución hecha por excepción libera lo devuelto: después, una devolución respaldada entra", async () => {
      facturado("0.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      const hecha = await devolver(m, c, "900.00", { sinNotaDeCredito: true });
      if (!hecha.ok) throw new Error(JSON.stringify(hecha.error));
      const anulada = await casos().anularDevolucion(ctxEn(m, 10), {
        claveDeIdempotencia: claveNueva(),
        devolucionId: hecha.valor.devolucionId,
        motivo: "Se devolvió por error",
      });
      expect(anulada.ok).toBe(true);
      facturado("500.00");
      expect((await devolver(m, c, "500.00", {}, ctxEn(m, 15))).ok).toBe(true);
      // La constancia se conserva (no se borra: la anulación es un registro nuevo).
      expect(await constancias(m)).toHaveLength(1);
    });

    it("la constancia NO se toca ni se inventa: ni UPDATE, ni DELETE, y una que no cuadra con sus líneas la rechaza la base", async () => {
      facturado("0.00");
      const m = await mundo();
      await abrir(m);
      const c = await cobranza(m, "10000.00");
      const r = await devolver(m, c, "2500.00", { sinNotaDeCredito: true });
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      await expect(
        dueno.query(
          "update devolucion_sin_nota_de_credito set motivo = 'Otro' where empresa_id = $1",
          [m.empresa],
        ),
      ).rejects.toThrow();
      await expect(
        dueno.query("delete from devolucion_sin_nota_de_credito where empresa_id = $1", [
          m.empresa,
        ]),
      ).rejects.toThrow();
      // Un importe que no es la suma de las líneas, y un pedido que no existe: la base los rechaza.
      await expect(
        dueno.query(
          `insert into devolucion_sin_nota_de_credito (empresa_id, devolucion_id, cobranza_id, importe, motivo, autorizada_por, autorizada_en)
         values ($1, $2, $3, 1.00, 'No cuadra', $4, now())`,
          [m.empresa, r.valor.devolucionId, c, m.persona],
        ),
      ).rejects.toThrow(/devolucion_sin_nota_incoherente|duplicate key/);
      await expect(
        dueno.query(
          `insert into devolucion_sin_nota_de_credito (empresa_id, devolucion_id, cobranza_id, importe, motivo, autorizada_por, autorizada_en)
         values ($1, $2, $3, 1.00, 'No existe', $4, now())`,
          [m.empresa, randomUUID(), c, m.persona],
        ),
      ).rejects.toThrow(/devolucion_sin_nota_incoherente/);
      expect(await constancias(m)).toHaveLength(1);
    });

    it("AISLAMIENTO: la constancia de una empresa no se ve desde otra", async () => {
      facturado("0.00");
      const a = await mundo();
      const b = await mundo();
      await abrir(a);
      const c = await cobranza(a, "10000.00");
      expect((await devolver(a, c, "1000.00", { sinNotaDeCredito: true })).ok).toBe(true);
      expect(await constancias(a)).toHaveLength(1);
      expect(await constancias(b)).toHaveLength(0);
    });
  },
);
