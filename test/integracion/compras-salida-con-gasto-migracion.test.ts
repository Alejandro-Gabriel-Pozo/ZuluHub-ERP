import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { comoEmpresa, crearBaseAparte, cuitUnico } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { SesionDePrueba } from "./sesiones";
import { numeroUnico } from "./unicos";

/**
 * Migración 0135 (la marca «Esa salida ya tiene factura»), SQL directo con el rol de la aplicación sobre una base propia con todas las migraciones: una sola marca vigente por salida, nada se actualiza ni se borra,
 * la derivada (`salida_marcada`) no la escribe la aplicación por su cuenta, la salida y el gasto tienen que ser de la misma empresa, y la reversión frena si hay marcas. Los casos de uso se prueban en
 * `compras-salida-con-gasto.test.ts`. Previene: dos marcas vigentes de la misma salida (el gasto contado dos veces), una marca editada o borrada sin rastro, una derivada escrita por fuera del disparador y datos de una
 * empresa vistos desde otra.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const MARCA = "0135_salida_de_dinero_con_gasto.sql";
const REVERSION = "reversiones/0135_revertir_salida_de_dinero_con_gasto.sql";

describe.skipIf(base === null)(
  "migración 0135: la marca de una salida con su gasto (SQL directo)",
  () => {
    let c: MontajeDeCompras;
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    const armar = async () => {
      const e: EscenarioDeCompras = await c.escenario();
      const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
      valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
      const rubro = valorDe(
        await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Limpieza" }),
      ).rubro.id;
      const { cajaId, sesionId } = await c.cajaAbierta(e, "100000.00");
      const medioDePagoId = (
        await c.filas<{ id: string }>(
          "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
          [e.empresa],
        )
      )[0]?.id as string;
      const fecha = (
        await c.filas<{ f: string }>(
          "select fecha_negocio::text as f from sesion_caja where id = $1",
          [sesionId],
        )
      )[0]?.f as string;
      return { e, proveedor, rubro, cajaId, medioDePagoId, fecha, cuit: cuitUnico() };
    };
    type M = Awaited<ReturnType<typeof armar>>;

    const salida = async (m: M, resto: Record<string, unknown> = {}) => {
      const r = valorDe(
        await c.cajaCasos.registrarSalidaDeDinero(m.e.gerente, {
          claveDeIdempotencia: nuevoId(),
          cajaId: m.cajaId,
          medioDePagoId: m.medioDePagoId,
          cuentaDeCobroId: null,
          categoria: "GASTO_MENOR",
          importe: { moneda: "ARS", monto: "12100.00" },
          motivo: "Limpieza general",
          tercero: { nombre: "Pérez" },
          rubroId: m.rubro,
          ...resto,
        }),
      );
      return { id: r.movimientoDeDineroId, movimientoId: r.movimientoId };
    };
    const gasto = async (m: M): Promise<string> =>
      valorDe(
        await c.casos.registrarGasto(m.e.gerente, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          gasto: {
            tipo: "FACTURA_A",
            puntoDeVenta: 5,
            numero: numeroUnico(),
            fecha: m.fecha,
            vencimientoDePago: null,
            renglones: [{ rubroId: m.rubro, neto: "10000", alicuota: "21" }],
            percepciones: null,
            totalSegunFactura: "12100.00",
            cuitDelProveedor: m.cuit,
            imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
          },
        }),
      ).comprobanteId;

    /** Una sesión del rol de la aplicación en la empresa y la persona del gerente. Todo se deshace al cerrar. */
    const conApp = async <T>(m: M, trabajo: (s: SesionDePrueba) => Promise<T>): Promise<T> => {
      const s = await SesionDePrueba.abrir(
        c.propia.base,
        "pedernal_app",
        comoEmpresa(m.e.empresaId, m.e.personaDelGerente),
      );
      try {
        return await trabajo(s);
      } finally {
        await s.cerrar();
      }
    };

    const ALTA =
      "insert into salida_de_dinero_con_gasto (empresa_id, salida_id, comprobante_id, acto, anula_a, motivo, clave_idempotencia, huella, registrado_por) values ($1, $2, $3, $4, $5, 'Ya llegó la factura', $6, $7, $8) returning id";
    const HUELLA = "a".repeat(64);
    const alta = (
      m: M,
      s: SesionDePrueba,
      datos: { salida: string; gasto: string; acto?: string; anulaA?: string | null },
    ) => {
      return s
        .intentar(ALTA, [
          m.e.empresa,
          datos.salida,
          datos.gasto,
          datos.acto ?? "MARCA",
          datos.anulaA ?? null,
          nuevoId(),
          HUELLA,
          m.e.personaDelGerente,
        ])
        .then((r) => ({ ...r, id: (r.ok ? r.rows[0]?.["id"] : undefined) as string }));
    };
    const derivada = async (s: SesionDePrueba, salidaId: string) => {
      const r = await s.intentar(
        "select marca_id, vigente from salida_marcada where salida_id = $1",
        [salidaId],
      );
      if (!r.ok) throw new Error(r.mensaje);
      return r.rows as { marca_id: string; vigente: boolean }[];
    };

    it("una marca deja la derivada vigente; una segunda marca vigente de la misma salida (otro gasto, otra clave) es una violación de la clave primaria de la derivada", async () => {
      const m = await armar();
      const s1 = await salida(m);
      const g1 = await gasto(m);
      const g2 = await gasto(m);
      await conApp(m, async (s) => {
        const primera = await alta(m, s, { salida: s1.id, gasto: g1 });
        expect(primera, JSON.stringify(primera)).toMatchObject({ ok: true });
        expect(await derivada(s, s1.id)).toEqual([{ marca_id: primera.id, vigente: true }]);
        const segunda = await alta(m, s, { salida: s1.id, gasto: g2 });
        expect(segunda).toMatchObject({
          ok: false,
          codigo: "23505",
          restriccion: "salida_marcada_pkey",
        });
      });
    });

    it("la anulación es el espejo de la marca (misma salida y mismo gasto), baja `vigente`, se repite una sola vez y deja volver a marcar la salida sin borrar nada", async () => {
      const m = await armar();
      const s1 = await salida(m);
      const g1 = await gasto(m);
      const g2 = await gasto(m);
      await conApp(m, async (s) => {
        const marca = await alta(m, s, { salida: s1.id, gasto: g1 });
        const anulacion = await alta(m, s, {
          salida: s1.id,
          gasto: g1,
          acto: "ANULACION",
          anulaA: marca.id,
        });
        expect(anulacion.ok).toBe(true);
        expect(await derivada(s, s1.id)).toEqual([{ marca_id: marca.id, vigente: false }]);
        const otra = await alta(m, s, {
          salida: s1.id,
          gasto: g1,
          acto: "ANULACION",
          anulaA: marca.id,
        });
        expect(otra).toMatchObject({
          ok: false,
          codigo: "23505",
          restriccion: "salida_de_dinero_con_gasto_anula_a_uk",
        });
        const nueva = await alta(m, s, { salida: s1.id, gasto: g2 });
        expect(nueva.ok).toBe(true);
        expect(await derivada(s, s1.id)).toEqual([{ marca_id: nueva.id, vigente: true }]);
        const filas = await s.intentar(
          "select count(*)::int as n from salida_de_dinero_con_gasto where salida_id = $1",
          [s1.id],
        );
        expect(filas.ok && filas.rows[0]).toEqual({ n: 3 });
      });
    });

    it("la anulación de otra salida, de otro gasto o de algo que no es una marca se rechaza; las formas imposibles de acto y anula_a también", async () => {
      const m = await armar();
      const s1 = await salida(m);
      const s2 = await salida(m);
      const g1 = await gasto(m);
      const g2 = await gasto(m);
      await conApp(m, async (s) => {
        const marca = await alta(m, s, { salida: s1.id, gasto: g1 });
        const deOtraSalida = await alta(m, s, {
          salida: s2.id,
          gasto: g1,
          acto: "ANULACION",
          anulaA: marca.id,
        });
        expect(deOtraSalida).toMatchObject({
          ok: false,
          restriccion: "salida_de_dinero_con_gasto_anulacion_invalida",
        });
        const deOtroGasto = await alta(m, s, {
          salida: s1.id,
          gasto: g2,
          acto: "ANULACION",
          anulaA: marca.id,
        });
        expect(deOtroGasto).toMatchObject({
          ok: false,
          restriccion: "salida_de_dinero_con_gasto_anulacion_invalida",
        });
        const anulacion = await alta(m, s, {
          salida: s1.id,
          gasto: g1,
          acto: "ANULACION",
          anulaA: marca.id,
        });
        expect(anulacion.ok).toBe(true);
        const deUnaAnulacion = await alta(m, s, {
          salida: s1.id,
          gasto: g1,
          acto: "ANULACION",
          anulaA: anulacion.id,
        });
        expect(deUnaAnulacion).toMatchObject({
          ok: false,
          restriccion: "salida_de_dinero_con_gasto_anulacion_invalida",
        });
        expect(
          await alta(m, s, { salida: s2.id, gasto: g1, acto: "MARCA", anulaA: marca.id }),
        ).toMatchObject({
          ok: false,
          restriccion: "salida_de_dinero_con_gasto_forma_ck",
        });
        expect(
          await alta(m, s, { salida: s2.id, gasto: g1, acto: "ANULACION", anulaA: null }),
        ).toMatchObject({
          ok: false,
          restriccion: "salida_de_dinero_con_gasto_forma_ck",
        });
        expect(await alta(m, s, { salida: s2.id, gasto: g1, acto: "OTRO" })).toMatchObject({
          ok: false,
          restriccion: "salida_de_dinero_con_gasto_acto_ck",
        });
      });
    });

    it("la salida tiene que ser una salida con rubro y no anulada; el gasto, un gasto no anulado", async () => {
      const m = await armar();
      const g = await gasto(m);
      const sinRubro = await salida(m, { categoria: "RETIRO_DEL_DUENO", rubroId: undefined });
      const anulada = await salida(m);
      valorDe(
        await c.cajaCasos.anularMovimientoDeCaja(m.e.gerente, {
          claveDeIdempotencia: nuevoId(),
          movimientoId: anulada.movimientoId,
          motivo: "Se cargó mal",
        }),
      );
      const anulado = await gasto(m);
      valorDe(
        await c.casos.anularGasto(m.e.gerente, {
          comprobanteId: anulado,
          motivo: "Cargado por error",
        }),
      );
      const buena = await salida(m);
      await conApp(m, async (s) => {
        expect(await alta(m, s, { salida: sinRubro.id, gasto: g })).toMatchObject({
          ok: false,
          restriccion: "salida_de_dinero_con_gasto_salida_invalida",
        });
        expect(await alta(m, s, { salida: anulada.id, gasto: g })).toMatchObject({
          ok: false,
          restriccion: "salida_de_dinero_con_gasto_salida_anulada",
        });
        expect(await alta(m, s, { salida: buena.id, gasto: anulado })).toMatchObject({
          ok: false,
          restriccion: "salida_de_dinero_con_gasto_gasto_anulado",
        });
        expect((await alta(m, s, { salida: buena.id, gasto: g })).ok).toBe(true);
      });
    });

    it("la marca no se actualiza ni se borra (ni por la aplicación ni con una sentencia suelta); se rechaza también vaciar la tabla", async () => {
      const m = await armar();
      const s1 = await salida(m);
      const g1 = await gasto(m);
      await conApp(m, async (s) => {
        const marca = await alta(m, s, { salida: s1.id, gasto: g1 });
        expect(marca.ok).toBe(true);
        expect(
          (
            await s.intentar(
              "update salida_de_dinero_con_gasto set motivo = 'Otro' where id = $1",
              [marca.id],
            )
          ).ok,
        ).toBe(false);
        expect(
          (await s.intentar("delete from salida_de_dinero_con_gasto where id = $1", [marca.id])).ok,
        ).toBe(false);
        expect((await s.intentar("truncate salida_de_dinero_con_gasto")).ok).toBe(false);
      });
      // Tampoco con el rol dueño (el disparador de solo inserción vale para todos).
      const marca = (
        await c.filas<{ id: string }>(
          "select id from salida_de_dinero_con_gasto where empresa_id = $1",
          [m.e.empresa],
        )
      )[0]?.id;
      expect(marca).toBeUndefined();
    });

    it("la derivada no la escribe la aplicación por su cuenta: ni alta, ni cambio, ni borrado, ni vaciado", async () => {
      const m = await armar();
      const s1 = await salida(m);
      const g1 = await gasto(m);
      const s2 = await salida(m);
      await conApp(m, async (s) => {
        const marca = await alta(m, s, { salida: s1.id, gasto: g1 });
        expect(marca.ok).toBe(true);
        expect(
          (
            await s.intentar(
              "insert into salida_marcada (empresa_id, salida_id, marca_id, vigente) values ($1, $2, $3, true)",
              [m.e.empresa, s2.id, marca.id],
            )
          ).ok,
        ).toBe(false);
        expect(
          (
            await s.intentar("update salida_marcada set vigente = false where salida_id = $1", [
              s1.id,
            ])
          ).ok,
        ).toBe(false);
        expect(
          (await s.intentar("delete from salida_marcada where salida_id = $1", [s1.id])).ok,
        ).toBe(false);
        expect((await s.intentar("truncate salida_marcada")).ok).toBe(false);
        expect(await derivada(s, s1.id)).toEqual([{ marca_id: marca.id, vigente: true }]);
      });
    });

    it("aislamiento: la salida o el gasto de otra empresa no se pueden marcar; una empresa no ve las marcas ni la derivada de otra", async () => {
      const m = await armar();
      const otra = await armar();
      const s1 = await salida(m);
      const g1 = await gasto(m);
      const deOtra = await salida(otra);
      const gDeOtra = await gasto(otra);
      await conApp(m, async (s) => {
        expect(await alta(m, s, { salida: deOtra.id, gasto: g1 })).toMatchObject({
          ok: false,
          codigo: "23503",
        });
        expect(await alta(m, s, { salida: s1.id, gasto: gDeOtra })).toMatchObject({
          ok: false,
          codigo: "23503",
        });
        // Con la empresa de otra en el alta: lo rechaza la política (no es la empresa de la sesión).
        const ajena = await s.intentar(ALTA, [
          otra.e.empresa,
          deOtra.id,
          gDeOtra,
          "MARCA",
          null,
          nuevoId(),
          HUELLA,
          m.e.personaDelGerente,
        ]);
        expect(ajena.ok).toBe(false);
      });
      await conApp(otra, async (s) => {
        expect((await alta(otra, s, { salida: deOtra.id, gasto: gDeOtra })).ok).toBe(true);
      });
      await conApp(m, async (s) => {
        expect((await alta(m, s, { salida: s1.id, gasto: g1 })).ok).toBe(true);
        const vistas = await s.intentar("select empresa_id from salida_de_dinero_con_gasto");
        expect(vistas.ok && [...new Set(vistas.rows.map((f) => f["empresa_id"]))]).toEqual([
          m.e.empresa,
        ]);
      });
    });

    it("quien marca es quien está en la sesión: no se puede registrar la marca a nombre de otra persona", async () => {
      const m = await armar();
      const s1 = await salida(m);
      const g1 = await gasto(m);
      await conApp(m, async (s) => {
        const r = await s.intentar(ALTA, [
          m.e.empresa,
          s1.id,
          g1,
          "MARCA",
          null,
          nuevoId(),
          HUELLA,
          m.e.personaDelOperador,
        ]);
        expect(r.ok).toBe(false);
      });
    });

    it("la reversión frena (55000) si hay marcas y no deja nada a medias; sin marcas se puede repetir y la migración se vuelve a aplicar", async () => {
      const m = await armar();
      const s1 = await salida(m);
      const g1 = await gasto(m);
      const marca = valorDe(
        await c.casos.marcarSalidaConGasto(m.e.gerente, {
          clave: nuevoId(),
          salidaId: s1.id,
          comprobanteId: g1,
          motivo: "Ya llegó la factura",
        }),
      );
      expect(marca.yaExistia).toBe(false);
      const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
      const cliente = new pg.Client({ connectionString: c.propia.base.dueno });
      await cliente.connect();
      try {
        await cliente.query("begin");
        await expect(cliente.query(reversion)).rejects.toMatchObject({ code: "55000" });
        await cliente.query("rollback");
        const quedan = await cliente.query(
          "select to_regclass('public.salida_marcada') is not null as derivada, to_regclass('public.salida_de_dinero_con_gasto') is not null as marcas",
        );
        expect(quedan.rows[0]).toEqual({ derivada: true, marcas: true });
      } finally {
        await cliente.end();
      }

      // En una base sin marcas: se revierte, se repite sin cambios y se vuelve a aplicar.
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const limpio = new pg.Client({ connectionString: aparte.base.dueno });
      await limpio.connect();
      try {
        const estado = async () =>
          (
            await limpio.query<{ n: number; m: number }>(
              "select (to_regclass('public.salida_marcada') is not null)::int as n, (select count(*)::int from migracion where nombre = $1) as m",
              [MARCA],
            )
          ).rows[0];
        expect(await estado()).toEqual({ n: 1, m: 1 });
        await limpio.query(reversion);
        expect(await estado()).toEqual({ n: 0, m: 0 });
        await limpio.query(reversion);
        expect(await estado()).toEqual({ n: 0, m: 0 });
      } finally {
        await limpio.end();
      }
      try {
        await aplicarMigraciones(aparte.base.dueno, CARPETA_DE_MIGRACIONES, {
          permitirRetrasadas: true,
          sincronizarPlantillas: true,
        });
        const vuelta = new pg.Client({ connectionString: aparte.base.dueno });
        await vuelta.connect();
        try {
          const r = await vuelta.query(
            "select to_regclass('public.salida_marcada') is not null as ok, (select count(*)::int from migracion where nombre = $1) as m",
            [MARCA],
          );
          expect(r.rows[0]).toEqual({ ok: true, m: 1 });
        } finally {
          await vuelta.end();
        }
      } finally {
        await aparte.destruir();
      }
    });
  },
);
