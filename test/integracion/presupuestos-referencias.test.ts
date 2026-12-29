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
} from "../../src/modulos/presupuestos/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { crearCliente } from "./presupuestos-apoyo";
import { ABIERTO, CERRADO, crearEntorno } from "./presupuestos-casos-apoyo";
import {
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";

/**
 * La orden de compra y el expediente de un presupuesto (0225) con una base real y el almacén falso: archivo, confirmación o quitado; sin depender de la firma; una sola fila ante la repetición y la
 * concurrencia; lo que la base no deja; quién puede y el aislamiento. Previene: dos registros de un doble clic, dos personas que se pisan, un archivo de otra empresa y un historial que se pierde.
 * Datos inventados.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
/** Un PDF de mentira: su comienzo y un relleno único. */
const pdf = (marca: string): Uint8Array => new Uint8Array(Buffer.from(`%PDF-1.7 ${marca}`));

describe.skipIf(base === null)("presupuestos: orden de compra y expediente", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntorno>;
  let dueno: pg.Client;
  let almacen: AlmacenFalso;
  let casos: ReturnType<typeof crearCasosDeUsoDePresupuestos>;
  let consultas: ReturnType<typeof crearConsultasDePresupuestos>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let cliente: string;
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntorno(propia.base, (tx) => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria) return Promise.reject(new Error("falla de la auditoría"));
          return tx.auditoria.registrar(e);
        },
      },
    }));
    almacen = crearAlmacenFalso();
    const dependencias = { transacciones: entorno, reglas: ABIERTO, almacen };
    casos = crearCasosDeUsoDePresupuestos(dependencias);
    consultas = crearConsultasDePresupuestos(dependencias);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    otra = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    cliente = await crearCliente(dueno, m);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const crear = async () =>
    valor(
      await casos.crearPresupuesto(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        contenido: {
          parteId: cliente,
          modoDePrecio: "IVA_INCLUIDO",
          validezHasta: "2027-01-31",
          titulo: "Presupuesto de prueba",
          subtitulo: null,
          destinatario: null,
          servicioDesde: null,
          servicioHasta: null,
          secciones: [
            {
              titulo: "Restaurante",
              descripcion: null,
              renglones: [
                {
                  fecha: null,
                  descripcion: "Almuerzo",
                  cantidad: "1",
                  precioUnitario: "100",
                  descuento: null,
                  alicuota: "21",
                  unidad: null,
                  codigo: null,
                },
              ],
            },
          ],
        },
      }),
    ).presupuesto;
  type Cambios = Partial<{
    id: string;
    clase: string;
    situacion: string;
    versionEsperada: number;
    bytes: Uint8Array;
  }>;
  const pedido = (presupuestoId: string, cambios: Cambios = {}) => ({
    id: id(),
    presupuestoId,
    clase: "ORDEN_DE_COMPRA",
    situacion: "ARCHIVO",
    versionEsperada: 0,
    bytes: pdf("uno"),
    ...cambios,
  });
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const filas = (presupuestoId: string) =>
    contar("select count(*) as n from referencia_de_presupuesto where presupuesto_id = $1", [
      presupuestoId,
    ]);
  const auditorias = () =>
    contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'PRESUPUESTO_REFERENCIA_REGISTRADA'",
      [m.empresa],
    );
  const ver = async (presupuestoId: string) =>
    valor(await consultas.verReferenciasDePresupuesto(m.ctx(), { presupuestoId }));

  it("cargar dos veces el mismo archivo, también a la vez, deja una fila, un objeto y una auditoría", async () => {
    const p = await crear();
    const antes = await auditorias();
    const uno = pedido(p.id);
    const [a, b] = await Promise.all([
      casos.registrarReferenciaDePresupuesto(m.ctx(), uno),
      casos.registrarReferenciaDePresupuesto(m.ctx(), uno),
    ]);
    expect([valor(a).yaEstaba, valor(b).yaEstaba].sort()).toEqual([false, true]);
    // Otro intento con lo mismo que ya rige (otro id, versión vieja): no escribe.
    const otroIntento = pedido(p.id);
    expect(valor(await casos.registrarReferenciaDePresupuesto(m.ctx(), otroIntento)).yaEstaba).toBe(
      true,
    );
    expect([await filas(p.id), await auditorias()]).toEqual([1, antes + 1]);
    expect(almacen.contenido(`archivos/${m.empresa}/${uno.id}`)).toEqual(uno.bytes);
    // El mismo id con otra cosa no se acepta.
    const distinto = { ...uno, bytes: pdf("dos") };
    expect(error(await casos.registrarReferenciaDePresupuesto(m.ctx(), distinto))).toBe(
      "CLAVE_REUTILIZADA",
    );
  });

  it("confirmar, adjuntar y quitar dejan historial; cada clase lleva su cadena; se baja la que rige", async () => {
    const p = await crear();
    const registrar = async (cambios: Cambios) =>
      valor(await casos.registrarReferenciaDePresupuesto(m.ctx(), pedido(p.id, cambios)));
    await registrar({ situacion: "CONFIRMADA" });
    await registrar({ versionEsperada: 1 });
    await registrar({ clase: "EXPEDIENTE", bytes: pdf("expediente") });
    const conArchivo = await ver(p.id);
    expect(conArchivo.ordenDeCompra).toMatchObject({ numero: 2, situacion: "ARCHIVO" });
    expect(conArchivo.expediente).toMatchObject({ numero: 1, situacion: "ARCHIVO" });
    const enlace = valor(
      await consultas.obtenerArchivoDeReferencia(m.ctx(), {
        presupuestoId: p.id,
        clase: "ORDEN_DE_COMPRA",
      }),
    ).enlace;
    expect(enlace).toContain(conArchivo.ordenDeCompra!.id);
    await registrar({ situacion: "SIN_CARGAR", versionEsperada: 2 });
    // Quitar otra vez no agrega nada.
    expect((await registrar({ situacion: "SIN_CARGAR", versionEsperada: 2 })).yaEstaba).toBe(true);
    expect((await ver(p.id)).ordenDeCompra).toMatchObject({ numero: 3, situacion: "SIN_CARGAR" });
    expect(await filas(p.id)).toBe(4);
    expect(
      error(
        await consultas.obtenerArchivoDeReferencia(m.ctx(), {
          presupuestoId: p.id,
          clase: "ORDEN_DE_COMPRA",
        }),
      ),
    ).toBe("PRESUPUESTO_NO_ENCONTRADO");
    // Quitar lo que nunca se cargó no escribe.
    const vacio = await crear();
    const nada = valor(
      await casos.registrarReferenciaDePresupuesto(
        m.ctx(),
        pedido(vacio.id, { situacion: "SIN_CARGAR" }),
      ),
    );
    expect(nada).toEqual({ referencia: null, yaEstaba: true });
  });

  it("dos cambios distintos sobre lo mismo: entra uno", async () => {
    const p = await crear();
    const resultados = await Promise.all([
      casos.registrarReferenciaDePresupuesto(m.ctx(), pedido(p.id, { situacion: "CONFIRMADA" })),
      casos.registrarReferenciaDePresupuesto(m.ctx(), pedido(p.id, { bytes: pdf("otro") })),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.map(error).filter((e) => e !== null)).toEqual(["VERSION_DESACTUALIZADA"]);
    expect(await filas(p.id)).toBe(1);
  });

  it("se carga sin firmar (borrador); en un anulado no, y ahí no queda ni el archivo", async () => {
    const p = await crear();
    expect(p.estado).toBe("BORRADOR");
    valor(await casos.registrarReferenciaDePresupuesto(m.ctx(), pedido(p.id)));
    valor(
      await casos.anularPresupuesto(m.ctx(), {
        presupuestoId: p.id,
        versionEsperada: p.version,
        motivo: "No va",
      }),
    );
    const objetos = almacen.claves().length;
    const tarde = pedido(p.id, { versionEsperada: 1, bytes: pdf("tarde") });
    expect(error(await casos.registrarReferenciaDePresupuesto(m.ctx(), tarde))).toBe(
      "ESTADO_NO_LO_PERMITE",
    );
    expect([await filas(p.id), almacen.claves().length]).toEqual([1, objetos]);
  });

  it("no guarda nada si no es un PDF o una imagen, si el almacén falla o si falla la auditoría", async () => {
    const p = await crear();
    const registrar = (cambios: Cambios) =>
      casos.registrarReferenciaDePresupuesto(m.ctx(), pedido(p.id, cambios));
    expect(error(await registrar({ bytes: new TextEncoder().encode("<html>") }))).toBe(
      "ARCHIVO_INVALIDO",
    );
    expect(error(await registrar({ clase: "LOGO" }))).toBe("IDENTIFICADOR_INVALIDO");
    almacen.fallarLasProximas(1);
    expect(error(await registrar({}))).toBe("ALMACEN_NO_DISPONIBLE");
    fallos.auditoria = true;
    await expect(registrar({})).rejects.toThrow("auditoría");
    fallos.auditoria = false;
    expect(await filas(p.id)).toBe(0);
    expect(valor(await registrar({})).yaEstaba).toBe(false);
  });

  // DEC-PAN-145: «si falla el almacén de archivos, el presupuesto se guarda igual sin el adjunto».
  it("sin almacén de archivos el presupuesto se guarda igual; solo el adjunto no entra, y no queda nada a medias", async () => {
    const sinAlmacen = crearCasosDeUsoDePresupuestos({ transacciones: entorno, reglas: ABIERTO });
    const { presupuesto: p } = valor(
      await sinAlmacen.crearPresupuesto(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        contenido: {
          parteId: cliente,
          modoDePrecio: "IVA_INCLUIDO",
          validezHasta: "2027-01-31",
          titulo: "Sin almacén",
          subtitulo: null,
          destinatario: null,
          servicioDesde: null,
          servicioHasta: null,
          secciones: [
            {
              titulo: "Restaurante",
              descripcion: null,
              renglones: [
                {
                  fecha: null,
                  descripcion: "Almuerzo",
                  cantidad: "1",
                  precioUnitario: "100",
                  descuento: null,
                  alicuota: "21",
                  unidad: null,
                  codigo: null,
                },
              ],
            },
          ],
        },
      }),
    );
    const adjunto = await sinAlmacen.registrarReferenciaDePresupuesto(m.ctx(), {
      id: id(),
      presupuestoId: p.id,
      clase: "ORDEN_DE_COMPRA",
      situacion: "ARCHIVO",
      versionEsperada: 0,
      bytes: pdf("sin almacén"),
    });
    expect(error(adjunto)).toBe("ALMACEN_NO_DISPONIBLE");
    expect(await filas(p.id)).toBe(0);
    const guardado = await dueno.query<{ titulo: string; version: number }>(
      "select titulo, version from presupuesto where empresa_id = $1 and id = $2",
      [m.empresa, p.id],
    );
    expect(guardado.rows).toEqual([{ titulo: "Sin almacén", version: p.version }]);
  });

  it("quién puede: el operador no, con el módulo cerrado nadie y otra empresa no lo ve ni lo baja", async () => {
    const p = await crear();
    valor(await casos.registrarReferenciaDePresupuesto(m.ctx(), pedido(p.id)));
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    const objetos = almacen.claves().length;
    const nuevo = pedido(p.id, { versionEsperada: 1, bytes: pdf("ajeno") });
    expect(error(await casos.registrarReferenciaDePresupuesto(operador(), nuevo))).toBe(
      "SIN_PERMISO",
    );
    expect(
      error(await consultas.verReferenciasDePresupuesto(operador(), { presupuestoId: p.id })),
    ).toBe("SIN_PERMISO");
    const cerrados = crearCasosDeUsoDePresupuestos({
      transacciones: entorno,
      reglas: CERRADO,
      almacen,
    });
    expect(error(await cerrados.registrarReferenciaDePresupuesto(m.ctx(), nuevo))).toBe(
      "MODULO_EN_DESARROLLO",
    );
    expect(error(await casos.registrarReferenciaDePresupuesto(otra.ctx(), nuevo))).toBe(
      "PRESUPUESTO_NO_ENCONTRADO",
    );
    for (const clase of ["ORDEN_DE_COMPRA", "EXPEDIENTE"]) {
      expect(
        error(
          await consultas.obtenerArchivoDeReferencia(otra.ctx(), { presupuestoId: p.id, clase }),
        ),
      ).toBe("PRESUPUESTO_NO_ENCONTRADO");
    }
    expect(almacen.claves()).toHaveLength(objetos);
  });

  it("lo registrado no se cambia ni se borra, y la reversión frena con datos y vuelve sin ellos", async () => {
    await expect(dueno.query("update referencia_de_presupuesto set numero = 9")).rejects.toThrow();
    await expect(dueno.query("delete from referencia_de_presupuesto")).rejects.toThrow();
    const carpeta = join(CARPETA_DE_MIGRACIONES, "reversiones");
    const archivo = readdirSync(carpeta).find((a) => a.endsWith("_referencia_de_presupuesto.sql"));
    const reversion = await readFile(join(carpeta, archivo as string), "utf8");
    await dueno.query("begin");
    await expect(dueno.query(reversion)).rejects.toThrow(/no se revierte/);
    await dueno.query("rollback");
    await dueno.query("begin");
    await dueno.query("set local session_replication_role = replica");
    await dueno.query("delete from referencia_de_presupuesto");
    await dueno.query("set local session_replication_role = origin");
    await dueno.query(reversion);
    const quedan = await dueno.query<{ t: string | null }>(
      "select to_regclass('public.referencia_de_presupuesto')::text as t",
    );
    await dueno.query("rollback");
    expect(quedan.rows[0]?.t).toBeNull();
  });
});
