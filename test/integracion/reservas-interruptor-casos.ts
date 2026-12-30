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

    it("sin fila está apagado, y con un plan que no la incluye el gerente no la puede encender", async () => {
      expect(valorDe(await config.estaEncendida(e.gerente, "cobro_de_senas"))).toBe(false);
      expect(await fallo(cambiar(sinPlan.gerente, true, 0))).toMatchObject({
        codigo: "FUNCION_NO_INCLUIDA",
        perilla: "cobro_de_senas",
      });
      expect(await filas(sinPlan.empresa)).toBe(0);
      expect(valorDe(await config.interruptoresDeLaEmpresa(sinPlan.gerente))).toEqual([
        { clave: "cobro_de_senas", incluida: false, encendida: false, numero: 0 },
      ]);
    });

    it("repetir lo que ya está no escribe, y dos cambios a la vez dejan una sola fila", async () => {
      const dos = await Promise.all([cambiar(e.gerente, true, 0), cambiar(e.gerente, true, 0)]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(await filas(e.empresa)).toBe(1);
      expect(valorDe(await cambiar(e.gerente, true, 0))).toEqual({ numero: 1, yaEstaba: true });
      // Contrarios a la vez, mirando lo mismo: uno entra y el otro sabe que cambió.
      const apagar = await Promise.all([
        cambiar(e.gerente, false, 1),
        cambiar(e.gerente, false, 1),
      ]);
      expect(apagar.map((r) => r.ok)).toEqual([true, true]);
      expect(await filas(e.empresa)).toBe(2);
      expect(await fallo(cambiar(e.gerente, true, 1))).toBe("VERSION_DESACTUALIZADA");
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
      expect(await fallo(cambiar(recepcion, true, 2))).toBe("SIN_PERMISO");
      expect(await fallo(cambiar(e.administrador, true, 2))).toBe("SIN_PERMISO");
      expect(valorDe(await config.interruptoresDeLaEmpresa(recepcion))).toEqual([]);
      expect(await filas(e.empresa)).toBe(2);
    });

    it("la base solo deja agregar la de la empresa propia y de la lista, firmada, sin editar ni borrar", async () => {
      expect(CLAVES_DE_INTERRUPTOR).toEqual(["cobro_de_senas"]);
      valorDe(await cambiar(otra.gerente, true, 0));
      const alta = (empresa: string, clave: string, persona: string, numero = 1) =>
        sql`insert into interruptor_de_empresa (id, empresa_id, clave, numero, encendido, cambiado_por)
            values (${randomUUID()}, ${empresa}, ${clave}, ${numero}, true, ${persona})`;
      const g = e.gerente.personaId as string;
      for (const intento of [
        alta(otra.empresa, "cobro_de_senas", g, 2),
        alta(e.empresa, "facturar_antes_de_cobrar", g),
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
      // La otra empresa tampoco se lee.
      expect(valorDe(await config.estaEncendida(e.gerente, "cobro_de_senas"))).toBe(false);
    });

    it("la oferta de «Registrar cobro» sale del plan; el interruptor se pregunta aparte", async () => {
      const consultas = crearConsultasDeEmpresas({ transacciones: m.entorno, reglas: m.reglas });
      const permisos = valorDe(await consultas.permisosDelActor(e.gerente));
      expect(permisos.funcionesEncendidas).toContain("cobro_de_senas");
      expect(valorDe(await config.estaEncendida(otra.gerente, "cobro_de_senas"))).toBe(true);
    });

    it("0322 no se revierte con cambios hechos y sin ellos revierte y vuelve a aplicar", async () => {
      const leer = (nombre: string) =>
        readFile(new URL(`../../migraciones/${nombre}`, import.meta.url), "utf8");
      const reversion = await leer("reversiones/0322_revertir_interruptor_de_empresa.sql");
      await m.dueno.query("begin");
      await expect(m.dueno.query(reversion)).rejects.toThrow(/sin decisión del dueño/);
      await m.dueno.query("rollback");
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        await c.query(reversion);
        await c.query(await leer("0322_interruptor_de_empresa.sql"));
        const hay = await c.query<{ t: string | null }>(
          "select to_regclass('interruptor_de_empresa') as t",
        );
        expect(hay.rows[0]?.t).not.toBeNull();
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
}
