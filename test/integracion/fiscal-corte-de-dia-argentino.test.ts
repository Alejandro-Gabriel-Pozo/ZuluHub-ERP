import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearLecturasDeFacturasParaCargar } from "../../src/modulos/fiscal/superficie/consultas";
import { crearLecturaDeLetrasDelEmisor } from "../../src/modulos/fiscal/superficie/persistencia";
import type { FiscalDb } from "../../src/modulos/fiscal/persistencia/tablas";
import { empresaId } from "../../src/primitivas/identificadores/marca";
import { crearComprobante, crearEscenario, type Escenario } from "./facturacion-apoyo";

/**
 * El corte del día de las lecturas fiscales es el de Argentina (`ZONA_DE_ARGENTINA`), no el de UTC: las 23:30 de Argentina del 15 son las 02:30 UTC del 16 y siguen siendo del 15.
 * Con la base real, porque la cuenta la hace el SQL (`AT TIME ZONE` con la zona como parámetro). Previene: pedirle al emisor datos fiscales que ese día ya regían, o fechar una factura al día siguiente.
 */
const base = inject("baseDePruebas");
const A_LAS_23_30_DEL_15 = "2026-01-15T23:30:00-03:00";

describe.skipIf(base === null)("el corte del día en Argentina de las lecturas fiscales", () => {
  let dueno: pg.Client;
  let db: Kysely<FiscalDb>;
  let e: Escenario;

  beforeAll(async () => {
    if (base === null) return;
    dueno = new pg.Client({ connectionString: base.dueno });
    await dueno.connect();
    db = new Kysely<FiscalDb>({
      dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: base.dueno }) }),
    });
    e = await crearEscenario(dueno, { vigenteDesde: new Date(A_LAS_23_30_DEL_15) });
  });
  afterAll(async () => {
    await db.destroy();
    await dueno.end();
  });

  it("los datos fiscales confirmados a las 23:30 rigen ese día, y no el anterior", async () => {
    const lectura = crearLecturaDeLetrasDelEmisor(db);
    const letras = (fecha: string) =>
      lectura.letrasPermitidas(empresaId(e.empresa), e.emisor, fecha);
    expect(await letras("2026-01-15")).toEqual(["A", "B"]);
    expect(await letras("2026-01-14")).toBeNull();
  });

  it("una factura sin fecha de emisión, creada a las 23:30, es de ese día", async () => {
    const id = await crearComprobante(dueno, e);
    // La hora de creación la pone la base: para fijarla, el dueño de la base de prueba saltea los disparadores de inmutabilidad solo en esta escritura.
    await dueno.query("set session_replication_role = replica");
    await dueno.query("update comprobante set creado_en = $2 where id = $1", [
      id,
      A_LAS_23_30_DEL_15,
    ]);
    await dueno.query("set session_replication_role = origin");
    const factura = await crearLecturasDeFacturasParaCargar(db).deLaFactura(
      empresaId(e.empresa),
      id,
    );
    expect(factura?.fecha).toBe("2026-01-15");
  });
});
