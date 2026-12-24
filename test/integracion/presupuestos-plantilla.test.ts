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
  ];

  it("un delegado cambia el cargo, pero ninguno de los seis datos de cobro y firma; la base lo frena aunque la aplicación no", async () => {
    const mundo = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    const delegado = await rolPropio(mundo, ["presupuestos.configurar_documento"]);
    const guardar = async (
      quien: typeof delegado,
      cambios: Record<string, unknown>,
      firma?: string,
    ) => {
      const actual = (await vigente(mundo))?.plantilla;
      const p = await pedido(mundo, actual?.version ?? 0);
      return casos.guardarPlantillaDePresupuesto(quien, {
        ...p,
        datos: { ...DATOS, ...cambios },
        ...(firma === undefined ? {} : { firmaId: firma }),
      });
    };
    // La primera plantilla tampoco la carga el delegado.
    expect(error(await guardar(delegado, {}))).toBe("SIN_PERMISO");
    valor(await guardar(mundo.ctx(), {}));
    valor(await guardar(delegado, { cargo: "Administración" }));
    for (const cambios of COBRO) {
      expect(error(await guardar(delegado, cambios))).toBe("SIN_PERMISO");
    }
    // Ni con otra imagen que ya estaba cargada, ni cargando una.
    const otraImagen = await cargar(mundo, png("otra firma"));
    expect(error(await guardar(delegado, {}, otraImagen))).toBe("SIN_PERMISO");
    const objetos = almacen.claves().length;
    expect(
      error(await casos.cargarImagenDePlantilla(delegado, { id: id(), bytes: png(id()) })),
    ).toBe("SIN_PERMISO");
    expect(almacen.claves()).toHaveLength(objetos);
    const version = (await vigente(mundo))?.plantilla.version ?? 0;
    expect(version).toBe(2);

    const gerenteAjeno = otra.ctx().personaId!;
    // La versión siguiente con UN dato cambiado, escrita directo con el rol de la aplicación y el contexto de esa persona.
    const escribir = async (persona: string, columna: string, dato: string) => {
      const contexto = comoEmpresa(empresaId(mundo.empresa), personaId(persona));
      const s = await SesionDePrueba.abrir(propia.base, "pedernal_app", contexto);
      const columnas = ["banco", "tipo_de_cuenta", "cbu", "alias", "firmante", "cargo", "firma_id"];
      const valores = columnas.map((c) => (c === columna ? "$2" : c)).join(", ");
      try {
        return await s.intentar(
          `insert into plantilla_de_presupuesto (id, empresa_id, version, ${columnas.join(", ")}, huella, creada_por)
           select $1, empresa_id, version + 1, ${valores}, huella, $3
             from plantilla_de_presupuesto where empresa_id = $4 and version = $5`,
          [id(), dato, persona, mundo.empresa, version],
        );
      } finally {
        await s.cerrar();
      }
    };
    const frenado = { ok: false, restriccion: "plantilla_datos_de_cobro_solo_gerente" };
    for (const [columna, dato] of [
      ["banco", "Otro banco inventado"],
      ["tipo_de_cuenta", "Caja de ahorro"],
      ["cbu", OTRO_CBU],
      ["alias", "otro.alias"],
      ["firmante", "Otra Persona de Prueba"],
      ["firma_id", otraImagen],
    ] as const) {
      await expect(escribir(delegado.personaId!, columna, dato)).resolves.toMatchObject(frenado);
    }
    await expect(escribir(gerenteAjeno, "cbu", OTRO_CBU)).resolves.toMatchObject(frenado);
    const gerente = mundo.ctx().personaId!;
    await dueno.query("alter table membresia disable trigger user");
    await dueno.query(
      "update membresia set activo = false where empresa_id = $1 and persona_id = $2",
      [mundo.empresa, gerente],
    );
    await dueno.query("alter table membresia enable trigger user");
    await expect(escribir(gerente, "cbu", OTRO_CBU)).resolves.toMatchObject(frenado);
    expect(await versiones(mundo)).toBe(2);
  });

  it("cada cambio del gerente queda con los seis datos, anterior y nuevo; repetido no suma registro", async () => {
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
    const seis = {
      banco: DATOS.banco,
      tipoDeCuenta: DATOS.tipoDeCuenta,
      cbu: DATOS.cbu,
      alias: DATOS.alias,
      responsable: DATOS.firmante,
      imagenId: primero.firmaId,
    };
    expect(rows[1]).toMatchObject({
      antes: seis,
      despues: { ...seis, banco: "Otro banco inventado" },
      quien: mundo.ctx().personaId,
    });
  });

  const COLUMNAS = ["banco", "tipo_de_cuenta", "cbu", "alias", "firmante", "cargo", "firma_id"];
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

  it("con SQL directo: el gerente cambia el CBU y el delegado el cargo; la versión de otra empresa no se mezcla", async () => {
    const ajeno = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    valor(
      await casos.guardarPlantillaDePresupuesto(ajeno.ctx(), {
        ...(await pedido(ajeno, 0)),
        datos: { ...DATOS, cbu: OTRO_CBU },
      }),
    );
    const mundo = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    valor(await casos.guardarPlantillaDePresupuesto(mundo.ctx(), await pedido(mundo, 0)));
    const delegado = await rolPropio(mundo, ["presupuestos.configurar_documento"]);
    const escribir = async (persona: string, version: number, cambios: Record<string, string>) => {
      const s = await sesionDe(mundo, persona);
      try {
        const r = await s.intentar(...insercion(mundo, persona, version, cambios));
        if (r.ok) await s.confirmar();
        return r;
      } finally {
        await s.cerrar();
      }
    };
    // La otra empresa tiene su versión 1 con otro CBU: el cargo del delegado se compara con la versión 1 PROPIA y pasa.
    await expect(
      escribir(delegado.personaId!, 1, { cargo: "Administración" }),
    ).resolves.toMatchObject({ ok: true, filas: 1 });
    await expect(escribir(delegado.personaId!, 2, { cbu: OTRO_CBU })).resolves.toMatchObject({
      ok: false,
      codigo: "23514",
    });
    await expect(escribir(mundo.ctx().personaId!, 2, { cbu: OTRO_CBU })).resolves.toMatchObject({
      ok: true,
      filas: 1,
    });
    expect(await versiones(mundo)).toBe(3);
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

  it("la reversión de 0241 frena con la plantilla delegada y repone el piso de 0223", async () => {
    const carpeta = join(CARPETA_DE_MIGRACIONES, "reversiones");
    const reversion = await readFile(
      join(carpeta, "0241_revertir_datos_de_cobro_solo_gerente.sql"),
      "utf8",
    );
    const piso = () =>
      dueno.query(
        "select accion, tipo, autor, version from piso_de_plataforma where accion like 'presupuestos.%' order by 1",
      );
    // Hay roles propios con la plantilla delegada (de la prueba de arriba).
    await dueno.query("begin");
    await expect(dueno.query(reversion)).rejects.toThrow(/delegada/);
    await dueno.query("rollback");
    await dueno.query("begin");
    await dueno.query("set local session_replication_role = replica");
    await dueno.query("delete from version_de_rol");
    await dueno.query("set local session_replication_role = origin");
    await dueno.query(reversion);
    const despues = await piso();
    await dueno.query("rollback");
    expect(despues.rows).toEqual([
      {
        accion: "presupuestos.configurar_documento",
        tipo: "SOLO_GERENTE",
        autor: "migracion:0223",
        version: 1,
      },
    ]);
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
    // Los roles con la plantilla delegada (de las pruebas anteriores) se van: la 0241 no revierte con ellos.
    await dueno.query("delete from version_de_rol");
    await dueno.query("set local session_replication_role = origin");
    await dueno.query(
      await readFile(join(carpeta, "0241_revertir_datos_de_cobro_solo_gerente.sql"), "utf8"),
    );
    await dueno.query(antes);
    await dueno.query(reversion);
    const quedan = await dueno.query<{ t: string | null; piso: string }>(
      "select to_regclass('public.plantilla_de_presupuesto')::text as t, (select count(*) from piso_de_plataforma where accion = 'presupuestos.configurar_documento')::text as piso",
    );
    await dueno.query("rollback");
    expect(quedan.rows[0]).toEqual({ t: null, piso: "0" });
  });
});
