import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearAlmacenFalso, type AlmacenFalso } from "../../src/adaptadores/r2/almacen-falso";
import {
  crearCasosDeUsoDePresupuestos,
  crearConsultasDePresupuestos,
  type EntradaDeDatosDePlantilla,
} from "../../src/modulos/presupuestos/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { ABIERTO, CERRADO, crearEntorno } from "./presupuestos-casos-apoyo";
import {
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { comoEmpresa } from "./entorno";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { esperarBloqueo, SesionDePrueba } from "./sesiones";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";

/**
 * La plantilla del documento (0223) con una base real y el almacén falso: solo el gerente (piso), la idempotencia y la concurrencia de cargar imágenes y guardar versiones, el aislamiento entre
 * empresas y la reversión. Previene: un doble clic que deja dos versiones, dos gerentes que se pisan, un CBU cambiado por quien no corresponde y la firma de una empresa usada por otra. Todos los
 * datos y las imágenes son INVENTADOS.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

/** Los bytes de un PNG de mentira (su firma de formato y un relleno único). */
const png = (marca: string): Uint8Array =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Buffer.from(marca)]);

const DATOS: EntradaDeDatosDePlantilla = {
  banco: "Banco de Prueba",
  tipoDeCuenta: "Cuenta corriente",
  cbu: "0000123200000000456780",
  alias: "prueba.alias",
  firmante: "Persona de Prueba",
  cargo: "Gerencia",
  titular: "Hotel de Prueba SA",
};

/** Otro CBU inventado, con sus dígitos verificadores. */
const OTRO_CBU = "0000555500000001234565";

