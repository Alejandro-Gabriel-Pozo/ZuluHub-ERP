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
  razonSocial: "Hostería de Prueba SRL",
  cuit: "30-12345678-1",
  banco: "Banco de Prueba",
  tipoDeCuenta: "Cuenta corriente",
  cbu: "0000123200000000456780",
  alias: "prueba.alias",
  telefono: "0000 000000",
  correo: "cuentas@ejemplo.test",
  web: "ejemplo.test/presupuestos",
  direccion: "Calle Falsa 123",
  firmante: "Persona de Prueba",
  cargo: "Gerencia",
};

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
  const cargar = async (mundo: MundoDeReservas, clase: string, bytes: Uint8Array) =>
    valor(await casos.cargarImagenDePlantilla(mundo.ctx(), { id: id(), clase, bytes })).imagenId;
  const pedido = async (mundo: MundoDeReservas, versionEsperada: number) => ({
    id: id(),
    versionEsperada,
    datos: DATOS,
    cabeceraId: null as string | null,
    firmaId: await cargar(mundo, "FIRMA", png("firma")),
  });
  const vigente = async (mundo: MundoDeReservas) =>
    valor(await consultas.verPlantillaDePresupuesto(mundo.ctx()));

  it("cargar dos veces la misma imagen, también a la vez, deja una fila, un objeto citado y una auditoría", async () => {
    const antes = await auditorias(m, "PLANTILLA_DE_PRESUPUESTO_IMAGEN_CARGADA");
    const bytes = png("cabecera");
    const subir = () =>
      casos.cargarImagenDePlantilla(m.ctx(), { id: id(), clase: "CABECERA", bytes });
    const [uno, dos] = await Promise.all([subir(), subir()]);
    const tres = valor(await subir());
    expect(valor(uno).imagenId).toBe(valor(dos).imagenId);
    expect(tres).toEqual({ imagenId: valor(uno).imagenId, yaExistia: true });
    const clave = `archivos/${m.empresa}/${tres.imagenId}`;
    expect(almacen.contenido(clave)).toEqual(bytes);
    expect(
      await contar(
        "select count(*) as n from archivo_de_presupuesto where empresa_id = $1 and clase = 'CABECERA'",
        [m.empresa],
      ),
    ).toBe(1);
    expect(await auditorias(m, "PLANTILLA_DE_PRESUPUESTO_IMAGEN_CARGADA")).toBe(antes + 1);
  });

  it("no guarda nada si no es una imagen, si el id ya es de otra o si el almacén falla", async () => {
    const objetos = () => almacen.claves().length;
    const antes = objetos();
    const subir = (cambios: Partial<{ id: string; clase: string; bytes: Uint8Array }>) =>
      casos.cargarImagenDePlantilla(m.ctx(), {
        id: id(),
        clase: "FIRMA",
        bytes: png(id()),
        ...cambios,
      });
    expect(error(await subir({ bytes: new TextEncoder().encode("%PDF-1") }))).toBe(
      "IMAGEN_INVALIDA",
    );
    expect(error(await subir({ clase: "LOGO" }))).toBe("IMAGEN_INVALIDA");
    expect(error(await subir({ id: "x" }))).toBe("IDENTIFICADOR_INVALIDO");
    expect(objetos()).toBe(antes);
    const usado = id();
    valor(await subir({ id: usado, bytes: png("primera") }));
    expect(error(await subir({ id: usado, bytes: png("segunda") }))).toBe("CLAVE_REUTILIZADA");
    almacen.fallarLasProximas(1);
    const caida = id();
    expect(error(await subir({ id: caida }))).toBe("ALMACEN_NO_DISPONIBLE");
    const sin = crearCasosDeUsoDePresupuestos({ transacciones: entorno, reglas: ABIERTO });
    expect(
      error(
        await sin.cargarImagenDePlantilla(m.ctx(), { id: caida, clase: "FIRMA", bytes: png("z") }),
      ),
    ).toBe("ALMACEN_NO_DISPONIBLE");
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

  it("la ficha vigente trae los datos normalizados y el enlace de cada imagen", async () => {
    const version = (await vigente(m))?.plantilla.version ?? 0;
    const p = {
      ...(await pedido(m, version)),
      cabeceraId: await cargar(m, "CABECERA", png("cabecera")),
    };
    valor(await casos.guardarPlantillaDePresupuesto(m.ctx(), p));
    const ficha = await vigente(m);
    expect(ficha?.plantilla).toMatchObject({
      cuit: "30123456781",
      cbu: DATOS.cbu,
      correo: "cuentas@ejemplo.test",
      version: version + 1,
    });
    expect(ficha?.firma.enlace).toContain(ficha?.firma.id);
    expect(ficha?.cabecera?.enlace).toContain(p.cabeceraId);
  });

  it("la firma tiene que ser una firma y de la misma empresa; otra empresa no ve nada", async () => {
    const version = (await vigente(m))?.plantilla.version ?? 0;
    const p = await pedido(m, version);
    const cabecera = await cargar(m, "CABECERA", png("cabecera"));
    const ajena = await cargar(otra, "FIRMA", png("firma ajena"));
    for (const cambios of [
      { firmaId: cabecera },
      { firmaId: ajena },
      { firmaId: id() },
      { cabeceraId: p.firmaId },
      { cabeceraId: ajena },
    ]) {
      const r = await casos.guardarPlantillaDePresupuesto(m.ctx(), { ...p, id: id(), ...cambios });
      expect(error(r)).toBe("IMAGEN_INVALIDA");
    }
    expect(await vigente(otra)).toBeNull();
    // El mismo contenido en otra empresa es otra imagen, con su propia clave.
    const mia = await cargar(m, "FIRMA", png("firma ajena"));
    expect(mia).not.toBe(ajena);
  });

  it("solo el gerente: ni el administrador ni el operador guardan ni dejan un objeto, y un rol propio no puede llevar el permiso", async () => {
    const administrador = await sumarPersonaDeReservas(dueno, m, "ADMINISTRADOR");
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const p = await pedido(m, 0);
    const antes = almacen.claves().length;
    for (const quien of [administrador, operador]) {
      expect(
        error(
          await casos.cargarImagenDePlantilla(quien(), {
            id: id(),
            clase: "FIRMA",
            bytes: png(id()),
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect(error(await casos.guardarPlantillaDePresupuesto(quien(), p))).toBe("SIN_PERMISO");
      expect(error(await consultas.verPlantillaDePresupuesto(quien()))).toBe("SIN_PERMISO");
    }
    expect(almacen.claves()).toHaveLength(antes);
    await expect(
      personaConRolPropio(dueno, {
        empresa: m.empresa,
        sucursal: m.sucursal,
        acciones: ["presupuestos.configurar_documento"],
        ahora: ahoraDeLaCorrida(),
      }),
    ).rejects.toThrow();
  });

  it("con el módulo cerrado, como está hoy, ni el gerente pasa", async () => {
    const cerrados = crearCasosDeUsoDePresupuestos({
      transacciones: entorno,
      reglas: CERRADO,
      almacen,
    });
    const r = await cerrados.cargarImagenDePlantilla(m.ctx(), {
      id: id(),
      clase: "FIRMA",
      bytes: png("cerrado"),
    });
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
    await dueno.query(antes);
    await dueno.query(reversion);
    const quedan = await dueno.query<{ t: string | null; piso: string }>(
      "select to_regclass('public.plantilla_de_presupuesto')::text as t, (select count(*) from piso_de_plataforma where accion = 'presupuestos.configurar_documento')::text as piso",
    );
    await dueno.query("rollback");
    expect(quedan.rows[0]).toEqual({ t: null, piso: "0" });
  });
});
