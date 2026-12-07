import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import { cobrarComoVentas, crearMundoDeCobro, entradaDeCobro, importe } from "./caja-cobrar-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";

/**
 * La lista de cobros y salidas con tarjeta o transferencia SIN cuenta de cobro (decisión del dueño del 05/12/2026: la cuenta pasa a ser obligatoria con tarjeta y transferencia solo en cargas nuevas; lo ya cargado se LISTA y no se toca
 * sin OK del dueño). Son dos consultas de SOLO LECTURA (un `select` cada una), por empresa y sucursal, que corre quien tiene acceso de lectura: acá se comprueba contra una base real que cuentan lo que dicen y que
 * no escriben (se corren dentro de `begin read only`: cualquier escritura falla). Previene: entregar una consulta que nunca se probó o que escribe.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

export const COBROS_CON_TARJETA_O_TRANSFERENCIA_SIN_CUENTA = `
select e.id as empresa_id, s.id as sucursal_id, s.nombre as sucursal, md.tipo as medio,
       count(*) as cobros,
       count(*) filter (where exists (select 1 from movimiento_caja a where a.empresa_id = m.empresa_id and a.anula_a = m.id)) as anulados,
       sum(m.importe)::text as importe_total,
       min(m.registrado_en) as primero,
       max(m.registrado_en) as ultimo
  from cobro co
  join movimiento_caja m on m.id = co.movimiento_id and m.empresa_id = co.empresa_id
  join medio_de_pago md on md.id = m.medio_de_pago_id and md.empresa_id = m.empresa_id
  join sesion_caja se on se.id = m.sesion_id and se.empresa_id = m.empresa_id
  join caja c on c.id = se.caja_id and c.empresa_id = se.empresa_id
  join sucursal s on s.id = c.sucursal_id and s.empresa_id = c.empresa_id
  join empresa e on e.id = co.empresa_id
 where md.tipo in ('TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA')
   and m.cuenta_de_cobro_id is null
 group by e.id, s.id, s.nombre, md.tipo
 order by e.id, s.nombre, md.tipo`;

export const SALIDAS_CON_TARJETA_O_TRANSFERENCIA_SIN_CUENTA = `
select e.id as empresa_id, s.id as sucursal_id, s.nombre as sucursal, md.tipo as medio,
       count(*) as salidas,
       sum(m.importe)::text as importe_total,
       min(m.registrado_en) as primero,
       max(m.registrado_en) as ultimo
  from movimiento_caja m
  join medio_de_pago md on md.id = m.medio_de_pago_id and md.empresa_id = m.empresa_id
  join sesion_caja se on se.id = m.sesion_id and se.empresa_id = m.empresa_id
  join caja c on c.id = se.caja_id and c.empresa_id = se.empresa_id
  join sucursal s on s.id = c.sucursal_id and s.empresa_id = c.empresa_id
  join empresa e on e.id = m.empresa_id
 where m.clase = 'EGRESO_MANUAL'
   and md.tipo in ('TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA')
   and m.cuenta_de_cobro_id is null
 group by e.id, s.id, s.nombre, md.tipo
 order by e.id, s.nombre, md.tipo`;

describe.skipIf(base === null)(
  "caja: la lista de tarjeta y transferencia sin cuenta de cobro",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
    let entorno: ReturnType<typeof crearEntornoDeCaja>;
    let dueno: pg.Client;
    let caja: ReturnType<typeof armarCaja>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entornoBase = crearEntornoDePrueba(propia.base, 4);
      entorno = crearEntornoDeCaja(propia.base, 8);
      caja = armarCaja(entorno);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
    });
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await entornoBase.cerrar();
      await propia.destruir();
    });

    /** Corre una consulta como lo hace quien solo lee: en una transacción de solo lectura. */
    const leer = async (consulta: string) => {
      await dueno.query("begin read only");
      try {
        return (await dueno.query<Record<string, string>>(consulta)).rows;
      } finally {
        await dueno.query("rollback");
      }
    };

    it("cuenta por empresa y sucursal lo cargado sin cuenta, deja afuera el efectivo y lo que tiene cuenta, y no escribe", async () => {
      const m = await crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE" });
      const otra = await crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE" });
      for (const mundo of [m, otra]) {
        const ctx = conAhora(mundo.ctx(), instanteLocal(1, "10:00"));
        const abierta = await caja.casos.abrirSesion(ctx, {
          claveDeIdempotencia: claveNueva(),
          sucursalId: mundo.sucursal,
          cajaId: mundo.cajaId,
          fondoInicial: pesos("1000.00"),
        });
        if (!abierta.ok) throw new Error(`abrir: ${JSON.stringify(abierta.error)}`);
      }
      const cobrar = async (
        mundo: typeof m,
        tipo: "EFECTIVO" | "TARJETA_DEBITO" | "TRANSFERENCIA",
        monto: string,
        cuenta: string | null,
        orden: number,
      ) => {
        const r = await cobrarComoVentas(
          entorno,
          conAhora(mundo.ctx(), instanteLocal(1, "10:05")),
          entradaDeCobro(mundo, {
            origenOrden: orden,
            medioDePagoId: mundo.medios[tipo],
            cuentaDeCobroId: cuenta,
            importe: importe(monto),
          }),
        );
        if (!r.ok) throw new Error(`cobrar: ${JSON.stringify(r.error)}`);
      };
      await cobrar(m, "EFECTIVO", "100.00", null, 1);
      await cobrar(m, "TARJETA_DEBITO", "200.00", null, 1);
      await cobrar(m, "TARJETA_DEBITO", "50.00", null, 2);
      await cobrar(m, "TARJETA_DEBITO", "300.00", m.cuentas.terminal, 3);
      await cobrar(m, "TRANSFERENCIA", "400.00", null, 4);
      await cobrar(otra, "TARJETA_DEBITO", "70.00", null, 1);

      const antes = JSON.stringify(
        (await dueno.query("select count(*) from movimiento_caja")).rows,
      );
      const filas = await leer(COBROS_CON_TARJETA_O_TRANSFERENCIA_SIN_CUENTA);
      const deEsta = filas.filter((f) => f["empresa_id"] === m.empresa);
      expect(
        deEsta.map((f) => [f["medio"], f["cobros"], f["anulados"], f["importe_total"]]),
      ).toEqual([
        ["TARJETA_DEBITO", "2", "0", "250.00"],
        ["TRANSFERENCIA", "1", "0", "400.00"],
      ]);
      // Cada empresa en lo suyo: la otra no se mezcla.
      expect(filas.filter((f) => f["empresa_id"] === otra.empresa).map((f) => f["cobros"])).toEqual(
        ["1"],
      );
      expect(JSON.stringify((await dueno.query("select count(*) from movimiento_caja")).rows)).toBe(
        antes,
      );
      expect(await leer(SALIDAS_CON_TARJETA_O_TRANSFERENCIA_SIN_CUENTA)).toEqual([]);
    });

    it("las dos consultas son un solo `select` y la transacción de solo lectura rechaza cualquier escritura", async () => {
      for (const consulta of [
        COBROS_CON_TARJETA_O_TRANSFERENCIA_SIN_CUENTA,
        SALIDAS_CON_TARJETA_O_TRANSFERENCIA_SIN_CUENTA,
      ]) {
        expect(consulta.trim().toLowerCase().startsWith("select")).toBe(true);
        expect(consulta).not.toMatch(
          /\b(insert|update|delete|truncate|drop|alter|create|grant)\b/i,
        );
        expect(consulta).not.toMatch(/\bwith\b/i);
        expect(consulta).not.toContain(";");
      }
      await dueno.query("begin read only");
      try {
        await expect(
          dueno.query("update empresa set id = id where false and id is null"),
        ).rejects.toThrow(/read-only/);
      } finally {
        await dueno.query("rollback");
      }
    });
  },
);
