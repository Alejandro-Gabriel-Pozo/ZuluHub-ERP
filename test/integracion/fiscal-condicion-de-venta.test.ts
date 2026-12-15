import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { PRIMERA_VERSION_CON_CONDICION_DE_VENTA } from "../../src/modulos/fiscal/dominio/versiones-de-representacion";
import { CONDICIONES_DE_VENTA } from "../../src/primitivas/comprobante-fiscal/condicion-de-venta";
import type { ComprobanteId } from "../../src/modulos/fiscal/publico";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { correrEnParalelo } from "./concurrencia-apoyo";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
  notaManual,
} from "./facturacion-casos-apoyo";

/**
 * La condición de venta del comprobante (DEC-FIS-045, migración 0188), con la base real: la elige quien emite de la lista de RCEL, se guarda en
 * el orden canónico, entra en la huella de idempotencia, no se cambia después de emitir y la base exige que la tenga todo comprobante de la
 * versión de representación 7 o mayor (lo anterior queda nulo y se reimprime sin la línea). Previene: un comprobante sin condición, con un valor
 * que RCEL no tiene, dos comprobantes por un doble clic, o una condición cambiada después de emitir.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("condición de venta (0188, DEC-FIS-045)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 8);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const filas = async <T extends Record<string, unknown>>(texto: string, p: unknown[] = []) =>
    (await dueno.query<T>(texto, p)).rows;

  async function preparar() {
    const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
    const reloj = new RelojDePrueba(new Date());
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    return { e, reloj, casos };
  }

  const guardada = async (id: string) =>
    (
      await filas<{ condicion: string[] | null; version: number }>(
        "select condicion_de_venta as condicion, version_de_representacion as version from comprobante where id = $1",
        [id],
      )
    )[0];

  describe("la base", () => {
    const valida = async (valor: unknown) =>
      (
        await filas<{ ok: boolean }>("select condicion_de_venta_valida($1::text[]) as ok", [valor])
      )[0]?.ok;

    it("acepta exactamente la lista del dominio, en su orden, y nada más (las dos puntas coinciden)", async () => {
      for (const codigo of CONDICIONES_DE_VENTA) expect(await valida([codigo]), codigo).toBe(true);
      expect(await valida([...CONDICIONES_DE_VENTA])).toBe(true);
      expect(await valida([...CONDICIONES_DE_VENTA].reverse())).toBe(false);
      expect(await valida(["CONTADO", "CONTADO"])).toBe(false);
      expect(await valida([])).toBe(false);
      expect(await valida(["EFECTIVO"])).toBe(false);
      expect(await valida(["contado"])).toBe(false);
      expect(await valida([null])).toBe(false);
    });

    it("la obligación empieza en la misma versión que la impresión (la base escribe el número a mano)", async () => {
      const [fila] = await filas<{ def: string; validada: boolean }>(
        `select pg_get_constraintdef(oid) as def, convalidated as validada from pg_constraint
          where conname = 'comprobante_condicion_de_venta_obligatoria_ck'`,
      );
      expect(fila?.validada).toBe(true);
      expect(fila?.def).toContain(
        `version_de_representacion < ${PRIMERA_VERSION_CON_CONDICION_DE_VENTA}`,
      );
    });

    it("una vez emitida no se cambia: ni el dueño de la base puede tocarla", async () => {
      const { e, reloj, casos } = await preparar();
      const r = await casos.emitirComprobanteManual(e.como(reloj.ahora()), facturaManual(e));
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      await expect(
        dueno.query("update comprobante set condicion_de_venta = '{CHEQUE}' where id = $1", [
          r.valor.comprobanteId,
        ]),
      ).rejects.toMatchObject({ constraint: "comprobante_inmutable" });
      expect((await guardada(r.valor.comprobanteId))?.condicion).toEqual(["CONTADO"]);
    });

    it("un comprobante de la versión 7 no nace sin condición; uno de la 6 (el código anterior) sí, nulo", async () => {
      const { e, reloj, casos } = await preparar();
      const r = await casos.emitirComprobanteManual(e.como(reloj.ahora()), facturaManual(e));
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      const copiar = (version: number) => {
        const clave = randomUUID();
        return dueno.query(
          `insert into comprobante (id, empresa_id, emisor_id, punto_de_venta_id, ambiente, origen_tipo, origen_id, clase, tipo_comprobante,
             concepto, moneda, modo_de_precio, total, neto_gravado, iva, exento, no_gravado, datos_fiscales_id, emisor_cuit,
             emisor_razon_social, emisor_condicion_iva, emisor_domicilio_fiscal, emisor_inicio_actividades, emisor_iibb_numero,
             emisor_iibb_condicion, punto_de_venta_numero, punto_de_venta_domicilio, receptor_nombre, receptor_documento_tipo,
             receptor_documento_numero, receptor_condicion_iva, receptor_domicilio, huella, version_de_representacion, creado_por)
           select $2::uuid, empresa_id, emisor_id, punto_de_venta_id, ambiente, origen_tipo, $2::text, clase, tipo_comprobante, concepto, moneda,
             modo_de_precio, total, neto_gravado, iva, exento, no_gravado, datos_fiscales_id, emisor_cuit, emisor_razon_social,
             emisor_condicion_iva, emisor_domicilio_fiscal, emisor_inicio_actividades, emisor_iibb_numero, emisor_iibb_condicion,
             punto_de_venta_numero, punto_de_venta_domicilio, receptor_nombre, receptor_documento_tipo, receptor_documento_numero,
             receptor_condicion_iva, receptor_domicilio, huella, $3::smallint, creado_por
             from comprobante where id = $1`,
          [r.valor.comprobanteId, clave, version],
        );
      };
      // Las verificaciones diferidas (renglones y cuadre) correrían al confirmar: se mira solo el alta, dentro de una transacción que se deshace.
      await dueno.query("begin");
      try {
        await expect(copiar(PRIMERA_VERSION_CON_CONDICION_DE_VENTA)).rejects.toMatchObject({
          constraint: "comprobante_condicion_de_venta_obligatoria_ck",
        });
      } finally {
        await dueno.query("rollback");
      }
      await dueno.query("begin");
      try {
        await expect(copiar(PRIMERA_VERSION_CON_CONDICION_DE_VENTA - 1)).resolves.toBeDefined();
      } finally {
        await dueno.query("rollback");
      }
    });
  });

  describe("emitir", () => {
    it("se guarda en el orden de RCEL, con la versión 7, aunque se haya tildado en otro orden", async () => {
      const { e, reloj, casos } = await preparar();
      const r = await casos.emitirComprobanteManual(
        e.como(reloj.ahora()),
        facturaManual(e, { condicionDeVenta: ["CUENTA_CORRIENTE", "CONTADO", "TARJETA_DEBITO"] }),
      );
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      expect(await guardada(r.valor.comprobanteId)).toEqual({
        condicion: ["CONTADO", "TARJETA_DEBITO", "CUENTA_CORRIENTE"],
        version: 7,
      });
    });

    it("idempotencia: repetir el mismo pedido (aunque tildado en otro orden) da yaExistia; con otra condición, CLAVE_REUTILIZADA; nada cambia", async () => {
      const { e, reloj, casos } = await preparar();
      const pedido = facturaManual(e, { condicionDeVenta: ["CHEQUE", "CONTADO"] });
      const primero = await casos.emitirComprobanteManual(e.como(reloj.ahora()), pedido);
      if (!primero.ok) throw new Error(JSON.stringify(primero.error));
      const repetido = await casos.emitirComprobanteManual(e.como(reloj.ahora()), {
        ...pedido,
        condicionDeVenta: ["CONTADO", "CHEQUE"],
      });
      expect(repetido).toEqual({ ok: true, valor: { ...primero.valor, yaExistia: true } });
      expect(
        await casos.emitirComprobanteManual(e.como(reloj.ahora()), {
          ...pedido,
          condicionDeVenta: ["OTRA"],
        }),
      ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
      expect((await guardada(primero.valor.comprobanteId))?.condicion).toEqual([
        "CONTADO",
        "CHEQUE",
      ]);
      const [{ n } = { n: -1 }] = await filas<{ n: number }>(
        "select count(*)::int as n from comprobante where empresa_id = $1",
        [e.empresa],
      );
      expect(n).toBe(1);
    });

    it("concurrencia: dos emisiones simultáneas de la misma clave dan UN comprobante con la condición; la otra, yaExistia", async () => {
      const { e, reloj, casos } = await preparar();
      const pedido = facturaManual(e, { condicionDeVenta: ["TRANSFERENCIA_BANCARIA"] });
      const [a, b] = await correrEnParalelo(2, () =>
        casos.emitirComprobanteManual(e.como(reloj.ahora()), pedido),
      );
      if (a === undefined || b === undefined || !a.ok || !b.ok) {
        throw new Error(JSON.stringify([a, b]));
      }
      expect(a.valor.comprobanteId).toBe(b.valor.comprobanteId);
      expect([a.valor.yaExistia, b.valor.yaExistia].sort()).toEqual([false, true]);
      const rows = await filas<{ condicion: string[] }>(
        "select condicion_de_venta as condicion from comprobante where empresa_id = $1",
        [e.empresa],
      );
      expect(rows).toEqual([{ condicion: ["TRANSFERENCIA_BANCARIA"] }]);
    });

    it("validación en el servidor: vacía, repetida o fuera de la lista se rechaza antes de escribir (sin comprobante, auditoría ni trabajo)", async () => {
      const { e, reloj, casos } = await preparar();
      for (const condicionDeVenta of [[], ["CONTADO", "CONTADO"], ["EFECTIVO"]]) {
        expect(
          await casos.emitirComprobanteManual(
            e.como(reloj.ahora()),
            facturaManual(e, { condicionDeVenta }),
          ),
          JSON.stringify(condicionDeVenta),
        ).toEqual({ ok: false, error: { codigo: "CONDICION_DE_VENTA_INVALIDA" } });
      }
      const [{ comprobantes, auditorias } = { comprobantes: -1, auditorias: -1 }] = await filas<{
        comprobantes: number;
        auditorias: number;
      }>(
        `select (select count(*)::int from comprobante where empresa_id = $1) as comprobantes,
                (select count(*)::int from auditoria_empresa where empresa_id = $1 and accion = 'COMPROBANTE_CREADO') as auditorias`,
        [e.empresa],
      );
      expect({ comprobantes, auditorias }).toEqual({ comprobantes: 0, auditorias: 0 });
    });

    it("la nota de crédito lleva la que se eligió para ella, no la de la factura", async () => {
      const { e, reloj, casos } = await preparar();
      const factura = await casos.emitirComprobanteManual(e.como(reloj.ahora()), facturaManual(e));
      if (!factura.ok) throw new Error(JSON.stringify(factura.error));
      const id = factura.valor.comprobanteId as ComprobanteId;
      const validada = await casos.validarComprobante(e.sistema(reloj.ahora()), {
        comprobanteId: id,
      });
      if (!validada.ok) throw new Error(JSON.stringify(validada.error));
      const nota = await casos.emitirNotaDeCredito(
        e.como(reloj.ahora()),
        notaManual(id, { condicionDeVenta: ["CHEQUE"] }),
      );
      if (!nota.ok) throw new Error(JSON.stringify(nota.error));
      expect((await guardada(nota.valor.comprobanteId))?.condicion).toEqual(["CHEQUE"]);
      expect((await guardada(id))?.condicion).toEqual(["CONTADO"]);
    });
  });
});
