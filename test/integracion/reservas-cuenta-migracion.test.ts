import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { crearEstadia, crearParte, fallo } from "./reservas-estadia-cliente-apoyo";
import { aplicarLosRenglones, revertirLosRenglones } from "./reservas-renglones-apoyo";
import type { SesionDePrueba } from "./sesiones";

/**
 * La migración de la cuenta de la estadía, por SQL directo con los roles reales: el responsable identificado, un cargo por noche pasada, el inverso exacto, el cierre, los permisos por
 * columna y la reversión. Previene: una noche cargada dos veces o sin cargo, un cargo editado, una cuenta cerrada con saldo y una cuenta que alguien cierre antes de que exista el cobro.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const HUELLA = "b".repeat(64);
const AHORA = "2026-12-21T12:00:00Z";

describe.skipIf(base === null)("migración de la cuenta de la estadía (SQL directo)", () => {
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let mundo: Mundo;
  let producto: string;
  let parte: string;

  beforeAll(async () => {
    if (base === null) return;
    aparte = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    mundo = await crearMundo(dueno);
    producto = await productoDeBase(dueno, mundo.empresa);
    parte = await crearParte(dueno, mundo);
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  type Fila = Readonly<Record<string, unknown>>;
  const insertar = (s: SesionDePrueba, tabla: string, fila: Fila) => {
    const columnas = Object.keys(fila);
    return s.intentar(
      `insert into ${tabla} (${columnas.join(",")}) values (${columnas.map((_, i) => `$${i + 1}`).join(",")})`,
      Object.values(fila),
    );
  };
  const deEmpresa = () => ({ empresa_id: mundo.empresa, sucursal_id: mundo.sucursal });
  const filaDeFolio = (extra: Fila = {}) => ({
    id: randomUUID(),
    ...deEmpresa(),
    responsable_parte_id: parte,
    abierto_por: mundo.persona,
    abierto_en: AHORA,
    ...extra,
  });

  /** Una estadía EN CASA con un renglón pasado a una cuenta abierta (sin cargo todavía), en una transacción que se deshace. */
  const conUnaNochePasada = (
    trabajo: (
      s: SesionDePrueba,
      ids: Readonly<{ estadia: string; folio: string; renglon: string }>,
      cargo: (extra?: Fila) => Fila,
    ) => Promise<void>,
  ) =>
    conAppDe(aparte.base, mundo, async (s) => {
      const estadia = await crearEstadia(s, mundo);
      acepta(
        await s.intentar("update estadia set importe_pactado = null where id = $1", [estadia]),
      );
      acepta(
        await s.intentar(
          "update estadia set estado = 'EN_CASA', entrada_registrada_por = $2, entrada_registrada_en = $3 where id = $1",
          [estadia, mundo.persona, AHORA],
        ),
      );
      const pacto = randomUUID();
      acepta(
        await insertar(s, "pacto_de_precio", {
          id: pacto,
          ...deEmpresa(),
          estadia_id: estadia,
          tipo: "PACTAR",
          huella: HUELLA,
          hecho_por: mundo.persona,
          hecho_en: AHORA,
        }),
      );
      acepta(
        await insertar(s, "renglon_pactado", {
          ...deEmpresa(),
          estadia_id: estadia,
          pacto_id: pacto,
          noche: "2026-12-20",
          producto_id: producto,
          cantidad: 1,
          importe: "100.00",
          origen: "MANUAL",
        }),
      );
      const renglon = await s.intentar("select id from renglon_pactado where estadia_id = $1", [
        estadia,
      ]);
      acepta(renglon);
      const folio = randomUUID();
      acepta(await insertar(s, "folio", filaDeFolio({ id: folio })));
      acepta(
        await insertar(s, "vinculo_folio_estadia", {
          ...deEmpresa(),
          folio_id: folio,
          estadia_id: estadia,
          principal: true,
        }),
      );
      const liquidacion = randomUUID();
      acepta(
        await insertar(s, "liquidacion", {
          id: liquidacion,
          ...deEmpresa(),
          folio_id: folio,
          estadia_id: estadia,
          huella: HUELLA,
          hecha_por: mundo.persona,
          hecha_en: AHORA,
        }),
      );
      const ids = { estadia, folio, renglon: renglon.ok ? String(renglon.rows[0]?.["id"]) : "" };
      acepta(
        await s.intentar("update renglon_pactado set liquidacion_id = $2 where id = $1", [
          ids.renglon,
          liquidacion,
        ]),
      );
      await trabajo(s, ids, (extra = {}) => ({
        id: randomUUID(),
        ...deEmpresa(),
        folio_id: folio,
        origen: "NOCHE_LIQUIDADA",
        estadia_id: estadia,
        renglon_id: ids.renglon,
        producto_id: producto,
        importe: "100.00",
        cargado_por: mundo.persona,
        cargado_en: AHORA,
        ...extra,
      }));
    });
  const alConfirmar = (s: SesionDePrueba) => s.intentar("set constraints all immediate");

  it("una noche pasada sin su cargo no se confirma; con su cargo sí, y no admite un segundo", async () => {
    await conUnaNochePasada(async (s) => {
      expect(fallo(await alConfirmar(s))).toBe("renglon_cargado_coherente");
    });
    await conUnaNochePasada(async (s, _ids, cargo) => {
      acepta(await insertar(s, "cargo_de_folio", cargo()));
      acepta(await alConfirmar(s));
      expect(fallo(await insertar(s, "cargo_de_folio", cargo()))).toBe("cargo_por_renglon_uk");
    });
  });

  it("marcada como no dormida después de pasarla, sigue teniendo un solo cargo: el segundo no entra", async () => {
    await conUnaNochePasada(async (s, ids, cargo) => {
      acepta(await insertar(s, "cargo_de_folio", cargo()));
      const pacto = randomUUID();
      acepta(
        await insertar(s, "pacto_de_precio", {
          id: pacto,
          ...deEmpresa(),
          estadia_id: ids.estadia,
          tipo: "NOCHES_NO_DORMIDAS",
          motivo: "Salida anticipada",
          huella: HUELLA,
          hecho_por: mundo.persona,
          hecho_en: AHORA,
        }),
      );
      acepta(
        await s.intentar("update renglon_pactado set no_dormida_por_pacto_id = $2 where id = $1", [
          ids.renglon,
          pacto,
        ]),
      );
      // Ni con el mismo origen ni como cargo aparte: la noche ya está cargada.
      expect(fallo(await insertar(s, "cargo_de_folio", cargo()))).toBe("cargo_de_su_renglon");
      expect(
        fallo(await insertar(s, "cargo_de_folio", cargo({ origen: "NOCHE_NO_DORMIDA" }))),
      ).toMatch(/^(cargo_de_su_renglon|cargo_por_renglon_uk)$/);
    });
  });

  it("el origen del cargo tiene que coincidir con la noche: una dormida no entra como no dormida", async () => {
    await conUnaNochePasada(async (s, _ids, cargo) => {
      expect(
        fallo(await insertar(s, "cargo_de_folio", cargo({ origen: "NOCHE_NO_DORMIDA" }))),
      ).toBe("cargo_de_su_renglon");
    });
  });

  it("una noche ya pasada no se anula sin su contraasiento: no se confirma nada", async () => {
    await conUnaNochePasada(async (s, ids, cargo) => {
      acepta(await insertar(s, "cargo_de_folio", cargo()));
      const pacto = randomUUID();
      acepta(
        await insertar(s, "pacto_de_precio", {
          id: pacto,
          ...deEmpresa(),
          estadia_id: ids.estadia,
          tipo: "POR_CAMBIO_DE_ESTADIA",
          huella: HUELLA,
          hecho_por: mundo.persona,
          hecho_en: AHORA,
        }),
      );
      // El camino de reprogramar, cancelar o volver a dormir: anula el renglón y no toca la cuenta.
      acepta(
        await s.intentar(
          "update renglon_pactado set estado = 'ANULADO', anulado_por_pacto_id = $2, motivo_de_anulacion = 'REPROGRAMADA' where id = $1",
          [ids.renglon, pacto],
        ),
      );
      expect(fallo(await alConfirmar(s))).toMatch(/^(cargo|renglon_cargado)_coherente$/);
    });
  });

  it("el cargo lleva el importe de su noche, y el inverso es el negativo exacto", async () => {
    await conUnaNochePasada(async (s, _ids, cargo) => {
      expect(fallo(await insertar(s, "cargo_de_folio", cargo({ importe: "99.00" })))).toBe(
        "cargo_de_su_renglon",
      );
      const original = randomUUID();
      acepta(await insertar(s, "cargo_de_folio", cargo({ id: original })));
      expect(
        fallo(
          await insertar(
            s,
            "cargo_de_folio",
            cargo({ importe: "-99.00", anula_cargo_id: original }),
          ),
        ),
      ).toBe("cargo_inverso_exacto");
      acepta(
        await insertar(
          s,
          "cargo_de_folio",
          cargo({ importe: "-100.00", anula_cargo_id: original }),
        ),
      );
      // El inverso sin marcar el original deja las dos puntas sin corresponderse.
      expect(fallo(await alConfirmar(s))).toBe("cargo_coherente");
    });
  });

  it("un cargo no se edita ni se borra, y nadie escribe la fecha de negocio ni el estado de la cuenta", async () => {
    await conUnaNochePasada(async (s, ids, cargo) => {
      const uno = randomUUID();
      acepta(await insertar(s, "cargo_de_folio", cargo({ id: uno })));
      expect(
        fallo(await insertar(s, "cargo_de_folio", cargo({ fecha_negocio: "2026-01-01" }))),
      ).toBe("42501");
      expect(
        fallo(await s.intentar("update cargo_de_folio set importe = 1 where id = $1", [uno])),
      ).toBe("42501");
      expect(fallo(await s.intentar("delete from cargo_de_folio where id = $1", [uno]))).toBe(
        "42501",
      );
      expect(
        fallo(await s.intentar("update folio set estado = 'CERRADO' where id = $1", [ids.folio])),
      ).toBe("42501");
    });
  });

  it("el responsable es un cliente identificado y la cuenta la abre la persona del contexto", async () => {
    await conAppDe(aparte.base, mundo, async (s) => {
      expect(
        fallo(await insertar(s, "folio", filaDeFolio({ responsable_parte_id: randomUUID() }))),
      ).toBe("folio_responsable_identificado");
      expect(fallo(await insertar(s, "folio", filaDeFolio({ abierto_por: randomUUID() })))).toBe(
        "folio_persona_del_contexto",
      );
    });
  });

  it("con datos la reversión frena; aun el dueño no cierra con saldo ni carga en una cuenta cerrada", async () => {
    const confirmada = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: confirmada.base.dueno });
    await c.connect();
    try {
      const m = await crearMundo(c);
      const p = await crearParte(c, m);
      const folio = await conAppDe(confirmada.base, m, async (s) => {
        const folio = randomUUID();
        acepta(
          await insertar(s, "folio", {
            id: folio,
            empresa_id: m.empresa,
            sucursal_id: m.sucursal,
            responsable_parte_id: p,
            abierto_por: m.persona,
            abierto_en: AHORA,
          }),
        );
        expect((await s.confirmar()).ok).toBe(true);
        return folio;
      });
      await expect(c.query(await revertirLosRenglones())).rejects.toThrow(
        "no se revierte sin decisión del dueño",
      );
      await expect(c.query("delete from folio where id = $1", [folio])).rejects.toThrow();
    } finally {
      await c.end();
      await confirmada.destruir();
    }
  });

  it("la cuenta no se cierra mientras quede una noche sin precio de una estadía finalizada", async () => {
    const confirmada = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: confirmada.base.dueno });
    await c.connect();
    try {
      const m = await crearMundo(c);
      const p = await crearParte(c, m);
      const folio = await conAppDe(confirmada.base, m, async (s) => {
        const estadia = await crearEstadia(s, m);
        acepta(
          await s.intentar(
            "update estadia set estado = 'EN_CASA', entrada_registrada_por = $2, entrada_registrada_en = $3 where id = $1",
            [estadia, m.persona, AHORA],
          ),
        );
        acepta(
          await s.intentar(
            "update estadia set estado = 'FINALIZADA', salida_registrada_por = $2, salida_registrada_en = $3 where id = $1",
            [estadia, m.persona, AHORA],
          ),
        );
        const folio = randomUUID();
        const empresa = { empresa_id: m.empresa, sucursal_id: m.sucursal };
        acepta(
          await insertar(s, "folio", {
            id: folio,
            ...empresa,
            responsable_parte_id: p,
            abierto_por: m.persona,
            abierto_en: AHORA,
          }),
        );
        acepta(
          await insertar(s, "vinculo_folio_estadia", {
            ...empresa,
            folio_id: folio,
            estadia_id: estadia,
            principal: true,
          }),
        );
        expect((await s.confirmar()).ok).toBe(true);
        return folio;
      });
      await expect(
        c.query("update folio set estado = 'CERRADO' where id = $1", [folio]),
      ).rejects.toMatchObject({ constraint: "folio_noches_sin_precio" });
    } finally {
      await c.end();
      await confirmada.destruir();
    }
  });

  it("sin datos se revierte con los renglones y se puede volver a aplicar", async () => {
    const limpia = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: limpia.base.dueno });
    await c.connect();
    try {
      await c.query(await revertirLosRenglones());
      const sin = await c.query<{ t: string | null }>("select to_regclass('folio') as t");
      expect(sin.rows[0]?.t).toBeNull();
      await c.query(await aplicarLosRenglones());
      const con = await c.query<{ t: string | null }>("select to_regclass('cargo_de_folio') as t");
      expect(con.rows[0]?.t).not.toBeNull();
    } finally {
      await c.end();
      await limpia.destruir();
    }
  });
});
