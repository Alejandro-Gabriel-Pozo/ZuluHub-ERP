import { randomUUID } from "node:crypto";
import { copyFile, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { instalarClaveDeContexto } from "../../src/adaptadores/postgres/contexto-firmado";
import { aplicarMigraciones } from "../../src/adaptadores/postgres/migraciones";
import { sembrarAdminsDePrueba } from "./admins-de-prueba";
import { crearSiembraDeEfectivo, type CajaDb } from "../../src/modulos/caja/publico";
import { empresaId } from "../../src/primitivas/identificadores/marca";
import { ok } from "../../src/primitivas/resultado/resultado";
import { armarCaja, crearEntornoDeCaja, crearMundoDeCaja } from "./caja-configuracion-apoyo";
import type { BaseDePruebas } from "./global";
import {
  crearBaseAparte,
  crearEmpresaActiva,
  crearEmpresaEnAlta,
  comoPlataforma,
  crearEntornoDePrueba,
} from "./entorno";
import { sembrarMarcaPrincipalDePrueba } from "./marcas-de-prueba";

/**
 * El medio «Efectivo» existe desde que existe la empresa (migración 0161; dueño, 10/12/2026: «sí, efectivo desde el arranque»). Contra Postgres REAL:
 *  - la función de la base que siembra el Efectivo: idempotente (repetirla no duplica), segura con varios procesos a la vez, acotada por rol y por empresa;
 *  - la migración sobre datos existentes: agrega solo donde falta, no toca ningún medio ya cargado, respeta el medio llamado «efectivo» creado a mano con otro
 *    tipo y las empresas canceladas, deja su constancia en la misma transacción y repetirla no cambia nada; su reversión no pierde datos;
 *  - crear la primera caja de una empresa que ya nace con Efectivo lo reutiliza (ni segundo medio ni segunda constancia), también con dos cajas a la vez.
 * Que el alta real de una empresa deja exactamente un Efectivo (y repetirla o hacerla a la vez no lo duplica) lo prueban `altas-casos-de-uso`,
 * `altas-atomicidad` y `altas-concurrencia`.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const CARPETA = join(import.meta.dirname, "../../migraciones");
const NOMBRE = "0161_efectivo_desde_el_alta.sql";

type Fila = Record<string, unknown>;
const cualquierTexto = expect.any(String) as unknown;

describe.skipIf(base === null)("0161: el efectivo desde el alta, el permiso y los roles", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    entornoBase = crearEntornoDePrueba(propia.base, 4);
  });
  afterAll(async () => {
    await dueno.end();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const filas = async (texto: string, parametros: unknown[] = []): Promise<Fila[]> =>
    (await dueno.query(texto, parametros)).rows as Fila[];
  const efectivos = async (empresa: string): Promise<Fila[]> =>
    filas("select id, tipo, nombre, activo from medio_de_pago where empresa_id = $1", [empresa]);

  /** Una conexión con el rol de plataforma (el de las altas): el permiso no pide contexto firmado. */
  const comoPlataformaDirecto = async <T>(trabajo: (c: pg.Client) => Promise<T>): Promise<T> => {
    const c = new pg.Client({ connectionString: propia.base.plataforma });
    await c.connect();
    try {
      return await trabajo(c);
    } finally {
      await c.end();
    }
  };
  /** Lo que hace el alta: la siembra real, en una transacción de plataforma con un ADMIN de actor que confirma. */
  const sembrar = async (empresa: string): Promise<string> => {
    const r = await entornoBase.ejecutar(
      { contexto: comoPlataforma(), aislamiento: "read committed" },
      async ({ db }) =>
        ok(await crearSiembraDeEfectivo(db.withTables<CajaDb>()).sembrar(empresaId(empresa))),
    );
    if (!r.ok) throw new Error(`no se sembró: ${JSON.stringify(r.error)}`);
    return r.valor;
  };

  it("la plataforma siembra el Efectivo (tipo EFECTIVO, sin nombre, activo) y un segundo se rechaza sin escribir", async () => {
    const { empresa } = await crearEmpresaActiva(entornoBase);
    expect(await efectivos(empresa)).toEqual([]);
    const id = await sembrar(empresa);
    // El id sale de la empresa, sin azar: UUID válido y distinto para otra empresa.
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await sembrar((await crearEmpresaActiva(entornoBase)).empresa)).not.toBe(id);
    expect(await efectivos(empresa)).toEqual([
      { id, tipo: "EFECTIVO", nombre: null, activo: true },
    ]);
    for (let i = 0; i < 3; i++) {
      await expect(sembrar(empresa)).rejects.toThrow(/Unicidad/);
    }
    expect(await efectivos(empresa)).toHaveLength(1);
  });

  it("varios procesos a la vez sobre la misma empresa: uno lo crea, los demás los rechaza la base y queda uno solo", async () => {
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const { empresa } = await crearEmpresaActiva(entornoBase);
      const rs = await Promise.allSettled(Array.from({ length: 8 }, () => sembrar(empresa)));
      expect(
        rs.filter((r) => r.status === "fulfilled"),
        `vuelta ${vuelta}`,
      ).toHaveLength(1);
      for (const r of rs) {
        if (r.status === "rejected") expect(String(r.reason)).toContain("Unicidad");
      }
      expect(await efectivos(empresa), `vuelta ${vuelta}`).toHaveLength(1);
    }
  });

  it("solo toca la empresa pedida y una empresa que no existe se rechaza sin escribir", async () => {
    const a = await crearEmpresaActiva(entornoBase);
    const b = await crearEmpresaActiva(entornoBase);
    await sembrar(a.empresa);
    expect(await efectivos(a.empresa)).toHaveLength(1);
    expect(await efectivos(b.empresa)).toEqual([]);
    const antes = await filas("select count(*)::int as n from medio_de_pago");
    await expect(sembrar(randomUUID())).rejects.toThrow("Referencia");
    expect(await filas("select count(*)::int as n from medio_de_pago")).toEqual(antes);
  });

  it("la plataforma solo puede sembrar el Efectivo: ni otro tipo, ni con nombre, ni leer, ni cambiar; la aplicación sin contexto tampoco", async () => {
    const { empresa } = await crearEmpresaActiva(entornoBase);
    await comoPlataformaDirecto(async (c) => {
      await expect(
        c.query("insert into medio_de_pago (empresa_id, tipo) values ($1, 'QR')", [empresa]),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        c.query(
          "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, 'EFECTIVO', 'Caja')",
          [empresa],
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(c.query("select * from medio_de_pago")).rejects.toMatchObject({
        code: "42501",
      });
      await expect(c.query("update medio_de_pago set activo = true")).rejects.toMatchObject({
        code: "42501",
      });
    });
    const comoApp = new pg.Client({ connectionString: propia.base.app });
    await comoApp.connect();
    try {
      await expect(
        comoApp.query("insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO')", [
          empresa,
        ]),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await comoApp.end();
    }
    expect(await efectivos(empresa)).toEqual([]);
  });

  describe("crear la primera caja en una empresa que ya nace con Efectivo", () => {
    it("reutiliza el Efectivo: no crea un segundo medio ni una segunda constancia de medio", async () => {
      if (base === null) return;
      const entorno = crearEntornoDeCaja(propia.base, 8);
      try {
        const caja = armarCaja(entorno);
        const m = await crearMundoDeCaja(entornoBase, dueno, { limiteDeCajas: 3 });
        const id = await sembrar(m.empresa);
        const r = await caja.casos.crearCaja(m.ctx(), { sucursalId: m.sucursal, nombre: "Caja 1" });
        expect(r.ok).toBe(true);
        expect(await efectivos(m.empresa)).toEqual([
          { id, tipo: "EFECTIVO", nombre: null, activo: true },
        ]);
        expect(
          await filas(
            "select count(*)::int as n from auditoria_empresa where empresa_id = $1 and accion = 'MEDIO_DE_PAGO_CREADO'",
            [m.empresa],
          ),
        ).toEqual([{ n: 0 }]);
      } finally {
        await entorno.cerrar();
      }
    });

    it("dos cajas creadas a la vez dejan un solo Efectivo y ninguna constancia de medio", async () => {
      if (base === null) return;
      const entorno = crearEntornoDeCaja(propia.base, 8);
      try {
        const caja = armarCaja(entorno);
        const m = await crearMundoDeCaja(entornoBase, dueno, { limiteDeCajas: 3 });
        const id = await sembrar(m.empresa);
        const rs = await Promise.all(
          ["Caja 1", "Caja 2"].map((nombre) =>
            caja.casos.crearCaja(m.ctx(), { sucursalId: m.sucursal, nombre }),
          ),
        );
        expect(rs.map((r) => r.ok)).toEqual([true, true]);
        expect(await efectivos(m.empresa)).toEqual([
          { id, tipo: "EFECTIVO", nombre: null, activo: true },
        ]);
        expect(
          await filas(
            "select count(*)::int as n from auditoria_empresa where empresa_id = $1 and accion = 'MEDIO_DE_PAGO_CREADO'",
            [m.empresa],
          ),
        ).toEqual([{ n: 0 }]);
      } finally {
        await entorno.cerrar();
      }
    });
  });
});

/** Una base tal como estaría ya en uso: todo lo anterior a 0161 aplicado, sin 0161. */
async function crearBaseSin0161(base: BaseDePruebas) {
  const carpeta = await mkdtemp(join(tmpdir(), "pedernal-mig-0161-"));
  for (const archivo of await readdir(CARPETA)) {
    // Solo lo ANTERIOR a 0161: una migración posterior ya aplicada la dejaría fuera de orden (el ejecutor rechaza un número menor que el último aplicado).
    if ((/^\d{4}_.*\.sql$/.test(archivo) && archivo < NOMBRE) || archivo.endsWith(".json")) {
      await copyFile(join(CARPETA, archivo), join(carpeta, archivo));
    }
  }
  const aparte = await crearBaseAparte(base, { migrar: false });
  await aplicarMigraciones(aparte.base.dueno, carpeta, { sincronizarPlantillas: true });
  await instalarClaveDeContexto(aparte.base.dueno, base.clave);
  await sembrarAdminsDePrueba(aparte.base.dueno);
  await sembrarMarcaPrincipalDePrueba(aparte.base.dueno);
  const dueno = new pg.Client({ connectionString: aparte.base.dueno });
  await dueno.connect();
  const entornoBase = crearEntornoDePrueba(aparte.base, 4);
  return {
    aparte,
    dueno,
    entornoBase,
    cerrar: async () => {
      await dueno.end();
      await entornoBase.cerrar();
      await aparte.destruir();
      await rm(carpeta, { recursive: true, force: true });
    },
  };
}

describe.skipIf(base === null)("0161 sobre una base con datos reales", () => {
  let propia: Awaited<ReturnType<typeof crearBaseSin0161>>;
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseSin0161(base);
    ({ aparte, dueno, entornoBase } = propia);
  });
  afterAll(async () => {
    await propia.cerrar();
  });

  const filas = async (texto: string, parametros: unknown[] = []): Promise<Fila[]> =>
    (await dueno.query(texto, parametros)).rows as Fila[];
  const medios = (empresa: string) =>
    filas(
      "select id, tipo, nombre, activo, version from medio_de_pago where empresa_id = $1 order by tipo, nombre",
      [empresa],
    );
  const insertarMedio = async (empresa: string, tipo: string, nombre: string | null) =>
    dueno.query("insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, $2, $3)", [
      empresa,
      tipo,
      nombre,
    ]);
  const constancias = (empresa: string) =>
    filas(
      "select accion, entidad, entidad_id, actor_persona_id, despues from auditoria_empresa where empresa_id = $1 and accion = 'MEDIO_DE_PAGO_CREADO'",
      [empresa],
    );

  it("agrega el Efectivo solo donde falta, sin tocar nada existente, con su constancia; repetirla no cambia nada y su reversión no pierde datos", async () => {
    if (base === null) return;
    const sinNada = (await crearEmpresaActiva(entornoBase)).empresa;
    const conEfectivo = (await crearEmpresaActiva(entornoBase)).empresa;
    const conOtros = (await crearEmpresaActiva(entornoBase)).empresa;
    const aMano = (await crearEmpresaActiva(entornoBase)).empresa;
    const cancelada = (await crearEmpresaEnAlta(entornoBase)).empresa;
    const aManoInactiva = (await crearEmpresaActiva(entornoBase)).empresa;

    await insertarMedio(conEfectivo, "EFECTIVO", null);
    await insertarMedio(conEfectivo, "QR", null);
    await insertarMedio(conOtros, "TARJETA_DEBITO", null);
    await insertarMedio(conOtros, "TRANSFERENCIA", "Mercado Pago");
    await insertarMedio(aMano, "OTRO", "EFECTIVO");
    await insertarMedio(aManoInactiva, "OTRO", "efectivo");
    await dueno.query("update medio_de_pago set activo = false where empresa_id = $1", [
      aManoInactiva,
    ]);
    await dueno.query(
      "update empresa set estado = 'CANCELLED', motivo_estado = 'prueba' where id = $1",
      [cancelada],
    );

    const antes = {
      sinNada: await medios(sinNada),
      conEfectivo: await medios(conEfectivo),
      conOtros: await medios(conOtros),
      aMano: await medios(aMano),
      aManoInactiva: await medios(aManoInactiva),
      cancelada: await medios(cancelada),
    };
    const auditoriaAntes = await filas("select count(*)::int as n from auditoria_empresa");
    expect(antes.sinNada).toEqual([]);

    const r = await aplicarMigraciones(aparte.base.dueno, CARPETA, { sincronizarPlantillas: true });
    // Se aplica 0161 y lo que venga después (migraciones posteriores de otros tramos): lo que importa es que 0161 entre primero.
    expect(r.aplicadas[0]).toBe(NOMBRE);

    // Sin Efectivo: lo recibe, uno solo, y su constancia (sin actor) quedó en la misma transacción.
    const nuevoSinNada = await medios(sinNada);
    expect(nuevoSinNada).toEqual([
      { id: cualquierTexto, tipo: "EFECTIVO", nombre: null, activo: true, version: 1 },
    ]);
    expect(await constancias(sinNada)).toEqual([
      {
        accion: "MEDIO_DE_PAGO_CREADO",
        entidad: "medio_de_pago",
        entidad_id: nuevoSinNada[0]?.id,
        actor_persona_id: null,
        despues: { tipo: "EFECTIVO", nombre: null, activo: true, origen: "migracion 0161" },
      },
    ]);

    // Con otros medios pero sin Efectivo: lo recibe y los otros quedan idénticos.
    const nuevoConOtros = await medios(conOtros);
    expect(nuevoConOtros.filter((m) => m.tipo !== "EFECTIVO")).toEqual(antes.conOtros);
    expect(nuevoConOtros.filter((m) => m.tipo === "EFECTIVO")).toHaveLength(1);
    expect(await constancias(conOtros)).toHaveLength(1);

    // Sin tocar: la que ya tenía Efectivo, la que lo creó a mano con otro tipo (activo o no) y la cancelada.
    expect(await medios(conEfectivo)).toEqual(antes.conEfectivo);
    expect(await medios(aMano)).toEqual(antes.aMano);
    expect(await medios(aManoInactiva)).toEqual(antes.aManoInactiva);
    expect(await medios(cancelada)).toEqual(antes.cancelada);
    for (const e of [conEfectivo, aMano, aManoInactiva, cancelada]) {
      expect(await constancias(e), e).toEqual([]);
    }
    // Ninguna constancia de más: una por cada Efectivo agregado (las dos empresas que lo recibieron).
    const despuesDeAuditoria = await filas("select count(*)::int as n from auditoria_empresa");
    expect((despuesDeAuditoria[0]?.n as number) - (auditoriaAntes[0]?.n as number)).toBe(2);

    // Repetirla no cambia nada (el ejecutor no la vuelve a aplicar y la función no duplica).
    const otraVez = await aplicarMigraciones(aparte.base.dueno, CARPETA, {
      sincronizarPlantillas: true,
    });
    expect(otraVez.aplicadas).toEqual([]);
    await expect(
      dueno.query("insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO')", [
        sinNada,
      ]),
    ).rejects.toMatchObject({ code: "23505" });
    expect(await medios(sinNada)).toEqual(nuevoSinNada);

    // La reversión quita la función y NO borra los medios agregados ni sus constancias.
    const reversion = await readFile(
      join(CARPETA, "reversiones/0161_revertir_efectivo_desde_el_alta.sql"),
      "utf8",
    );
    await dueno.query("begin");
    await dueno.query(reversion);
    await dueno.query("commit");
    await dueno.query(reversion); // se puede repetir
    expect(
      await filas(
        "select 1 from pg_policies where policyname = 'medio_de_pago_plataforma_sembrar'",
      ),
    ).toEqual([]);
    expect(
      (
        await filas(
          "select has_column_privilege('pedernal_plataforma', 'public.medio_de_pago', 'empresa_id', 'INSERT') as p",
        )
      )[0]?.p,
    ).toBe(false);
    expect(await medios(sinNada)).toEqual(nuevoSinNada);
    expect(await constancias(sinNada)).toHaveLength(1);
    expect(await filas("select 1 from migracion where nombre = $1", [NOMBRE])).toEqual([]);
  });

  it("el SQL corrido a mano dos veces no duplica (la guarda corta) y el aviso lista, por id de empresa, las que tienen un «efectivo» creado a mano", async () => {
    if (base === null) return;
    const otra = await crearBaseSin0161(base);
    try {
      const empresaAMano = (await crearEmpresaActiva(otra.entornoBase)).empresa;
      const empresaLimpia = (await crearEmpresaActiva(otra.entornoBase)).empresa;
      await otra.dueno.query(
        "insert into medio_de_pago (empresa_id, tipo, nombre) values ($1, 'OTRO', 'Efectivo')",
        [empresaAMano],
      );
      const sql = await readFile(join(CARPETA, NOMBRE), "utf8");
      const avisos: string[] = [];
      otra.dueno.on("notice", (n) => avisos.push(n.message ?? ""));
      await otra.dueno.query(sql);
      const aviso = avisos.join("\n");
      expect(aviso).toContain(empresaAMano);
      expect(aviso).not.toContain(empresaLimpia);
      expect(aviso).toContain("agregado a 1 empresa(s)");

      const cuenta = async () =>
        (await otra.dueno.query("select count(*)::int as n from medio_de_pago")).rows[0] as Fila;
      const antes = await cuenta();
      const constanciasAntes = (
        await otra.dueno.query("select count(*)::int as n from auditoria_empresa")
      ).rows[0] as Fila;
      await expect(otra.dueno.query(sql)).rejects.toMatchObject({ code: "55000" });
      expect(await cuenta()).toEqual(antes);
      expect(
        (await otra.dueno.query("select count(*)::int as n from auditoria_empresa")).rows[0],
      ).toEqual(constanciasAntes);
    } finally {
      await otra.cerrar();
    }
  });
});
