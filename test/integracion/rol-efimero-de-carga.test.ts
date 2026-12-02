import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { firmarContexto } from "../../src/adaptadores/postgres/contexto-firmado";
import {
  abrirRolDeCarga,
  cerrarRolDeCarga,
} from "../../src/adaptadores/postgres/rol-efimero-de-carga";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { productoDeBase } from "./catalogo-apoyo";
import { comoEmpresa, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { crearPersonaDeBase } from "./fixtures-identidad";

/**
 * El login efímero de la carga de la carta (decisión del dueño, 02/12/2026): miembro de `pedernal_app`, creado y borrado dentro de la corrida. Se DEMUESTRA acá (contra una base real) que hereda
 * las políticas de seguridad por fila de la app (ve y escribe solo la empresa de su contexto firmado), que no las evade, que su token no sirve en otra sesión y que se cierra siempre.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const hex = () => randomUUID().replaceAll("-", "").slice(0, 16);

describe.skipIf(base === null)("rol efímero de la carga contra una base real", () => {
  let dueno: pg.Client;
  let empresaA: string;
  let empresaB: string;
  let productoA: string;
  let productoB: string;
  let persona: string;
  const abiertos: string[] = [];

  beforeAll(async () => {
    if (base === null) return;
    dueno = new pg.Client({ connectionString: base.dueno });
    await dueno.connect();
    const entorno = crearEntornoDePrueba(base, 4);
    empresaA = (await crearEmpresaActiva(entorno)).empresa;
    empresaB = (await crearEmpresaActiva(entorno)).empresa;
    await entorno.cerrar();
    persona = (await crearPersonaDeBase(dueno)).id;
    productoA = await productoDeBase(dueno, empresaA);
    productoB = await productoDeBase(dueno, empresaB);
  });
  afterAll(async () => {
    if (base === null) return;
    for (const rol of abiertos) await cerrarRolDeCarga(base.dueno, rol).catch(() => undefined);
    await dueno.end();
  });

  const abrir = async () => {
    if (base === null) throw new Error("sin base");
    const abierto = await abrirRolDeCarga(base.dueno, { nombre: () => `carga_tmp_${hex()}` });
    abiertos.push(abierto.rol);
    return abierto;
  };

  /** Una transacción con el contexto firmado dado (el token de un rol de sesión dado) en la conexión dada. */
  const conContexto = async <T>(
    cadena: string,
    token: string,
    trabajo: (c: pg.Client) => Promise<T>,
  ): Promise<T> => {
    const c = new pg.Client({ connectionString: cadena });
    await c.connect();
    try {
      await c.query("BEGIN");
      await c.query("select set_config('app.ctx', $1, true)", [token]);
      const r = await trabajo(c);
      await c.query("ROLLBACK");
      return r;
    } finally {
      await c.end();
    }
  };
  const firmar = (empresa: string, rolDeSesion?: string) => {
    if (base === null) throw new Error("sin base");
    return firmarContexto(
      base.clave,
      comoEmpresa(empresaId(empresa), personaId(persona)),
      Math.floor(Date.now() / 1000),
      rolDeSesion,
    );
  };
  const ids = async (c: pg.Client) =>
    (await c.query<{ id: string }>("select id from producto order by id")).rows.map((f) => f.id);

  it("queda como se pidió: miembro de pedernal_app, sin superusuario, sin BYPASSRLS y con vencimiento", async () => {
    const { rol } = await abrir();
    const { rows } = await dueno.query(
      "select rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication, rolcanlogin, rolvaliduntil > now() as vigente, rolvaliduntil < now() + interval '31 minutes' as corto, pg_has_role(rolname, 'pedernal_app', 'MEMBER') as miembro from pg_roles where rolname = $1",
      [rol],
    );
    expect(rows[0]).toEqual({
      rolsuper: false,
      rolbypassrls: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolreplication: false,
      rolcanlogin: true,
      vigente: true,
      corto: true,
      miembro: true,
    });
  });

  it("hereda la seguridad por fila de la app: ve SOLO la empresa de su contexto (otra empresa = 0 filas)", async () => {
    const { rol, cadena } = await abrir();
    expect(await conContexto(cadena, firmar(empresaA, rol), ids)).toEqual([productoA]);
    expect(await conContexto(cadena, firmar(empresaB, rol), ids)).toEqual([productoB]);
    expect(await conContexto(cadena, firmar(randomUUID(), rol), ids)).toEqual([]);
  });

  it("escribe solo en la empresa de su contexto: insertar en otra empresa lo rechaza la base (FORCE RLS no se evade)", async () => {
    const { rol, cadena } = await abrir();
    const insertar = (empresa: string) => (c: pg.Client) =>
      c.query(
        `insert into producto (id, empresa_id, nombre, nombre_clave, tipo, clase_de_uso, unidad_base_id, dimension, unidad_de_venta_id, paso_minimo, alicuota_iva, creado_por)
         values ($1, $2, 'Prueba', 'prueba', 'BIEN', 'VENDIBLE', 'UNIDAD', 'CONTEO', 'UNIDAD', '1', '21', $3)`,
        [randomUUID(), empresa, persona],
      );
    await expect(
      conContexto(cadena, firmar(empresaA, rol), insertar(empresaA)),
    ).resolves.toBeTruthy();
    await expect(conContexto(cadena, firmar(empresaA, rol), insertar(empresaB))).rejects.toThrow(
      /row-level security/,
    );
  });

  it("su token no sirve en la sesión de pedernal_app y el de pedernal_app no sirve en la suya", async () => {
    if (base === null) return;
    const { rol, cadena } = await abrir();
    // El token del efímero, en una sesión de pedernal_app: no ve nada (u ≠ session_user).
    expect(await conContexto(base.app, firmar(empresaA, rol), ids)).toEqual([]);
    // El token de pedernal_app, en la sesión del efímero: tampoco.
    expect(await conContexto(cadena, firmar(empresaA), ids)).toEqual([]);
  });

  it("el token de un login efímero no sirve en la sesión de OTRO login efímero ni vence distinto que cualquier contexto", async () => {
    const uno = await abrir();
    const dos = await abrir();
    expect(await conContexto(dos.cadena, firmar(empresaA, uno.rol), ids)).toEqual([]);
    expect(await conContexto(uno.cadena, firmar(empresaA, uno.rol), ids)).toEqual([productoA]);
    // Vencido (firmado hace más que la vigencia): no ve nada, como cualquier contexto.
    if (base === null) return;
    const viejo = firmarContexto(
      base.clave,
      comoEmpresa(empresaId(empresaA), personaId(persona)),
      Math.floor(Date.now() / 1000) - 3600,
      uno.rol,
    );
    expect(await conContexto(uno.cadena, viejo, ids)).toEqual([]);
  });

  it("sin contexto no ve nada", async () => {
    const { cadena } = await abrir();
    expect(await conContexto(cadena, "", ids)).toEqual([]);
  });

  it("no puede cambiar de rol ni crear roles ni tocar la clave de contexto", async () => {
    const { cadena } = await abrir();
    const c = new pg.Client({ connectionString: cadena });
    await c.connect();
    try {
      await expect(c.query("create role intruso")).rejects.toThrow();
      await expect(c.query("alter role pedernal_app password 'x'")).rejects.toThrow();
      await expect(c.query("select * from contexto_clave")).rejects.toThrow();
    } finally {
      await c.end();
    }
  });

  it("cerrar borra el rol, ya no se puede entrar y repetir no cambia nada", async () => {
    const { rol, cadena } = await abrir();
    await cerrarRolDeCarga(base?.dueno ?? "", rol);
    const { rows } = await dueno.query("select 1 from pg_roles where rolname = $1", [rol]);
    expect(rows).toHaveLength(0);
    const c = new pg.Client({ connectionString: cadena });
    await expect(c.connect()).rejects.toThrow();
    await expect(cerrarRolDeCarga(base?.dueno ?? "", rol)).resolves.toBeUndefined();
  });

  it("un rol que no tiene la forma de la carga no se borra nunca", async () => {
    await expect(cerrarRolDeCarga(base?.dueno ?? "", "pedernal_app")).rejects.toThrow(/efímero/);
    await expect(cerrarRolDeCarga(base?.dueno ?? "", "carga_tmp_XYZ")).rejects.toThrow(/efímero/);
    const { rows } = await dueno.query("select 1 from pg_roles where rolname = 'pedernal_app'");
    expect(rows).toHaveLength(1);
  });

  it("al abrir, borra los huérfanos VENCIDOS de la forma y deja los vigentes y los de otra forma", async () => {
    const vencido = `carga_tmp_${hex()}`;
    const vigente = `carga_tmp_${hex()}`;
    const ajeno = `carga_tmp_${hex()}x`;
    await dueno.query(`create role ${vencido} login valid until '2020-01-01'`);
    await dueno.query(`create role ${vigente} login valid until '2099-01-01'`);
    await dueno.query(`create role "${ajeno}" login valid until '2020-01-01'`);
    try {
      await abrir();
      const { rows } = await dueno.query<{ rolname: string }>(
        "select rolname from pg_roles where rolname = any($1) order by rolname",
        [[vencido, vigente, ajeno]],
      );
      expect(rows.map((f) => f.rolname).sort()).toEqual([ajeno, vigente].sort());
    } finally {
      await dueno.query(`drop role if exists ${vigente}`);
      await dueno.query(`drop role if exists "${ajeno}"`);
      await dueno.query(`drop role if exists ${vencido}`);
    }
  });

  it("dos aperturas simultáneas dan dos roles distintos y ninguna pisa a la otra (concurrencia)", async () => {
    const [uno, dos] = await Promise.all([abrir(), abrir()]);
    expect(uno.rol).not.toBe(dos.rol);
    for (const r of [uno, dos]) {
      const c = new pg.Client({ connectionString: r.cadena });
      await c.connect();
      await c.end();
    }
  });

  it("el nombre fuera de la forma permitida se rechaza antes de tocar la base", async () => {
    await expect(
      abrirRolDeCarga(base?.dueno ?? "", { nombre: () => "carga_tmp_demasiado" }),
    ).rejects.toThrow(/forma permitida/);
    await expect(
      abrirRolDeCarga(base?.dueno ?? "", { nombre: () => "pedernal_app" }),
    ).rejects.toThrow();
  });
});