describe.skipIf(base === null)("presupuestos: plantilla del documento", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntorno>;
  let dueno: pg.Client;
  let almacen: AlmacenFalso;
  let casos: ReturnType<typeof crearCasosDeUsoDePresupuestos>;
  let consultas: ReturnType<typeof crearConsultasDePresupuestos>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntorno(propia.base, (tx) => tx);
    almacen = crearAlmacenFalso();
    const dependencias = { transacciones: entorno, reglas: ABIERTO, almacen };
    casos = crearCasosDeUsoDePresupuestos(dependencias);
    consultas = crearConsultasDePresupuestos(dependencias);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    otra = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const auditorias = (mundo: MundoDeReservas, accion: string) =>
    contar("select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2", [
      mundo.empresa,
      accion,
    ]);
  const versiones = (mundo: MundoDeReservas) =>
    contar("select count(*) as n from plantilla_de_presupuesto where empresa_id = $1", [
      mundo.empresa,
    ]);
  const cargar = async (mundo: MundoDeReservas, bytes: Uint8Array) =>
    valor(await casos.cargarImagenDePlantilla(mundo.ctx(), { id: id(), bytes })).imagenId;
  const pedido = async (mundo: MundoDeReservas, versionEsperada: number) => ({
    id: id(),
    versionEsperada,
    datos: DATOS,
    firmaId: await cargar(mundo, png("firma")),
  });
  const vigente = async (mundo: MundoDeReservas) =>
    valor(await consultas.verPlantillaDePresupuesto(mundo.ctx()));

  it("cargar dos veces la misma imagen, también a la vez, deja una fila, un objeto citado y una auditoría", async () => {
    const antes = await auditorias(m, "PLANTILLA_DE_PRESUPUESTO_IMAGEN_CARGADA");
    const bytes = png("repetida");
    const subir = () => casos.cargarImagenDePlantilla(m.ctx(), { id: id(), bytes });
    const [uno, dos] = await Promise.all([subir(), subir()]);
    const tres = valor(await subir());
    expect(valor(uno).imagenId).toBe(valor(dos).imagenId);
    expect(tres).toEqual({ imagenId: valor(uno).imagenId, yaExistia: true });
    const clave = `archivos/${m.empresa}/${tres.imagenId}`;
    expect(almacen.contenido(clave)).toEqual(bytes);
    expect(
      await contar("select count(*) as n from archivo_de_presupuesto where empresa_id = $1", [
        m.empresa,
      ]),
    ).toBe(1);
    expect(await auditorias(m, "PLANTILLA_DE_PRESUPUESTO_IMAGEN_CARGADA")).toBe(antes + 1);
  });

  it("no guarda nada si no es una imagen, si el id ya es de otra o si el almacén falla", async () => {
    const objetos = () => almacen.claves().length;
    const antes = objetos();
    const subir = (cambios: Partial<{ id: string; bytes: Uint8Array }>) =>
      casos.cargarImagenDePlantilla(m.ctx(), {
        id: id(),
        bytes: png(id()),
        ...cambios,
      });
    expect(error(await subir({ bytes: new TextEncoder().encode("%PDF-1") }))).toBe(
      "IMAGEN_INVALIDA",
    );
    expect(error(await subir({ id: "x" }))).toBe("IDENTIFICADOR_INVALIDO");
    expect(objetos()).toBe(antes);
    const usado = id();
    valor(await subir({ id: usado, bytes: png("primera") }));
    expect(error(await subir({ id: usado, bytes: png("segunda") }))).toBe("CLAVE_REUTILIZADA");
    almacen.fallarLasProximas(1);
    const caida = id();
    expect(error(await subir({ id: caida }))).toBe("ALMACEN_NO_DISPONIBLE");
    const sin = crearCasosDeUsoDePresupuestos({ transacciones: entorno, reglas: ABIERTO });
    expect(error(await sin.cargarImagenDePlantilla(m.ctx(), { id: caida, bytes: png("z") }))).toBe(
      "ALMACEN_NO_DISPONIBLE",
    );
    expect(
      await contar("select count(*) as n from archivo_de_presupuesto where id = $1", [caida]),
    ).toBe(0);
  });

  it("guardar dos veces lo mismo, también a la vez, deja una sola versión y una sola auditoría", async () => {
    const p = await pedido(m, 0);
    const [uno, dos] = await Promise.all([
      casos.guardarPlantillaDePresupuesto(m.ctx(), p),
      casos.guardarPlantillaDePresupuesto(m.ctx(), p),
    ]);
    expect([valor(uno).yaEstaba, valor(dos).yaEstaba].sort()).toEqual([false, true]);
    // Otro intento (otro id y la versión vieja) con lo mismo que ya rige: no escribe.
    const igual = valor(await casos.guardarPlantillaDePresupuesto(m.ctx(), { ...p, id: id() }));
    expect(igual).toMatchObject({ yaEstaba: true, plantilla: { id: p.id, version: 1 } });
    expect(await versiones(m)).toBe(1);
    expect(await auditorias(m, "PLANTILLA_DE_PRESUPUESTO_GUARDADA")).toBe(1);
    const distinto = { ...p, datos: { ...DATOS, cargo: "Administración" } };
    expect(error(await casos.guardarPlantillaDePresupuesto(m.ctx(), distinto))).toBe(
      "CLAVE_REUTILIZADA",
    );
  });

  it("dos cambios distintos sobre la misma versión: entra uno; la versión anterior queda", async () => {
    const version = (await vigente(m))?.plantilla.version ?? 0;
    const p = await pedido(m, version);
    const otro = (cargo: string) =>
      casos.guardarPlantillaDePresupuesto(m.ctx(), {
        ...p,
        id: id(),
        datos: { ...DATOS, cargo },
      });
    const antes = await versiones(m);
    const resultados = await Promise.all([otro("Dirección"), otro("Contaduría")]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.map(error).filter((e) => e !== null)).toEqual(["VERSION_DESACTUALIZADA"]);
    expect(await versiones(m)).toBe(antes + 1);
    expect((await vigente(m))?.plantilla.version).toBe(version + 1);
  });

  it("la ficha vigente trae los datos normalizados y el enlace de la firma", async () => {
    const version = (await vigente(m))?.plantilla.version ?? 0;
    const p = await pedido(m, version);
    valor(await casos.guardarPlantillaDePresupuesto(m.ctx(), p));
    const ficha = await vigente(m);
    expect(ficha?.plantilla).toMatchObject({
      cbu: DATOS.cbu,
      alias: DATOS.alias,
      cargo: DATOS.cargo,
      version: version + 1,
    });
    expect(ficha?.firma.enlace).toContain(ficha?.firma.id);
  });

  it("la firma tiene que ser de la misma empresa; otra empresa no ve nada", async () => {
    const version = (await vigente(m))?.plantilla.version ?? 0;
    const p = await pedido(m, version);
    const ajena = await cargar(otra, png("firma ajena"));
    for (const firmaId of [ajena, id()]) {
      const r = await casos.guardarPlantillaDePresupuesto(m.ctx(), { ...p, id: id(), firmaId });
      expect(error(r)).toBe("IMAGEN_INVALIDA");
    }
    expect(await vigente(otra)).toBeNull();
    // El mismo contenido en otra empresa es otra imagen, con su propia clave.
    const mia = await cargar(m, png("firma ajena"));
    expect(mia).not.toBe(ajena);
  });

  it("por omisión solo el gerente: ni el administrador ni el operador guardan ni dejan un objeto, y el permiso del CBU no entra en un rol propio", async () => {
    const administrador = await sumarPersonaDeReservas(dueno, m, "ADMINISTRADOR");
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const p = await pedido(m, 0);
    const antes = almacen.claves().length;
    for (const quien of [administrador, operador]) {
      expect(
        error(await casos.cargarImagenDePlantilla(quien(), { id: id(), bytes: png(id()) })),
      ).toBe("SIN_PERMISO");
      expect(error(await casos.guardarPlantillaDePresupuesto(quien(), p))).toBe("SIN_PERMISO");
      expect(error(await consultas.verPlantillaDePresupuesto(quien()))).toBe("SIN_PERMISO");
    }
    expect(almacen.claves()).toHaveLength(antes);
    await expect(rolPropio(m, ["presupuestos.cambiar_datos_de_cobro"])).rejects.toThrow();
  });

  const rolPropio = (mundo: MundoDeReservas, acciones: string[]) =>
    personaConRolPropio(dueno, {
      empresa: mundo.empresa,
      sucursal: mundo.sucursal,
      acciones,
      ahora: ahoraDeLaCorrida(),
    });

  const COBRO = [
    { banco: "Otro banco inventado" },
    { banco: "" },
    { tipoDeCuenta: "Caja de ahorro" },
    { cbu: OTRO_CBU },
    { cbu: "" },
    { alias: "otro.alias" },
    { alias: "" },
    { firmante: "Otra Persona de Prueba" },
    { cargo: "Administración" },
    { titular: "Otra Razón de Prueba SA" },
    { titular: "" },
  ];

  it("la plantilla no se delega, y ninguno de sus datos lo cambia quien no es el gerente, ni con SQL directo", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    await expect(rolPropio(mundo, ["presupuestos.configurar_documento"])).rejects.toThrow();
    const administrador = await sumarPersonaDeReservas(dueno, mundo, "ADMINISTRADOR");
    valor(await casos.guardarPlantillaDePresupuesto(mundo.ctx(), await pedido(mundo, 0)));
    for (const cambios of COBRO) {
      const p = { ...(await pedido(mundo, 1)), datos: { ...DATOS, ...cambios } };
      expect(error(await casos.guardarPlantillaDePresupuesto(administrador(), p))).toBe(
        "SIN_PERMISO",
      );
    }
    const otraImagen = await cargar(mundo, png("otra firma"));
    const quien = administrador().personaId!;
    const escribir = async (persona: string, cambios: Record<string, string>) => {
      const s = await sesionDe(mundo, persona);
      try {
        return await s.intentar(...insercion(mundo, persona, 1, cambios));
      } finally {
        await s.cerrar();
      }
    };
    const frenado = { ok: false, restriccion: "plantilla_datos_de_cobro_solo_gerente" };
    const unoPorColumna = {
      banco: "Otro banco inventado",
      tipo_de_cuenta: "Caja de ahorro",
      cbu: OTRO_CBU,
      alias: "otro.alias",
      titular: "Otra Razón de Prueba SA",
      firmante: "Otra Persona de Prueba",
      cargo: "Administración",
      firma_id: otraImagen,
    };
    for (const [columna, dato] of Object.entries(unoPorColumna)) {
      await expect(escribir(quien, { [columna]: dato })).resolves.toMatchObject(frenado);
    }
    // El gerente de otra empresa, y el propio una vez dado de baja, tampoco.
    await expect(escribir(otra.ctx().personaId!, { cbu: OTRO_CBU })).resolves.toMatchObject(
      frenado,
    );
    const gerente = mundo.ctx().personaId!;
    await dueno.query("alter table membresia disable trigger user");
    await dueno.query(
      "update membresia set activo = false where empresa_id = $1 and persona_id = $2",
      [mundo.empresa, gerente],
    );
    await dueno.query("alter table membresia enable trigger user");
    await expect(escribir(gerente, { cbu: OTRO_CBU })).resolves.toMatchObject(frenado);
    expect(await versiones(mundo)).toBe(1);
  });

  it("el titular es optativo, se valida como razón social y vacío queda sin titular", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    const con = async (titular: string, version: number) =>
      casos.guardarPlantillaDePresupuesto(mundo.ctx(), {
        ...(await pedido(mundo, version)),
        datos: { ...DATOS, titular },
      });
    expect(error(await con("<b>Hotel</b>", 0))).toBe("TEXTO_INVALIDO");
    expect(error(await con("x".repeat(201), 0))).toBe("TEXTO_INVALIDO");
    expect(valor(await con("  ", 0)).plantilla.titular).toBeNull();
    // Repetir sin titular no crea otra versión.
    expect(valor(await con("", 0)).yaEstaba).toBe(true);
    expect(valor(await con("Hotel de Prueba SA", 1)).plantilla.titular).toBe("Hotel de Prueba SA");
    expect(await versiones(mundo)).toBe(2);
  });

  it("cada cambio del gerente queda con los datos protegidos, anterior y nuevo; repetido no suma registro", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    const primero = await pedido(mundo, 0);
    valor(await casos.guardarPlantillaDePresupuesto(mundo.ctx(), primero));
    const segundo = {
      ...(await pedido(mundo, 1)),
      datos: { ...DATOS, banco: "Otro banco inventado" },
    };
    await Promise.all([
      casos.guardarPlantillaDePresupuesto(mundo.ctx(), segundo),
      casos.guardarPlantillaDePresupuesto(mundo.ctx(), segundo),
    ]);
    valor(await casos.guardarPlantillaDePresupuesto(mundo.ctx(), segundo));
    const { rows } = await dueno.query<{ antes: unknown; despues: unknown; quien: string }>(
      `select antes, despues, actor_persona_id as quien from auditoria_empresa
        where empresa_id = $1 and accion = 'PLANTILLA_DE_PRESUPUESTO_GUARDADA' order by despues->>'version'`,
      [mundo.empresa],
    );
    expect(rows).toHaveLength(2);
    const protegidos = {
      banco: DATOS.banco,
      tipoDeCuenta: DATOS.tipoDeCuenta,
      cbu: DATOS.cbu,
      alias: DATOS.alias,
      titular: DATOS.titular,
      responsable: DATOS.firmante,
      cargo: DATOS.cargo,
      imagenId: primero.firmaId,
    };
    expect(rows[1]).toMatchObject({
      antes: protegidos,
      despues: { ...protegidos, banco: "Otro banco inventado" },
      quien: mundo.ctx().personaId,
    });
  });

  const COLUMNAS = [
    "banco",
    "tipo_de_cuenta",
    "cbu",
    "alias",
    "titular",
    "firmante",
    "cargo",
    "firma_id",
  ];
  /** La versión siguiente a `version`, escrita directo con SQL; `cambios` son columnas y su valor nuevo. */
  const insercion = (
    mundo: MundoDeReservas,
    persona: string,
    version: number,
    cambios: Record<string, string>,
  ) => {
    const nombres = Object.keys(cambios);
    const valores = COLUMNAS.map((c) => (nombres.includes(c) ? `$${5 + nombres.indexOf(c)}` : c));
    return [
      `insert into plantilla_de_presupuesto (id, empresa_id, version, ${COLUMNAS.join(", ")}, huella, creada_por)
       select $1, empresa_id, version + 1, ${valores.join(", ")}, huella, $2
         from plantilla_de_presupuesto where empresa_id = $3 and version = $4`,
      [id(), persona, mundo.empresa, version, ...Object.values(cambios)] as unknown[],
    ] as const;
  };
  const sesionDe = (mundo: MundoDeReservas, persona: string) =>
    SesionDePrueba.abrir(
      propia.base,
      "pedernal_app",
      comoEmpresa(empresaId(mundo.empresa), personaId(persona)),
    );

  it("con SQL directo: el gerente cambia el CBU; la versión de otra empresa no se mezcla", async () => {
    const ajeno = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    valor(
      await casos.guardarPlantillaDePresupuesto(ajeno.ctx(), {
        ...(await pedido(ajeno, 0)),
        datos: { ...DATOS, cbu: OTRO_CBU },
      }),
    );
    const mundo = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    valor(await casos.guardarPlantillaDePresupuesto(mundo.ctx(), await pedido(mundo, 0)));
    const gerente = mundo.ctx().personaId!;
    const s = await sesionDe(mundo, gerente);
    try {
      await expect(
        s.intentar(...insercion(mundo, gerente, 1, { cbu: OTRO_CBU })),
      ).resolves.toMatchObject({ ok: true, filas: 1 });
      await s.confirmar();
    } finally {
      await s.cerrar();
    }
    expect(await versiones(mundo)).toBe(2);
    expect(await versiones(ajeno)).toBe(1);
  });

  it("dos versiones a la vez de la misma empresa: una gana y la otra se rechaza entera", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    valor(await casos.guardarPlantillaDePresupuesto(mundo.ctx(), await pedido(mundo, 0)));
    const gerente = mundo.ctx().personaId!;
    const primera = await sesionDe(mundo, gerente);
    const segunda = await sesionDe(mundo, gerente);
    try {
      await expect(
        primera.intentar(...insercion(mundo, gerente, 1, { cbu: OTRO_CBU })),
      ).resolves.toMatchObject({ ok: true, filas: 1 });
      const espera = segunda.directo(...insercion(mundo, gerente, 1, { alias: "otro.alias" }));
      expect(await esperarBloqueo(dueno, segunda.pid)).toBe(true);
      await primera.confirmar();
      await expect(espera).resolves.toMatchObject({
        ok: false,
        restriccion: "plantilla_de_presupuesto_version_uk",
      });
    } finally {
      await primera.cerrar();
      await segunda.cerrar();
    }
    expect(await versiones(mundo)).toBe(2);
  });

  it("la aplicación no puede cambiar, borrar ni vaciar la plantilla: el control del alta no se rodea", async () => {
    const s = await sesionDe(m, m.ctx().personaId!);
    try {
      for (const sql of [
        "update plantilla_de_presupuesto set cbu = null",
        "delete from plantilla_de_presupuesto",
        "truncate plantilla_de_presupuesto",
      ]) {
        await expect(s.intentar(sql)).resolves.toMatchObject({ ok: false, codigo: "42501" });
      }
    } finally {
      await s.cerrar();
    }
  });

  it("0252 frena con la plantilla delegada o con otro piso; 0241 no se revierte antes; revertir, repetir y reaplicar", async () => {
    const leer = (ruta: string) => readFile(join(CARPETA_DE_MIGRACIONES, ruta), "utf8");
    const migracion = await leer("0252_titular_y_cargo_solo_gerente.sql");
    const reversion = await leer("reversiones/0252_revertir_titular_y_cargo_solo_gerente.sql");
    const de0241 = await leer("reversiones/0241_revertir_datos_de_cobro_solo_gerente.sql");
    const pisos = async () =>
      (
        await dueno.query<{ accion: string; autor: string }>(
          "select accion, autor from piso_de_plataforma where accion like 'presupuestos.%' order by 1",
        )
      ).rows;
    // Un rol propio cualquiera, para después ponerle a mano la plantilla (con el piso puesto no se puede).
    await rolPropio(m, ["presupuestos.ver"]);
    const conTitular = await pisos();
    expect(conTitular).toEqual([
      { accion: "presupuestos.cambiar_datos_de_cobro", autor: "migracion:0241" },
      { accion: "presupuestos.configurar_documento", autor: "migracion:0252" },
    ]);
    const falla = async (texto: string, mensaje: RegExp) => {
      await dueno.query("savepoint intento");
      await expect(dueno.query(texto)).rejects.toThrow(mensaje);
      await dueno.query("rollback to savepoint intento");
    };
    await dueno.query("begin");
    try {
      await falla(de0241, /0252 sigue aplicada/);
      // Con titulares guardados (de las pruebas de arriba) no se borra la columna.
      await falla(reversion, /hay titulares/);
      await dueno.query("set local session_replication_role = replica");
      await dueno.query("delete from plantilla_de_presupuesto");
      await dueno.query("set local session_replication_role = origin");
      await dueno.query(reversion);
      expect(await pisos()).toEqual([conTitular[0]]);
      await falla(reversion, /no está aplicada/);
      // Un rol propio con la plantilla delegada (posible sin el piso) frena la migración.
      await dueno.query("set local session_replication_role = replica");
      const { rowCount } = await dueno.query(
        `update version_de_rol set acciones = array_append(acciones, 'presupuestos.configurar_documento')
          where (empresa_id, rol_id, numero) = (select empresa_id, rol_id, numero from version_de_rol order by numero desc limit 1)`,
      );
      await dueno.query("set local session_replication_role = origin");
      if (rowCount === 0) throw new Error("la prueba necesita un rol propio");
      await falla(migracion, /delegada/);
      await dueno.query("set local session_replication_role = replica");
      await dueno.query(
        "update version_de_rol set acciones = array_remove(acciones, 'presupuestos.configurar_documento')",
      );
      await dueno.query("set local session_replication_role = origin");
      await falla(
        `insert into piso_de_plataforma (accion, tipo, autor) values ('presupuestos.configurar_documento', 'TODOS_LOS_ROLES', 'prueba'); ${migracion}`,
        /otro piso/,
      );
      await dueno.query(migracion);
      expect(await pisos()).toEqual(conTitular);
    } finally {
      await dueno.query("rollback");
    }
  });

  it("con el módulo cerrado, como está hoy, ni el gerente pasa", async () => {
    const cerrados = crearCasosDeUsoDePresupuestos({
      transacciones: entorno,
      reglas: CERRADO,
      almacen,
    });
    const r = await cerrados.cargarImagenDePlantilla(m.ctx(), { id: id(), bytes: png("cerrado") });
    expect(error(r)).toBe("MODULO_EN_DESARROLLO");
  });

  it("lo guardado no se cambia ni se borra, y la reversión frena con datos y vuelve sin ellos", async () => {
    for (const sql of [
      "update plantilla_de_presupuesto set cargo = 'x'",
      "delete from plantilla_de_presupuesto",
      "update archivo_de_presupuesto set tamano_en_bytes = 1",
      "delete from archivo_de_presupuesto",
    ]) {
      await expect(dueno.query(sql)).rejects.toThrow();
    }
    const carpeta = join(CARPETA_DE_MIGRACIONES, "reversiones");
    const archivo = readdirSync(carpeta).find((a) => a.endsWith("_plantilla_de_presupuesto.sql"));
    const reversion = await readFile(join(carpeta, archivo as string), "utf8");
    // La emisión (0224) cita la plantilla: se revierte antes, dentro de la misma transacción de prueba.
    const deLaEmision = readdirSync(carpeta).find((a) => a.endsWith("_emision_de_presupuesto.sql"));
    const antes = await readFile(join(carpeta, deLaEmision as string), "utf8");
    const enTransaccion = async (texto: string) => {
      await dueno.query("begin");
      try {
        await dueno.query(texto);
      } finally {
        await dueno.query("rollback");
      }
    };
    await expect(enTransaccion(reversion)).rejects.toThrow(/no se revierte/);
    // Sin filas (se vacían apagando los disparadores, solo en esta transacción de prueba) vuelve como estaba.
    await dueno.query("begin");
    await dueno.query("set local session_replication_role = replica");
    await dueno.query("delete from plantilla_de_presupuesto");
    await dueno.query("delete from archivo_de_presupuesto");
    await dueno.query("set local session_replication_role = origin");
    for (const previa of [
      "0252_revertir_titular_y_cargo_solo_gerente.sql",
      "0241_revertir_datos_de_cobro_solo_gerente.sql",
    ]) {
      await dueno.query(await readFile(join(carpeta, previa), "utf8"));
    }
    await dueno.query(antes);
    await dueno.query(reversion);
    const quedan = await dueno.query<{ t: string | null; piso: string }>(
      "select to_regclass('public.plantilla_de_presupuesto')::text as t, (select count(*) from piso_de_plataforma where accion = 'presupuestos.configurar_documento')::text as piso",
    );
    await dueno.query("rollback");
    expect(quedan.rows[0]).toEqual({ t: null, piso: "0" });
  });
});
