import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { acepta, intentoDelDueno, sinConfirmar } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * Migración 0182 (T1b): siembra las clases A_COBRAR CREDITO_A_FAVOR (admite vencimiento) y SENA (no admite: P-V3-1 = A), se puede correr dos veces, el libro rechaza una seña con
 * vencimiento, y la reversión frena (55000) con asientos de esas clases y, sin ellos, quita las dos filas, deja el disparador del catálogo encendido y borra su fila de `migracion`.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const MIGRACION = "0182_clases_a_cobrar_credito_a_favor_y_sena.sql";
const REVERSION = "reversiones/0182_revertir_clases_a_cobrar_credito_a_favor_y_sena.sql";
const leer = (archivo: string) => readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");

describe.skipIf(base === null)("0182: el crédito a favor y la seña del cliente", () => {
  let c: MontajeDeCompras;
  let empresa: string;
  let persona: string;
  let parte: string;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    const e = await c.escenario();
    empresa = e.empresa;
    persona = e.gerente.personaId as string;
    parte = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const clases = () =>
    c.dueno.query<{
      clase: string;
      signo: string;
      exige_detalle: boolean;
      admite_vencimiento: boolean;
    }>(
      "select clase, signo, exige_detalle, admite_vencimiento from clase_de_asiento where sentido = 'A_COBRAR' and clase in ('CREDITO_A_FAVOR', 'SENA') order by clase",
    );
  const asiento = (clase: string, venceEl: string | null, sufijo: string) =>
    intentoDelDueno(
      c.dueno,
      `insert into asiento_de_saldo (empresa_id, parte_id, sentido, clase, importe, origen_tipo, origen_id, vence_el, clave_idempotencia, huella, hecho_en, registrado_por)
         values ($1, $2, 'A_COBRAR', $3, -100, 'reservas.prueba', gen_random_uuid(), $4, $5, repeat('c', 64), now(), $6)`,
      [empresa, parte, clase, venceEl, `clave-${String(Date.now())}-${sufijo}`, persona],
    );

  it("las dos clases quedan sembradas una sola vez, restan, sin detalle; el crédito admite vencimiento y la seña no; correr la migración otra vez no cambia nada", async () => {
    const esperado = [
      { clase: "CREDITO_A_FAVOR", signo: "-", exige_detalle: false, admite_vencimiento: true },
      { clase: "SENA", signo: "-", exige_detalle: false, admite_vencimiento: false },
    ];
    expect((await clases()).rows).toEqual(esperado);
    await sinConfirmar(c.dueno, async () => {
      acepta(await intentoDelDueno(c.dueno, await leer(MIGRACION)));
      expect((await clases()).rows).toEqual(esperado);
    });
  });

  it("el libro rechaza una seña con vencimiento y acepta un crédito a favor con vencimiento", async () => {
    await sinConfirmar(c.dueno, async () => {
      const sena = await asiento("SENA", "2027-01-01", "sena");
      expect(sena.ok ? "" : sena.codigo).toBe("23514");
      expect(sena.ok ? null : sena.restriccion).toBe("asiento_de_saldo_vencimiento_no_admitido");
    });
    await sinConfirmar(c.dueno, async () => {
      acepta(await asiento("CREDITO_A_FAVOR", "2027-01-01", "credito"));
    });
  });

  it("la reversión frena (55000) si hay asientos de esas clases y no toca nada", async () => {
    const reversion = await leer(REVERSION);
    for (const clase of ["CREDITO_A_FAVOR", "SENA"]) {
      await sinConfirmar(c.dueno, async () => {
        acepta(await asiento(clase, null, `rev-${clase}`));
        const frena = await intentoDelDueno(c.dueno, reversion);
        expect(frena.ok ? "" : frena.codigo).toBe("55000");
      });
    }
    expect((await clases()).rows).toHaveLength(2);
  });

  it("sin asientos la reversión quita las dos filas, deja el disparador del catálogo encendido, corre dos veces y borra su fila de `migracion`", async () => {
    const reversion = await leer(REVERSION);
    await sinConfirmar(c.dueno, async () => {
      acepta(await intentoDelDueno(c.dueno, reversion));
      acepta(await intentoDelDueno(c.dueno, reversion));
      expect((await clases()).rows).toEqual([]);
      const disparador = await c.dueno.query<{ tgenabled: string }>(
        "select tgenabled from pg_trigger where tgname = 'clase_de_asiento_solo_insercion'",
      );
      expect(disparador.rows).toEqual([{ tgenabled: "O" }]);
      const fila = await c.dueno.query("select 1 from migracion where nombre = $1", [MIGRACION]);
      expect(fila.rowCount).toBe(0);
    });
    expect((await clases()).rows).toHaveLength(2);
  });
});
