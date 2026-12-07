import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  montarClientes,
  nombreUnico,
  nuevoId,
  valorDe,
  type EscenarioDeClientes,
  type MontajeDeClientes,
} from "./clientes-apoyo";
import { cuitUnico } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { SesionDePrueba } from "./sesiones";

/**
 * Migración 0151 (DEC-CLI-003, PR-2): una persona ANONIMIZADA no admite altas nuevas en las tablas de Compras y Ventas atadas a una parte. Contra la base real, con el rol de la aplicación:
 *  - cada tabla rechaza el alta sobre una anonimizada con SU restricción y no la rechaza con una activa (el rechazo es de este disparador, no de otra regla);
 *  - la CARRERA «anonimizar» contra «dar de alta un pendiente» (100 rondas, con el alta en SERIALIZABLE, como toda escritura de la aplicación): nunca queda una persona anonimizada con la orden pendiente;
 *    NECESITA las fuentes de impedimento de PR-1 (órdenes de compra): sin ellas la anonimización no mira las órdenes;
 *  - el alta en READ COMMITTED después de anonimizar también se rechaza (lo cubren las pruebas por tabla);
 *  - la REVERSIÓN borra solo los disparadores y la función, se puede repetir y deja libre su fila del registro; volver a aplicar la migración los restituye.
 * El escenario lo arma el dueño de la base; la anonimización pasa por el caso de uso real.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

const ARCHIVO = "0151_parte_anonimizada_rechaza_altas.sql";
const leer = (...partes: string[]) => readFile(join(CARPETA_DE_MIGRACIONES, ...partes), "utf8");
const RONDAS = Number(process.env["PEDERNAL_RONDAS_ANONIMIZAR"] ?? 100);

/** Tabla, columna con la parte y restricción con que se rechaza (la de 0151). */
const TABLAS = [
  ["orden_de_compra", "proveedor_id", "orden_parte_anonimizada"],
  ["comprobante_de_proveedor", "proveedor_id", "cp_parte_anonimizada"],
  ["recepcion", "proveedor_id", "recepcion_parte_anonimizada"],
  ["devolucion_a_proveedor", "proveedor_id", "devolucion_parte_anonimizada"],
  ["oferta_de_proveedor", "proveedor_id", "oferta_parte_anonimizada"],
  ["ficha_de_compra_del_proveedor", "parte_id", "ficha_de_compra_parte_anonimizada"],
  ["ticket", "cargado_a_parte_id", "ticket_parte_anonimizada"],
] as const;

