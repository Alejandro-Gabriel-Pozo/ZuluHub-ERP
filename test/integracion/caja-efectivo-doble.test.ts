import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  armarCaja,
  crearEntornoDeCaja,
  crearMundoDeCaja,
  type MundoDeCaja,
} from "./caja-configuracion-apoyo";

/**
 * C4 (DEC-CAJ-123; dueño, 17/12/2026): un medio manual «OTRO» llamado «efectivo» NO se toca (el sistema crea el EFECTIVO real aparte y el manual se desactiva a mano); mientras los dos estén activos, la lista de medios
 * lo dice (`efectivoDoble`). Con una base real: el manual convive con el real sin chocar (índices distintos), el aviso aparece con los dos activos, se va solo al desactivar el manual, no depende de pedir los inactivos, no cruza empresas
 * y listar no escribe. NO corre sin Postgres 18.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(base === null)("caja: aviso de efectivo doble", () => {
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

  const mundo = () => crearMundoDeCaja(entornoBase, dueno);
  const medio = async (m: MundoDeCaja, tipo: string, nombre: string | null): Promise<string> => {
    const r = await caja.casos.crearMedioDePago(m.ctx(), { tipo, nombre });
    if (!r.ok) throw new Error(`no se pudo crear ${tipo}: ${JSON.stringify(r.error)}`);
    return r.valor.medioDePagoId;
  };
  const aviso = async (m: MundoDeCaja, incluirInactivos = false): Promise<boolean> => {
    const r = await caja.consultas.listarMediosDePago(m.ctx(), { incluirInactivos });
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor.efectivoDoble !== null;
  };
  const nombres = async (m: MundoDeCaja) => {
    const r = await caja.consultas.listarMediosDePago(m.ctx(), {});
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor.efectivoDoble;
  };

  it("el manual «Efectivo» convive con el real; el aviso aparece y se va solo al desactivar el manual", async () => {
    const m = await mundo();
    await medio(m, "EFECTIVO", null);
    expect(await aviso(m)).toBe(false);
    const manual = await medio(m, "OTRO", "Efectivo");
    expect(await aviso(m)).toBe(true);
    expect(await nombres(m)).toEqual({ real: null, manual: "Efectivo" });
    expect(await aviso(m, true)).toBe(true);
    const r = await caja.casos.desactivarMedioDePago(m.ctx(), { medioDePagoId: manual });
    expect(r.ok).toBe(true);
    expect(await aviso(m)).toBe(false);
    // Con los inactivos a la vista, el manual desactivado tampoco cuenta: el aviso mira solo lo activo.
    expect(await aviso(m, true)).toBe(false);
  });

  it("el sistema no toca el manual: sigue siendo OTRO, con su nombre y activo", async () => {
    const m = await mundo();
    const manual = await medio(m, "OTRO", "Efectivo");
    await medio(m, "EFECTIVO", null);
    const { rows } = await dueno.query<{ tipo: string; nombre: string; activo: boolean }>(
      "select tipo, nombre, activo from medio_de_pago where id = $1",
      [manual],
    );
    expect(rows).toEqual([{ tipo: "OTRO", nombre: "Efectivo", activo: true }]);
  });

  it("un OTRO con otro nombre no avisa", async () => {
    const m = await mundo();
    await medio(m, "EFECTIVO", null);
    await medio(m, "OTRO", "Cheque");
    expect(await aviso(m)).toBe(false);
  });

  it("AISLAMIENTO: el manual de una empresa no avisa en otra", async () => {
    const a = await mundo();
    const b = await mundo();
    await medio(a, "EFECTIVO", null);
    await medio(a, "OTRO", "Efectivo");
    await medio(b, "EFECTIVO", null);
    expect(await aviso(a)).toBe(true);
    expect(await aviso(b)).toBe(false);
  });

  it("listar no escribe nada (ni medios ni auditoría)", async () => {
    const m = await mundo();
    await medio(m, "EFECTIVO", null);
    await medio(m, "OTRO", "Efectivo");
    const contar = async () =>
      JSON.stringify(
        (
          await dueno.query(
            "select (select count(*) from medio_de_pago where empresa_id = $1) as medios, (select count(*) from auditoria_empresa where empresa_id = $1) as auditorias",
            [m.empresa],
          )
        ).rows,
      );
    const antes = await contar();
    await aviso(m);
    await aviso(m, true);
    expect(await contar()).toBe(antes);
  });
});
