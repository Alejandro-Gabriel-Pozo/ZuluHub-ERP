import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearMundoDeGuardado, dia, id, valor } from "./tarifas-guardado-apoyo";

/**
 * Un guardado grande que se corta DESPUÉS de haber escrito la primera tanda: por un error, porque se cancela o porque se cae la conexión. Queda todo o nada, y el mismo pedido se
 * puede repetir.
 * Previene: precios copiados a medias, reglas sueltas, una tarifa vinculada sin copiar y un reintento que duplica.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("tarifas: un guardado grande cortado a la mitad", () => {
  const g0 = crearMundoDeGuardado();
  let e: Awaited<ReturnType<typeof g0.escena>>;
  /** 1.201 precios en el origen: más de una tanda. */
  const PRECIOS = 1201;
  beforeAll(async () => {
    if (base === null) return;
    await g0.preparar(base);
    e = await g0.escena();
    let version = e.tarifa.version;
    const periodos: string[] = [];
    for (let semana = 0; semana < 40; semana++) {
      const alta = valor(
        await g0.tarifas.agregarPeriodo(g0.mundo.ctx(), {
          id: id(),
          tarifaId: e.tarifa.id,
          versionEsperada: version,
          desde: dia(100 + semana * 7),
          hasta: dia(107 + semana * 7),
        }),
      );
      version = alta.tarifa.version;
      periodos.push(alta.periodo.id);
    }
    const celdas = periodos.flatMap((periodoId) =>
      Array.from({ length: 30 }, (_, k) => ({
        ...e.celda("1000"),
        id: id(),
        periodoId,
        adultos: k + 1,
      })),
    );
    for (let desde = 0; desde < celdas.length; desde += 500) {
      const cargados = valor(
        await g0.tarifas.cargarValores(g0.mundo.ctx(), {
          tarifaId: e.tarifa.id,
          versionEsperada: version,
          valores: celdas.slice(desde, desde + 500),
        }),
      );
      version = cargados.tarifa.version;
    }
    e = { ...e, tarifa: { ...e.tarifa, version } };
  }, 300_000);
  afterAll(() => g0.cerrar());

  /** Todo lo que un «Vincular» escribe, en la empresa entera: si queda algo a medias, cambia. */
  const foto = async () =>
    (
      await g0.dueno.query(
        `select (select count(*) from tarifa) as tarifas,
                (select count(*) from tarifa where compartida_id is not null) as vinculadas,
                (select count(*) from tarifa_compartida) as grupos,
                (select count(*) from concepto_de_tarifa) as conceptos,
                (select count(*) from periodo_de_tarifa) as periodos,
                (select count(*) from valor_de_tarifa) as valores,
                (select count(*) from regla_de_tarifa) as reglas,
                (select count(*) from auditoria_empresa) as auditoria`,
      )
    ).rows[0] as Record<string, string>;

  const cortes = [
    ["un error de la base", "FALLAR_TRAS_UNA_TANDA", null],
    ["la cancelación de la consulta", "ESPERAR_TRAS_UNA_TANDA", "pg_cancel_backend"],
    ["la conexión caída", "ESPERAR_TRAS_UNA_TANDA", "pg_terminate_backend"],
  ] as const;

  it.each(cortes)("con %s no queda nada escrito", async (_causa, modo, cortar) => {
    const antes = await foto();
    const pedido = g0.pedidoDeVincular(e);
    if (cortar === null) {
      await g0.dueno.query("insert into prueba_freno values ($1, $2)", [e.destino, modo]);
      const r = await g0.tarifas.vincularTarifa(g0.mundo.ctx(), pedido);
      await g0.dueno.query("delete from prueba_freno where sucursal_id = $1", [e.destino]);
      expect(r.ok).toBe(false);
    } else {
      const g = await g0.frenado(
        e.destino,
        () => g0.tarifas.vincularTarifa(g0.mundo.ctx(), pedido),
        "ESPERAR_TRAS_UNA_TANDA",
      );
      try {
        await g0.dueno.query(`select ${cortar}($1)`, [g.proceso]);
        expect((await g.resultado).ok).toBe(false);
      } finally {
        await g.soltar();
      }
    }
    expect(await foto()).toEqual(antes);
  });

  it("después de los cortes, el mismo pedido entra entero una sola vez", async () => {
    const pedido = g0.pedidoDeVincular(e);
    expect(valor(await g0.tarifas.vincularTarifa(g0.mundo.ctx(), pedido)).yaExistia).toBe(false);
    expect(valor(await g0.tarifas.vincularTarifa(g0.mundo.ctx(), pedido)).yaExistia).toBe(true);
    expect(
      await g0.contar("select count(*) as n from valor_de_tarifa where tarifa_id = $1", [
        pedido.destinos[0]!.tarifaId,
      ]),
    ).toBe(PRECIOS);
  });
});
