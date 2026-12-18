import { copyFile, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { instalarClaveDeContexto } from "../../src/adaptadores/postgres/contexto-firmado";
import { sembrarAdminsDePrueba } from "./admins-de-prueba";
import { armarCaja, crearEntornoDeCaja, crearMundoDeCaja } from "./caja-configuracion-apoyo";
import { crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";

/**
 * Un solo medio de pago por tipo (migración 0204, DEC-CAJ-125; dueño, 17/12/2026: «Sí, un solo medio por tipo con otro como texto libre nada más.»). Contra Postgres REAL:
 *  - el caso de uso: el segundo medio de un tipo único con otro nombre se rechaza sin escribir; el mismo pedido ya existía (sin duplicar ni auditar dos veces); uno desactivado cuenta y se
 *    reactiva con el caso de uso existente; «Otro» admite varios; dos altas a la vez del mismo tipo dejan uno solo (con el mismo nombre las dos van bien, con otro la perdedora ve el existente);
 *  - la base lo impone aunque se la salte (índice `medio_de_pago_tipo_unico_uk`, también contra los desactivados);
 *  - la migración sobre datos reales: con duplicados FALLA CERRADA (no cambia ninguna fila, no queda registrada ni deja el índice); sin ellos se aplica, y su reversión quita el índice y su registro.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const CARPETA = join(import.meta.dirname, "../../migraciones");
const NOMBRE = "0204_medio_de_pago_unico_por_tipo.sql";
const REVERSION = "reversiones/0204_revertir_medio_de_pago_unico_por_tipo.sql";
const RONDAS = 6;
const TIPOS_UNICOS = ["TARJETA_DEBITO", "TARJETA_CREDITO", "QR", "TRANSFERENCIA"] as const;

describe.skipIf(base === null)("un solo medio de pago por tipo: caso de uso y base", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 12);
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

  const casos = () => caja.casos;
  const mundo = () => crearMundoDeCaja(entornoBase, dueno, {});
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const medios = (empresa: string, tipo: string) =>
    contar("select count(*) as n from medio_de_pago where empresa_id = $1 and tipo = $2", [
      empresa,
      tipo,
    ]);
  const creados = (empresa: string) =>
    contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'MEDIO_DE_PAGO_CREADO'",
      [empresa],
    );

  it("cada tipo único admite un solo medio: otro nombre da TIPO_DE_MEDIO_YA_EXISTE y no escribe ni audita", async () => {
    const m = await mundo();
    for (const tipo of TIPOS_UNICOS) {
      const primero = await casos().crearMedioDePago(m.ctx(), {
        tipo,
        nombre: `Principal ${tipo}`,
      });
      expect(primero.ok, tipo).toBe(true);
      const auditoriasAntes = await creados(m.empresa);
      for (const nombre of [`Otro ${tipo}`, null]) {
        expect(
          await casos().crearMedioDePago(m.ctx(), { tipo, nombre }),
          `${tipo} ${nombre}`,
        ).toEqual({ ok: false, error: "TIPO_DE_MEDIO_YA_EXISTE" });
      }
      expect(await medios(m.empresa, tipo)).toBe(1);
      expect(await creados(m.empresa)).toBe(auditoriasAntes);
    }
  });

  it("IDEMPOTENCIA: repetir el mismo pedido (también con otras mayúsculas) devuelve el mismo medio con yaExistia y no escribe ni audita", async () => {
    const m = await mundo();
    const primero = await casos().crearMedioDePago(m.ctx(), {
      tipo: "TARJETA_CREDITO",
      nombre: "Visa",
    });
    expect(primero.ok && !primero.valor.yaExistia).toBe(true);
    const id = primero.ok ? primero.valor.medioDePagoId : "";
    for (const nombre of ["Visa", "VISA", " visa "]) {
      expect(await casos().crearMedioDePago(m.ctx(), { tipo: "TARJETA_CREDITO", nombre })).toEqual({
        ok: true,
        valor: { medioDePagoId: id, yaExistia: true },
      });
    }
    expect(await medios(m.empresa, "TARJETA_CREDITO")).toBe(1);
    expect(await creados(m.empresa)).toBe(1);
  });

  it("un medio desactivado también cuenta: crear otro del tipo se rechaza, el mismo pedido avisa que está inactivo y se lo reactiva con el caso de uso existente", async () => {
    const m = await mundo();
    const creado = await casos().crearMedioDePago(m.ctx(), { tipo: "QR", nombre: "Mercado Pago" });
    const medioDePagoId = creado.ok ? creado.valor.medioDePagoId : "";
    expect((await casos().desactivarMedioDePago(m.ctx(), { medioDePagoId })).ok).toBe(true);
    expect(await casos().crearMedioDePago(m.ctx(), { tipo: "QR", nombre: "Otro QR" })).toEqual({
      ok: false,
      error: "TIPO_DE_MEDIO_YA_EXISTE",
    });
    expect(await casos().crearMedioDePago(m.ctx(), { tipo: "QR", nombre: "Mercado Pago" })).toEqual(
      {
        ok: false,
        error: "MEDIO_INACTIVO_CON_ESE_NOMBRE",
      },
    );
    expect(await casos().reactivarMedioDePago(m.ctx(), { medioDePagoId })).toEqual({
      ok: true,
      valor: { yaEstabaActivo: false },
    });
    expect(await casos().crearMedioDePago(m.ctx(), { tipo: "QR", nombre: "Mercado Pago" })).toEqual(
      {
        ok: true,
        valor: { medioDePagoId, yaExistia: true },
      },
    );
    expect(await medios(m.empresa, "QR")).toBe(1);
  });

  it("«Otro» queda libre: varios medios, cada uno con su nombre de texto libre; el efectivo sigue siendo único", async () => {
    const m = await mundo();
    for (const nombre of ["Cheque", "Vale", "Canje"]) {
      expect((await casos().crearMedioDePago(m.ctx(), { tipo: "OTRO", nombre })).ok, nombre).toBe(
        true,
      );
    }
    expect(await medios(m.empresa, "OTRO")).toBe(3);
    expect((await casos().crearMedioDePago(m.ctx(), { tipo: "EFECTIVO", nombre: null })).ok).toBe(
      true,
    );
    expect(
      await casos().crearMedioDePago(m.ctx(), { tipo: "EFECTIVO", nombre: "Caja chica" }),
    ).toEqual({
      ok: false,
      error: "TIPO_DE_MEDIO_YA_EXISTE",
    });
  });

  it("AISLAMIENTO: cada empresa tiene su propio medio de cada tipo", async () => {
    const a = await mundo();
    const b = await mundo();
    for (const tipo of TIPOS_UNICOS) {
      expect((await casos().crearMedioDePago(a.ctx(), { tipo, nombre: null })).ok, tipo).toBe(true);
      expect((await casos().crearMedioDePago(b.ctx(), { tipo, nombre: null })).ok, tipo).toBe(true);
    }
    expect(await medios(a.empresa, "QR")).toBe(1);
    expect(await medios(b.empresa, "QR")).toBe(1);
  });

  it("CONCURRENCIA: dos altas iguales a la vez dejan un solo medio y una sola auditoría (una crea, la otra ve que ya existía)", async () => {
    for (let i = 0; i < RONDAS; i++) {
      const m = await mundo();
      const pedido = { tipo: "TRANSFERENCIA", nombre: "Banco" };
      const [a, b] = await Promise.all([
        casos().crearMedioDePago(m.ctx(), pedido),
        casos().crearMedioDePago(m.ctx(), pedido),
      ]);
      expect(a.ok && b.ok, `ronda ${i}: ${JSON.stringify([a, b])}`).toBe(true);
      expect(
        [a, b].filter((r) => r.ok && !r.valor.yaExistia),
        `ronda ${i}`,
      ).toHaveLength(1);
      expect(await medios(m.empresa, "TRANSFERENCIA")).toBe(1);
      expect(await creados(m.empresa)).toBe(1);
    }
  });

  it("CONCURRENCIA: dos altas a la vez del mismo tipo con nombres distintos dejan un solo medio; la perdedora recibe TIPO_DE_MEDIO_YA_EXISTE", async () => {
    for (let i = 0; i < RONDAS; i++) {
      const m = await mundo();
      const [a, b] = await Promise.all([
        casos().crearMedioDePago(m.ctx(), { tipo: "TARJETA_DEBITO", nombre: "Visa débito" }),
        casos().crearMedioDePago(m.ctx(), { tipo: "TARJETA_DEBITO", nombre: "Maestro" }),
      ]);
      const detalle = `ronda ${i}: ${JSON.stringify([a, b])}`;
      expect(
        [a, b].filter((r) => r.ok),
        detalle,
      ).toHaveLength(1);
      expect(
        [a, b].filter((r) => !r.ok && r.error === "TIPO_DE_MEDIO_YA_EXISTE"),
        detalle,
      ).toHaveLength(1);
      expect(await medios(m.empresa, "TARJETA_DEBITO")).toBe(1);
      expect(await creados(m.empresa)).toBe(1);
    }
  });

  it("la BASE lo impone aunque se salte el caso de uso: un segundo medio del tipo (activo o no) se rechaza con medio_de_pago_tipo_unico_uk, y «Otro» no", async () => {
    const m = await mundo();
    for (const tipo of TIPOS_UNICOS) {
      await dueno.query(
        "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, $2, 'Uno ' || $2)",
        [m.empresa, tipo],
      );
    }
    await dueno.query(
      "update medio_de_pago set activo = false where empresa_id = $1 and tipo = 'QR'",
      [m.empresa],
    );
    for (const tipo of TIPOS_UNICOS) {
      await expect(
        dueno.query(
          "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, $2, 'Dos ' || $2)",
          [m.empresa, tipo],
        ),
        tipo,
      ).rejects.toMatchObject({ code: "23505", constraint: "medio_de_pago_tipo_unico_uk" });
    }
    for (const nombre of ["Uno", "Dos"]) {
      await dueno.query(
        "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, 'OTRO', $2)",
        [m.empresa, nombre],
      );
    }
  });
});

/** Una base tal como estaría ya en uso: solo lo ANTERIOR a 0204 aplicado y, aparte, la carpeta con 0204 como última migración. */
async function crearBaseSin0204(origen: NonNullable<typeof base>) {
  const hasta = await mkdtemp(join(tmpdir(), "pedernal-mig-0204-previas-"));
  const con = await mkdtemp(join(tmpdir(), "pedernal-mig-0204-con-"));
  for (const archivo of await readdir(CARPETA)) {
    const esMigracion = /^\d{4}_.*\.sql$/.test(archivo);
    if (archivo.endsWith(".json") || (esMigracion && archivo <= NOMBRE)) {
      await copyFile(join(CARPETA, archivo), join(con, archivo));
      if (archivo.endsWith(".json") || archivo < NOMBRE) {
        await copyFile(join(CARPETA, archivo), join(hasta, archivo));
      }
    }
  }
  const aparte = await crearBaseAparte(origen, { migrar: false });
  await aplicarMigraciones(aparte.base.dueno, hasta, { sincronizarPlantillas: true });
  await instalarClaveDeContexto(aparte.base.dueno, origen.clave);
  await sembrarAdminsDePrueba(aparte.base.dueno);
  await sembrarMarcaPrincipalDePrueba(aparte.base.dueno);
  const dueno = new pg.Client({ connectionString: aparte.base.dueno });
  await dueno.connect();
  const entornoBase = crearEntornoDePrueba(aparte.base, 4);
  return {
    aparte,
    dueno,
    entornoBase,
    con,
    cerrar: async () => {
      await dueno.end();
      await entornoBase.cerrar();
      await aparte.destruir();
      await rm(hasta, { recursive: true, force: true });
      await rm(con, { recursive: true, force: true });
    },
  };
}

describe.skipIf(base === null)("0204 sobre una base con datos reales", () => {
  const abiertas: Awaited<ReturnType<typeof crearBaseSin0204>>[] = [];
  afterAll(async () => {
    for (const b of abiertas) await b.cerrar();
  });
  const nueva = async () => {
    if (base === null) throw new Error("sin base");
    const b = await crearBaseSin0204(base);
    abiertas.push(b);
    return b;
  };
  const foto = async (c: pg.Client) =>
    JSON.stringify((await c.query("select * from medio_de_pago order by id")).rows);
  const indice = async (c: pg.Client) =>
    (
      await c.query<{ i: string | null }>(
        "select to_regclass('public.medio_de_pago_tipo_unico_uk')::text as i",
      )
    ).rows[0]?.i;
  const registrada = async (c: pg.Client) =>
    (await c.query("select 1 from migracion where nombre = $1", [NOMBRE])).rowCount;

  it("con una empresa que ya tiene dos medios del mismo tipo FALLA CERRADA: no cambia ninguna fila, no deja el índice y no queda registrada", async () => {
    const b = await nueva();
    const limpia = (await crearEmpresaActiva(b.entornoBase)).empresa;
    const repetida = (await crearEmpresaActiva(b.entornoBase)).empresa;
    await b.dueno.query(
      "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, 'QR', 'QR 1')",
      [limpia],
    );
    for (const nombre of ["Visa", "Master"]) {
      await b.dueno.query(
        "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, 'TARJETA_CREDITO', $2)",
        [repetida, nombre],
      );
    }
    const antes = await foto(b.dueno);
    await expect(
      aplicarMigraciones(b.aparte.base.dueno, b.con, { sincronizarPlantillas: true }),
    ).rejects.toThrow(/más de un medio/);
    expect(await foto(b.dueno)).toBe(antes);
    expect(await indice(b.dueno)).toBeNull();
    expect(await registrada(b.dueno)).toBe(0);
  });

  it("sin duplicados se aplica (cuentan los inactivos y «Otro» queda libre); repetirla no cambia nada; su reversión quita el índice y su registro y se puede volver a aplicar", async () => {
    const b = await nueva();
    const empresa = (await crearEmpresaActiva(b.entornoBase)).empresa;
    for (const [tipo, nombre] of [
      ["EFECTIVO", null],
      ["QR", "QR 1"],
      ["OTRO", "Cheque"],
      ["OTRO", "Vale"],
    ] as const) {
      await b.dueno.query(
        "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, $2, $3)",
        [empresa, tipo, nombre],
      );
    }
    await b.dueno.query(
      "update medio_de_pago set activo = false where empresa_id = $1 and tipo = 'QR'",
      [empresa],
    );
    const antes = await foto(b.dueno);

    const r = await aplicarMigraciones(b.aparte.base.dueno, b.con, { sincronizarPlantillas: true });
    expect(r.aplicadas).toEqual([NOMBRE]);
    expect(await foto(b.dueno)).toBe(antes);
    expect(await indice(b.dueno)).not.toBeNull();
    expect(await registrada(b.dueno)).toBe(1);
    expect(
      (await aplicarMigraciones(b.aparte.base.dueno, b.con, { sincronizarPlantillas: true }))
        .aplicadas,
    ).toEqual([]);
    await expect(
      b.dueno.query(
        "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, 'QR', 'QR 2')",
        [empresa],
      ),
    ).rejects.toMatchObject({ code: "23505", constraint: "medio_de_pago_tipo_unico_uk" });

    const reversion = await readFile(join(CARPETA, REVERSION), "utf8");
    for (let vez = 0; vez < 2; vez++) {
      await b.dueno.query(`begin; ${reversion}; commit;`);
      expect(await indice(b.dueno), `reversión ${vez}`).toBeNull();
      expect(await registrada(b.dueno)).toBe(0);
    }
    expect(await foto(b.dueno)).toBe(antes);
    expect(
      (await aplicarMigraciones(b.aparte.base.dueno, b.con, { sincronizarPlantillas: true }))
        .aplicadas,
    ).toEqual([NOMBRE]);
  });
});
