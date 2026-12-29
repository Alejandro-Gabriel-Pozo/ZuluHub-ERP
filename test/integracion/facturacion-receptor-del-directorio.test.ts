import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
  type EscenarioDeCasos,
} from "./facturacion-casos-apoyo";

/** La factura puede nombrar un cliente del directorio (`receptorParteId`): tiene que ser de la empresa, queda en el comprobante y no se cambia. */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("facturación: el cliente del directorio como receptor", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 16);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  async function preparar() {
    const e = await crearEscenarioDeCasos(dueno, propia.base);
    const reloj = new RelojDePrueba(new Date());
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    return { e, casos, como: () => e.como(reloj.ahora()) };
  }

  async function cliente(e: EscenarioDeCasos): Promise<string> {
    const { rows } = await dueno.query<{ id: string }>(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por)
       values (gen_random_uuid(), $1, gen_random_uuid(), 'JURIDICA', 'Empresa Cliente', $2) returning id`,
      [e.empresa, e.como(new Date()).personaId],
    );
    return rows[0]?.id as string;
  }

  const delComprobante = async (empresa: string) =>
    (
      await dueno.query<{ id: string; receptor_parte_id: string | null }>(
        "select id, receptor_parte_id from comprobante where empresa_id = $1",
        [empresa],
      )
    ).rows;

  it("queda en el comprobante; el mismo envío dos veces a la vez da uno solo y con otro cliente es otro pedido", async () => {
    const p = await preparar();
    const uno = await cliente(p.e);
    const otro = await cliente(p.e);
    const pedido = facturaManual(p.e, { receptorParteId: uno });
    const dos = await Promise.all([
      p.casos.emitirComprobanteManual(p.como(), pedido),
      p.casos.emitirComprobanteManual(p.como(), pedido),
    ]);
    expect(dos.map((r) => r.ok)).toEqual([true, true]);
    expect(await delComprobante(p.e.empresa)).toEqual([
      { id: pedido.clave, receptor_parte_id: uno },
    ]);
    const cambiado = await p.casos.emitirComprobanteManual(p.como(), {
      ...pedido,
      receptorParteId: otro,
    });
    expect(cambiado).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
  });

  it("un cliente de otra empresa, desactivado o inventado no escribe nada", async () => {
    const p = await preparar();
    const q = await preparar();
    const ajeno = await cliente(q.e);
    const inactivo = await cliente(p.e);
    await dueno.query("update parte set estado = 'INACTIVA' where id = $1", [inactivo]);
    for (const receptorParteId of [ajeno, inactivo, randomUUID(), "no-es-un-id"]) {
      expect(
        await p.casos.emitirComprobanteManual(p.como(), facturaManual(p.e, { receptorParteId })),
      ).toEqual({ ok: false, error: "RECEPTOR_NO_ENCONTRADO" });
    }
    expect(await delComprobante(p.e.empresa)).toEqual([]);
  });

  it("emitido, el receptor no se cambia: la aplicación no tiene permiso de escribirlo", async () => {
    const { rows } = await dueno.query<{ puede: boolean }>(
      "select has_column_privilege('pedernal_app', 'comprobante', 'receptor_parte_id', 'UPDATE') as puede",
    );
    expect(rows[0]?.puede).toBe(false);
  });
});
