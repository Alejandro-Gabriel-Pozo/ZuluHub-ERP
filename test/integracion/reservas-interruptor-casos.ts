import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { CLAVES_DE_INTERRUPTOR } from "../../src/capacidades/planes/interruptores-del-negocio";
import { crearConsultasDeEmpresas } from "../../src/modulos/empresas/publico";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { crearBaseAparte } from "./entorno";
import { configuracionDePrueba } from "./interruptor-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { montarVentas, valorDe, type EscenarioDeVentas, type MundoDeVentas } from "./ventas-apoyo";

/**
 * El interruptor del negocio (0322; DEC-RES-137) con una base real y los roles reales: el plan es el tope y sin fila está apagado.
 * Previene: que el gerente se saltee lo comercial, dos filas por dos cambios a la vez, que una empresa toque la de otra y que se escriba cualquier otra clave.
 */

/** Se registran desde `reservas-cuenta.test.ts`. */
export function casosDelInterruptor(): void {
  const base = inject("baseDePruebas");

  describe.skipIf(base === null)("el interruptor del cobro de señas", () => {
    let m: MundoDeVentas;
    let e: EscenarioDeVentas;
    let otra: EscenarioDeVentas;
    let sinPlan: EscenarioDeVentas;
    let config: ReturnType<typeof configuracionDePrueba>;

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, { conexiones: 12, cuentaCorriente: true, habitaciones: true });
      e = await m.escenario();
      otra = await m.escenario();
      sinPlan = await m.escenario();
      for (const x of [e, otra]) {
        await m.dueno.query(
          `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
           select tenant_id, id, 'cobro_de_senas', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
          [x.empresa, "2020-01-01T00:00:00Z"],
        );
      }
      config = configuracionDePrueba(m);
    });
    afterAll(async () => {
      if (base === null) return;
      await m.cerrar();
    });

    const filas = (empresa: string) =>
      m.contar("select count(*) as n from interruptor_de_empresa where empresa_id = $1", [empresa]);
    const cambiar = (contexto: ContextoOperativo, encendido: boolean, numeroVisto: number) =>
      config.cambiarInterruptor(contexto, { clave: "cobro_de_senas", encendido, numeroVisto });
    const fallo = async (r: ReturnType<typeof cambiar>) => {
      const s = await r;
      return s.ok ? "ok" : s.error;
    };
    const como = async (contexto: ContextoOperativo, consulta: ReturnType<typeof sql>) => {
      try {
        const r = await m.entorno.ejecutar({ contexto }, async (tx) => {
          await consulta.execute(tx.db);
          return { ok: true as const, valor: null };
        });
        return r.ok ? "entro" : "rechazado";
      } catch {
        return "rechazado";
      }
    };

    /** Solo la tarjeta del cobro de señas: la pantalla junta también las de otros módulos (el arqueo ciego de la caja, DEC-CAJ-187). */
    const comoEsta = async (contexto: ContextoOperativo) =>
      valorDe(await config.interruptoresDeLaEmpresa(contexto)).filter(
        (i) => i.clave === "cobro_de_senas",
      );

    it("sin fila vale el defecto (encendido), y con un plan que no la incluye no se puede encender", async () => {
      expect(await comoEsta(e.gerente)).toEqual([
        { clave: "cobro_de_senas", incluida: true, encendida: true, numero: 0 },
      ]);
      expect(valorDe(await cambiar(sinPlan.gerente, false, 0))).toEqual({
        numero: 1,
        yaEstaba: false,
      });
      expect(await fallo(cambiar(sinPlan.gerente, true, 1))).toMatchObject({
        codigo: "FUNCION_NO_INCLUIDA",
        perilla: "cobro_de_senas",
      });
      expect(await filas(sinPlan.empresa)).toBe(1);
    });

    it("repetir lo que ya está no escribe, y dos cambios a la vez dejan una sola fila", async () => {
      expect(valorDe(await cambiar(e.gerente, true, 0))).toEqual({ numero: 0, yaEstaba: true });
      expect(await filas(e.empresa)).toBe(0);
      const dos = await Promise.all([cambiar(e.gerente, false, 0), cambiar(e.gerente, false, 0)]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(await filas(e.empresa)).toBe(1);
      const encender = await Promise.all([
        cambiar(e.gerente, true, 1),
        cambiar(e.gerente, true, 1),
      ]);
      expect(encender.map((r) => r.ok)).toEqual([true, true]);
      expect(await filas(e.empresa)).toBe(2);
      expect(await fallo(cambiar(e.gerente, false, 1))).toBe("VERSION_DESACTUALIZADA");
      expect(await filas(e.empresa)).toBe(2);
      expect(
        await m.contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion in ('FUNCION_ENCENDIDA', 'FUNCION_APAGADA')",
          [e.empresa],
        ),
      ).toBe(2);
    });

    it("solo quien tiene el permiso la cambia, y quien no, no la ve para configurar", async () => {
      const recepcion = await personaConRolPropio(m.dueno, {
        empresa: e.empresa,
        sucursal: e.sucursal,
        acciones: ["reservas.registrar_cobro"],
        ahora: e.gerente.ahora,
      });
      expect(await fallo(cambiar(recepcion, false, 2))).toBe("SIN_PERMISO");
      expect(await fallo(cambiar(e.administrador, false, 2))).toBe("SIN_PERMISO");
      expect(await comoEsta(recepcion)).toEqual([]);
      expect(await filas(e.empresa)).toBe(2);
    });

    it("la base solo deja agregar la de la empresa propia y de la lista, firmada, sin editar ni borrar", async () => {
      expect(CLAVES_DE_INTERRUPTOR).toEqual([
        "cobro_de_senas",
        "facturar_antes_de_cobrar",
        "conteo_ciego",
        "limpieza_de_habitaciones",
      ]);
      valorDe(await cambiar(otra.gerente, false, 0));
      const alta = (empresa: string, clave: string, persona: string, numero = 1) =>
        sql`insert into interruptor_de_empresa (id, empresa_id, clave, numero, encendido, cambiado_por)
            values (${randomUUID()}, ${empresa}, ${clave}, ${numero}, true, ${persona})`;
      const g = e.gerente.personaId as string;
      for (const intento of [
        alta(otra.empresa, "cobro_de_senas", g, 2),
        alta(e.empresa, "clave_que_no_esta_en_la_lista", g),
        alta(e.empresa, "cobro_de_senas", e.administrador.personaId as string, 3),
        alta(e.empresa, "cobro_de_senas", g, 9),
        sql`update interruptor_de_empresa set encendido = true where empresa_id = ${e.empresa}`,
        sql`delete from interruptor_de_empresa where empresa_id = ${e.empresa}`,
        sql`truncate interruptor_de_empresa`,
      ]) {
        expect(await como(e.gerente, intento)).toBe("rechazado");
      }
      expect(await filas(e.empresa)).toBe(2);
      expect(await filas(otra.empresa)).toBe(1);
      // Lo de una empresa no se lee ni rige en la otra.
      expect(await comoEsta(e.gerente)).toMatchObject([{ encendida: true, numero: 2 }]);
      expect(await comoEsta(otra.gerente)).toMatchObject([{ encendida: false, numero: 1 }]);
    });

    it("la oferta de «Registrar cobro» sale del plan, también con las señas apagadas", async () => {
      const consultas = crearConsultasDeEmpresas({ transacciones: m.entorno, reglas: m.reglas });
      const permisos = valorDe(await consultas.permisosDelActor(otra.gerente));
      expect(permisos.funcionesEncendidas).toContain("cobro_de_senas");
    });

    const leerMigracion = (nombre: string) =>
      readFile(new URL(`../../migraciones/${nombre}`, import.meta.url), "utf8");
    const REVERSION = "reversiones/0322_revertir_interruptor_de_empresa.sql";

    it("0322 no se revierte con cambios hechos y sin ellos revierte, se puede repetir y vuelve a aplicar", async () => {
      const reversion = await leerMigracion(REVERSION);
      await expect(m.dueno.query(reversion)).rejects.toThrow(/sin decisión del dueño/);
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const hay = async () =>
          (
            await c.query<{ tabla: string | null; renglones: string }>(
              `select to_regclass('interruptor_de_empresa') as tabla,
                      (select count(*) from migracion where nombre = '0322_interruptor_de_empresa.sql') as renglones`,
            )
          ).rows[0];
        await c.query(reversion);
        await c.query(reversion);
        expect(await hay()).toEqual({ tabla: null, renglones: "0" });
        await c.query(await leerMigracion("0322_interruptor_de_empresa.sql"));
        expect((await hay())?.tabla).not.toBeNull();
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("0362 suma dos claves a la lista; con cambios en ellas no se revierte y sin ellos vuelve a la lista de 0322", async () => {
      const NOMBRE = "0362_claves_de_interruptor_de_caja_y_facturacion.sql";
      const reversion = await leerMigracion(
        "reversiones/0362_revertir_claves_de_interruptor_de_caja_y_facturacion.sql",
      );
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const lista = async () =>
          (
            await c.query<{ alta: string; renglones: string }>(
              `select pg_get_expr(polwithcheck, polrelid) as alta,
                      (select count(*) from migracion where nombre = $1) as renglones
                 from pg_policy where polname = 'interruptor_de_empresa_app_alta'`,
              [NOMBRE],
            )
          ).rows[0];
        for (const clave of ["cobro_de_senas", "conteo_ciego", "facturar_antes_de_cobrar"])
          expect((await lista())?.alta).toContain(clave);
        await c.query(reversion);
        await c.query(reversion);
        expect((await lista())?.renglones).toBe("0");
        expect((await lista())?.alta).toContain("cobro_de_senas");
        expect((await lista())?.alta).not.toMatch(/conteo_ciego|facturar_antes_de_cobrar/);
        await c.query(await leerMigracion(NOMBRE));
        expect((await lista())?.alta).toContain("conteo_ciego");
        // Con un cambio de una clave nueva, la reversión frena y la lista queda como estaba.
        await c.query("set session_replication_role = replica");
        await c.query(
          `insert into interruptor_de_empresa (empresa_id, clave, numero, encendido, cambiado_por)
           values (uuidv7(), 'conteo_ciego', 1, true, uuidv7())`,
        );
        await expect(c.query(reversion)).rejects.toThrow(/sin decisión del dueño/);
        expect((await lista())?.alta).toContain("conteo_ciego");
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });

    it("un cambio que se está guardando mientras corre la reversión queda, y la reversión frena", async () => {
      const nuevo = await montarVentas(base as NonNullable<typeof base>, {
        conexiones: 4,
        habitaciones: true,
      });
      const url = new URL((base as NonNullable<typeof base>).dueno);
      url.pathname = `/${(await nuevo.dueno.query<{ d: string }>("select current_database() as d")).rows[0]?.d}`;
      const traba = new pg.Client({ connectionString: url.toString() });
      await traba.connect();
      // La reversión va por su propia conexión: `nuevo.dueno` queda libre para mirar quién espera.
      const deshace = new pg.Client({ connectionString: url.toString() });
      await deshace.connect();
      try {
        const x = await nuevo.escenario();
        await nuevo.dueno.query(
          `insert into ajuste_de_perilla (tenant_id, empresa_id, perilla, numero, valor, vigente_desde, motivo, asignado_por, creado_en)
           select tenant_id, id, 'cobro_de_senas', 1, '1', $2, 'prueba', 'prueba', $2 from empresa where id = $1`,
          [x.empresa, "2020-01-01T00:00:00Z"],
        );
        const esperando = async (cuantos: number) => {
          await expect
            .poll(async () =>
              nuevo.contar(
                "select count(*) as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
                [],
              ),
            )
            .toBe(cuantos);
        };
        // La constancia en la auditoría va después del alta: trabándola, el cambio queda escrito y sin confirmar.
        await traba.query("begin");
        await traba.query("lock table auditoria_empresa in access exclusive mode");
        const guardado = configuracionDePrueba(nuevo).cambiarInterruptor(x.gerente, {
          clave: "cobro_de_senas",
          encendido: false,
          numeroVisto: 0,
        });
        await esperando(1);
        const revertida = deshace.query(await leerMigracion(REVERSION)).then(
          () => "revirtió",
          (error: Error) => error.message,
        );
        await esperando(2);
        await traba.query("commit");
        expect(valorDe(await guardado)).toEqual({ numero: 1, yaEstaba: false });
        expect(await revertida).toMatch(/sin decisión del dueño/);
        expect(await nuevo.contar("select count(*) as n from interruptor_de_empresa", [])).toBe(1);
      } finally {
        await traba.end();
        await deshace.end();
        await nuevo.cerrar();
      }
    });
  });
}