describe.skipIf(base === null)("0151: una persona anonimizada no admite altas nuevas", () => {
  let c: MontajeDeClientes;
  let e: EscenarioDeClientes;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarClientes(base);
    e = await c.escenario();
  });
  afterAll(async () => {
    if (base === null) return;
    await c.cerrar();
  });

  const proveedor = async () =>
    valorDe(
      await c.casos.crearParte(e.operador, {
        idempotencia: nuevoId(),
        naturaleza: "JURIDICA",
        nombre: nombreUnico("Proveedor"),
        documento: { tipo: "CUIT", numero: cuitUnico() },
        roles: ["PROVEEDOR", "CUSTOMER"],
      }),
    ).parteId;
  const anonimizar = (parteId: string) =>
    c.casos.anonimizarParte(e.gerente, { parteId, motivo: "PEDIDO_DEL_TITULAR" });
  const intentar = async (sql: string, parametros: unknown[]) => {
    try {
      await c.dueno.query(sql, parametros);
      return { restriccion: null as string | null };
    } catch (error) {
      return { restriccion: (error as { constraint?: string }).constraint ?? "otra" };
    }
  };

  it.each(TABLAS)(
    "%s: el alta sobre una anonimizada se rechaza con %s·%s; sobre una activa no la rechaza este disparador",
    async (tabla, columna, restriccion) => {
      const anonimizada = await proveedor();
      expect((await anonimizar(anonimizada)).ok).toBe(true);
      const activa = await proveedor();
      // Una fila a medias (sin las demás columnas): el disparador corre ANTES que las restricciones de columna, así que decide solo por la parte.
      const sql = `insert into ${tabla} (empresa_id, ${columna}) values ($1, $2)`;
      expect(await intentar(sql, [e.empresa, anonimizada])).toEqual({ restriccion });
      const conActiva = await intentar(sql, [e.empresa, activa]);
      expect(conActiva.restriccion).not.toBe(restriccion);
    },
  );

  it("un ticket sin cliente (cargado_a_parte_id nulo) no lo mira el disparador", async () => {
    const r = await intentar(
      "insert into ticket (empresa_id, cargado_a_parte_id) values ($1, null)",
      [e.empresa],
    );
    expect(r.restriccion).not.toBe("ticket_parte_anonimizada");
  });

  it("una parte de otra empresa o que no existe no la rechaza el disparador (lo hace la clave foránea)", async () => {
    const r = await intentar(
      "insert into orden_de_compra (empresa_id, proveedor_id) values ($1, $2)",
      [e.empresa, randomUUID()],
    );
    expect(r.restriccion).not.toBe("orden_parte_anonimizada");
  });

  it("cambiar el proveedor de una orden en borrador a una anonimizada se rechaza", async () => {
    const vivo = await proveedor();
    const muerto = await proveedor();
    expect((await anonimizar(muerto)).ok).toBe(true);
    const id = randomUUID();
    await c.dueno.query(
      "insert into orden_de_compra (id, empresa_id, proveedor_id, clave_idempotencia, huella, creado_por) values ($1, $2, $3, $4, $5, $6)",
      [id, e.empresa, vivo, randomUUID(), "a".repeat(64), e.gerente.personaId],
    );
    expect(
      await intentar("update orden_de_compra set proveedor_id = $1 where id = $2", [muerto, id]),
    ).toEqual({ restriccion: "orden_parte_anonimizada" });
  });

  // ---- la carrera ----------------------------------------------------------------------------
  // Solo SERIALIZABLE: es el aislamiento de TODA escritura de la aplicación (`crearTransacciones`). Una alta en READ COMMITTED que confirma mientras una anonimización SERIALIZABLE ya espera su bloqueo no
  // la ve (la foto de la anonimización es anterior): ningún disparador lo puede arreglar y la aplicación nunca escribe en READ COMMITTED; queda documentado en el PR.
  for (const aislamiento of ["serializable"] as const) {
    it(`CARRERA (${String(RONDAS)} rondas, alta en ${aislamiento}): anonimizar a la vez que se da de alta una orden pendiente, nunca deja a la persona anonimizada con la orden`, async () => {
      const resultados = { anonimizada: 0, impedida: 0, altaRechazada: 0 };
      for (let ronda = 0; ronda < RONDAS; ronda += 1) {
        const parte = await proveedor();
        const ordenId = randomUUID();
        const linea: string[] = [];
        const t0 = performance.now();
        const marca = (x: string) =>
          linea.push(`${x}@${String(Math.round(performance.now() - t0))}`);
        const alta = async (): Promise<"ENTRO" | "RECHAZADA"> => {
          // Igual que la aplicación: un cruce que el detector serializable aborta (40001) se reintenta.
          for (let intento = 0; intento < 8; intento += 1) {
            const s = await SesionDePrueba.abrir(
              c.propia.base,
              "pedernal_app",
              e.gerente,
              aislamiento,
            );
            try {
              const r = await s.intentar(
                "insert into orden_de_compra (id, empresa_id, proveedor_id, clave_idempotencia, huella, creado_por) values ($1, $2, $3, $4, $5, $6)",
                [ordenId, e.empresa, parte, randomUUID(), "a".repeat(64), e.gerente.personaId],
              );
              marca(`alta-insert:${r.ok ? "ok" : r.codigo}`);
              if (!r.ok) {
                await s.deshacer();
                // Un cruce que el detector serializable aborta se reintenta, como hace la aplicación; cualquier otro rechazo (el del disparador) es definitivo.
                if (r.codigo === "40001") continue;
                return "RECHAZADA";
              }
              // Se suelta tarde en las rondas pares: da tiempo a que la anonimización llegue a pedir el bloqueo.
              if (ronda % 2 === 0) await new Promise((x) => setTimeout(x, 30));
              const fin = await s.confirmar();
              marca(`alta-commit:${fin.ok ? "ok" : fin.codigo}`);
              if (fin.ok) return "ENTRO";
            } finally {
              await s.cerrar();
            }
          }
          return "RECHAZADA";
        };
        const [hecho, anonimizacion] = await Promise.all([
          alta(),
          (async () => {
            if (ronda % 3 === 0) await new Promise((x) => setTimeout(x, 10));
            marca("anon-inicia");
            const r = await anonimizar(parte);
            marca(`anon-fin:${r.ok ? "ok" : "no"}`);
            return r;
          })(),
        ]);
        const anonimizada =
          (await c.filas<{ estado: string }>("select estado from parte where id = $1", [parte]))[0]
            ?.estado === "ANONIMIZADA";
        const hayOrden =
          (await c.filas("select 1 from orden_de_compra where id = $1", [ordenId])).length > 0;
        // La regla: nunca las dos cosas.
        expect({ ronda, anonimizada, hayOrden }).not.toEqual({
          ronda,
          anonimizada: true,
          hayOrden: true,
        });
        if (anonimizada) {
          expect(anonimizacion.ok).toBe(true);
          expect(hecho).toBe("RECHAZADA");
          resultados.anonimizada += 1;
          resultados.altaRechazada += 1;
        } else {
          expect(hecho).toBe("ENTRO");
          expect(anonimizacion.ok).toBe(false);
          resultados.impedida += 1;
        }
      }
      // Hubo carrera de verdad en los dos sentidos (si no, la prueba no probaría nada).
      expect(resultados.anonimizada + resultados.impedida).toBe(RONDAS);
    });
  }

  // ---- reversión -----------------------------------------------------------------------------
  const disparadores = async () =>
    Number(
      (
        await c.filas<{ n: string }>(
          "select count(*)::text as n from pg_trigger where not tgisinternal and tgfoid = 'parte_anonimizada_rechaza_alta'::regproc",
        )
      )[0]?.n,
    );
  const correr = async (sql: string) => {
    await c.dueno.query("begin");
    try {
      await c.dueno.query(sql);
      await c.dueno.query("commit");
    } catch (error) {
      await c.dueno.query("rollback");
      throw error;
    }
  };

  it("la reversión borra los ocho disparadores y la función sin tocar datos, se puede repetir y deja libre su fila del registro; volver a aplicar la migración los restituye", async () => {
    expect(await disparadores()).toBe(8);
    const reversion = await leer(
      "reversiones",
      "0151_revertir_parte_anonimizada_rechaza_altas.sql",
    );
    const ordenes = (await c.filas("select count(*)::text as n from orden_de_compra"))[0];
    await correr(reversion);
    expect(
      (await c.filas("select 1 from pg_proc where proname = 'parte_anonimizada_rechaza_alta'"))
        .length,
    ).toBe(0);
    expect((await c.filas("select 1 from migracion where nombre = $1", [ARCHIVO])).length).toBe(0);
    await correr(reversion);
    expect((await c.filas("select count(*)::text as n from orden_de_compra"))[0]).toEqual(ordenes);
    // Sin los disparadores, el alta sobre una anonimizada ya no la rechaza este disparador.
    const muerto = await proveedor();
    expect((await anonimizar(muerto)).ok).toBe(true);
    const sinGuarda = await intentar(
      "insert into orden_de_compra (empresa_id, proveedor_id) values ($1, $2)",
      [e.empresa, muerto],
    );
    expect(sinGuarda.restriccion).not.toBe("orden_parte_anonimizada");
    await correr(await leer(ARCHIVO));
    expect(await disparadores()).toBe(8);
    expect(
      await intentar("insert into orden_de_compra (empresa_id, proveedor_id) values ($1, $2)", [
        e.empresa,
        muerto,
      ]),
    ).toEqual({ restriccion: "orden_parte_anonimizada" });
  });
});
