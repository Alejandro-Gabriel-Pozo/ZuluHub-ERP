import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import {
  ANONIMIZAR,
  ANONIMIZAR_PARTE,
  type Cierre,
  cerrarEstadia,
  crearEstadia,
  crearParte,
  fallo,
} from "./reservas-estadia-cliente-apoyo";
import type { SesionDePrueba } from "./sesiones";

/**
 * Migración 0178 (Reservas): la estadía se vincula UNA vez con un cliente (`parte`) de su empresa y, vinculada, se puede anonimizar UNA vez. SQL directo con el rol de la aplicación sobre una base
 * propia; cada caso corre en una transacción que se deshace (`conAppDe`). Previene: un vínculo que se cambia o se quita, un cliente de otra empresa, anonimizar a quien no está vinculado, una
 * anonimización que de paso cambia otra cosa o deja datos personales, y que lo cerrado deje de ser inmutable para todo lo demás.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const CIERRES: Cierre[] = ["FINALIZADA", "CANCELADA", "NO_SHOW"];

describe.skipIf(base === null)("migración 0178: cliente y anonimización de la estadía", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const b = () => propia.base;
  const poner = (s: SesionDePrueba, id: string, set: string, p: unknown[] = []) =>
    s.intentar(`update estadia set ${set} where id = $1`, [id, ...p]);
  /** Estadía y cliente listos dentro de la sesión. */
  const montar = async (s: SesionDePrueba) => ({
    id: await crearEstadia(s, m),
    parte: await crearParte(dueno, m),
  });
  const leer = async (s: SesionDePrueba, id: string) => {
    const r = await s.intentar(
      "select parte_id, anonimizada_en, titular, telefono, email, documento_tipo, documento_numero, nota from estadia where id = $1",
      [id],
    );
    acepta(r);
    return r.ok ? (r.rows[0] as Record<string, unknown>) : {};
  };

  it("V1: una estadía confirmada se vincula con un cliente de su empresa y queda guardado", async () => {
    await conAppDe(b(), m, async (s) => {
      const { id, parte } = await montar(s);
      expect((await leer(s, id))["parte_id"]).toBeNull();
      acepta(await poner(s, id, "parte_id = $2", [parte]));
      expect((await leer(s, id))["parte_id"]).toBe(parte);
    });
  });

  it.each(CIERRES)("V1: una estadía %s también se vincula", async (como) => {
    await conAppDe(b(), m, async (s) => {
      const { id, parte } = await montar(s);
      await cerrarEstadia(s, m, id, como);
      acepta(await poner(s, id, "parte_id = $2", [parte]));
      expect((await leer(s, id))["parte_id"]).toBe(parte);
    });
  });

  it("V1: el vínculo se fija una sola vez: no se cambia, no se quita y no admite otra columna a la vez", async () => {
    await conAppDe(b(), m, async (s) => {
      const { id, parte } = await montar(s);
      const otro = await crearParte(dueno, m);
      // vincular y cambiar otra cosa a la vez
      expect(fallo(await poner(s, id, "parte_id = $2, titular = 'Otra'", [parte]))).toBe(
        "estadia_cliente_fijo",
      );
      expect(fallo(await poner(s, id, "parte_id = $2, adultos = 1", [parte]))).toBe(
        "estadia_cliente_fijo",
      );
      acepta(await poner(s, id, "parte_id = $2", [parte]));
      expect(fallo(await poner(s, id, "parte_id = $2", [otro]))).toBe("estadia_cliente_fijo");
      expect(fallo(await poner(s, id, "parte_id = null"))).toBe("estadia_cliente_fijo");
      expect(fallo(await poner(s, id, "parte_id = $2, titular = 'Otra'", [otro]))).toBe(
        "estadia_cliente_fijo",
      );
      expect((await leer(s, id))["parte_id"]).toBe(parte);
    });
  });

  it("V1: quitar el vínculo falla también en una estadía cerrada; repetir el MISMO cliente es un cambio nulo (lo cerrado sigue cerrado)", async () => {
    await conAppDe(b(), m, async (s) => {
      const { id, parte } = await montar(s);
      acepta(await poner(s, id, "parte_id = $2", [parte]));
      // documentado: la fijeza mira cambios; repetir el mismo valor no cambia nada y se rige por lo demás (abierta: pasa; cerrada: estadia_cerrada)
      acepta(await poner(s, id, "parte_id = $2", [parte]));
      await cerrarEstadia(s, m, id, "CANCELADA");
      expect(fallo(await poner(s, id, "parte_id = $2", [parte]))).toBe("estadia_cerrada");
      expect(fallo(await poner(s, id, "parte_id = null"))).toBe("estadia_cliente_fijo");
    });
  });

  it("V1: aislamiento: un cliente de otra empresa o inexistente se rechaza sin distinguir cuál (el disparador de V4 mira solo la empresa de la estadía)", async () => {
    await conAppDe(b(), m, async (s) => {
      const id = await crearEstadia(s, m);
      const ajena = await crearParte(dueno, otra);
      for (const parte of [ajena, randomUUID()]) {
        const r = await poner(s, id, "parte_id = $2", [parte]);
        expect(r.ok).toBe(false);
        if (!r.ok)
          expect([r.codigo, r.restriccion]).toEqual(["23514", "estadia_cliente_anonimizado"]);
      }
    });
  });

  it("V4: un cliente anonimizado no se vincula; uno inactivo sí", async () => {
    const anonimizada = await crearParte(dueno, m);
    await dueno.query(ANONIMIZAR_PARTE, [anonimizada]);
    const inactiva = await crearParte(dueno, m);
    await dueno.query("update parte set estado = 'INACTIVA' where id = $1", [inactiva]);
    await conAppDe(b(), m, async (s) => {
      const id = await crearEstadia(s, m);
      const r = await poner(s, id, "parte_id = $2", [anonimizada]);
      expect(r.ok).toBe(false);
      if (!r.ok)
        expect([r.codigo, r.restriccion]).toEqual(["23514", "estadia_cliente_anonimizado"]);
      acepta(await poner(s, id, "parte_id = $2", [inactiva]));
    });
  });

  it("V2: una estadía vinculada se anonimiza (confirmada y cerrada) y queda con los datos vaciados", async () => {
    for (const como of [null, ...CIERRES]) {
      await conAppDe(b(), m, async (s) => {
        const { id, parte } = await montar(s);
        if (como !== null) await cerrarEstadia(s, m, id, como);
        acepta(await poner(s, id, "parte_id = $2", [parte]));
        acepta(await s.intentar(ANONIMIZAR, [id]));
        const f = await leer(s, id);
        expect(f["titular"]).toBe("Anonimizado");
        for (const c of ["telefono", "email", "documento_tipo", "documento_numero", "nota"]) {
          expect(f[c], c).toBeNull();
        }
        expect(f["anonimizada_en"]).not.toBeNull();
        expect(f["parte_id"]).toBe(parte);
      });
    }
  });

  it("V2: sin vínculo no se anonimiza; dos veces tampoco; con otra columna a la vez tampoco", async () => {
    await conAppDe(b(), m, async (s) => {
      const { id, parte } = await montar(s);
      expect(fallo(await s.intentar(ANONIMIZAR, [id]))).toBe("estadia_anonimizacion_acotada");
      acepta(await poner(s, id, "parte_id = $2", [parte]));
      const con = (extra: string) => ANONIMIZAR.replace(" where", `, ${extra} where`);
      for (const extra of [
        "salida = '2026-12-24'",
        "adultos = 1",
        "importe_pactado = '1.00'",
        "estado = 'CANCELADA'",
      ]) {
        expect(fallo(await s.intentar(con(extra), [id])), extra).toBe(
          "estadia_anonimizacion_acotada",
        );
      }
      acepta(await s.intentar(ANONIMIZAR, [id]));
      // en la misma transacción now() no cambia (sería un cambio nulo): se usa el reloj real para que sea una segunda anonimización
      const otraVez = ANONIMIZAR.replace("now()", "clock_timestamp()");
      expect(fallo(await s.intentar(otraVez, [id]))).toBe("estadia_anonimizacion_acotada");
      expect(fallo(await poner(s, id, "anonimizada_en = null"))).toBe(
        "estadia_anonimizacion_acotada",
      );
    });
  });

  it("V2: poner la marca dejando datos personales lo rechaza la restricción de la fila (23514)", async () => {
    await conAppDe(b(), m, async (s) => {
      const { id, parte } = await montar(s);
      acepta(await poner(s, id, "parte_id = $2", [parte]));
      for (const set of [
        "anonimizada_en = now()",
        "anonimizada_en = now(), titular = 'Anonimizado'",
        "anonimizada_en = now(), titular = 'Ana', telefono = null, email = null, documento_tipo = null, documento_numero = null, nota = null",
        "anonimizada_en = now(), titular = 'Anonimizado', telefono = null, email = null, documento_tipo = null, documento_numero = null",
      ]) {
        const r = await poner(s, id, set);
        expect(r.ok, set).toBe(false);
        if (!r.ok)
          expect([r.codigo, r.restriccion], set).toEqual(["23514", "estadia_anonimizada_ck"]);
      }
    });
  });

  it("lo demás sigue igual: lo cerrado no cambia, lo abierto se corrige y transiciona", async () => {
    await conAppDe(b(), m, async (s) => {
      const { id } = await montar(s);
      acepta(await poner(s, id, "titular = 'Otra', adultos = 1"));
      acepta(
        await poner(
          s,
          id,
          "estado = 'EN_CASA', entrada_registrada_por = $2, entrada_registrada_en = $3",
          [m.persona, "2026-12-11T12:00:00Z"],
        ),
      );
    });
    await conAppDe(b(), m, async (s) => {
      const { id, parte } = await montar(s);
      await cerrarEstadia(s, m, id, "NO_SHOW");
      expect(fallo(await poner(s, id, "titular = 'Otra'"))).toBe("estadia_cerrada");
      expect(fallo(await poner(s, id, "nota = 'x'"))).toBe("estadia_cerrada");
      // y el vínculo no abre la puerta a más: vinculada y cerrada sigue cerrada
      acepta(await poner(s, id, "parte_id = $2", [parte]));
      expect(fallo(await poner(s, id, "titular = 'Otra'"))).toBe("estadia_cerrada");
    });
  });

  it("privilegios: la aplicación actualiza parte_id y anonimizada_en; no creada_por ni borra", async () => {
    await conAppDe(b(), m, async (s) => {
      const { id, parte } = await montar(s);
      acepta(await poner(s, id, "parte_id = $2", [parte]));
      acepta(await s.intentar(ANONIMIZAR, [id]));
      for (const r of [
        await poner(s, id, "creada_por = $2", [m.persona]),
        await s.intentar("delete from estadia where id = $1", [id]),
      ]) {
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.codigo).toBe("42501");
      }
    });
  });
});
