import { createHash, randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearAlmacenFalso, type AlmacenFalso } from "../../src/adaptadores/r2/almacen-falso";
import { armarPdfDePresupuesto } from "../../src/composicion/pdf-de-presupuesto-web";
import {
  crearCasosDeUsoDePresupuestos,
  crearConsultasDePresupuestos,
  type DocumentoDePresupuesto,
  type EntradaDeContenido,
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
 * Firmar y marcar como enviado (0224) con una base real, el almacén falso y el PDF real: una sola emisión ante la repetición y la concurrencia, todo o nada, lo que la base no deja, quién puede,
 * el aislamiento y la descarga. Previene: dos PDF distintos para el mismo presupuesto, un «enviado» sin su PDF, un PDF de una versión que ya cambió, y que otra empresa lo baje. Datos inventados.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

/** Un PNG real de 1x1 (la librería de PDF lo tiene que poder leer). */
const PNG = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
);

describe.skipIf(base === null)("presupuestos: firmar y el PDF", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntorno>;
  let dueno: pg.Client;
  let almacen: AlmacenFalso;
  let casos: ReturnType<typeof crearCasosDeUsoDePresupuestos>;
  let consultas: ReturnType<typeof crearConsultasDePresupuestos>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let sinPlantilla: MundoDeReservas;
  let sinFiscales: MundoDeReservas;
  const fallos = { auditoria: false };
  /** Se corre mientras se dibuja el PDF: ahí otra persona puede cambiar algo. */
  let mientrasSeDibuja: (() => Promise<unknown>) | null = null;

  const armarPdf = async (d: DocumentoDePresupuesto) => {
    const antes = mientrasSeDibuja;
    mientrasSeDibuja = null;
    await antes?.();
    return armarPdfDePresupuesto(d);
  };

  const contenido = (cliente: string, titulo = "Presupuesto de prueba"): EntradaDeContenido => ({
    parteId: cliente,
    modoDePrecio: "IVA_INCLUIDO",
    validezHasta: "2027-01-31",
    titulo,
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
            cantidad: "2",
            precioUnitario: "100",
            descuento: null,
            alicuota: "21",
            unidad: null,
            codigo: null,
          },
        ],
      },
    ],
  });
  const clientes = new Map<MundoDeReservas, string>();

  const configurar = async (mundo: MundoDeReservas, cargo = "Gerencia") => {
    const firmaId = valor(
      await casos.cargarImagenDePlantilla(mundo.ctx(), { id: id(), bytes: PNG }),
    ).imagenId;
    const vigente = valor(await consultas.verPlantillaDePresupuesto(mundo.ctx()));
    return valor(
      await casos.guardarPlantillaDePresupuesto(mundo.ctx(), {
        id: id(),
        versionEsperada: vigente?.plantilla.version ?? 0,
        datos: {
          banco: "",
          tipoDeCuenta: "",
          cbu: "0000123200000000456780",
          alias: "",
          firmante: "Persona de Prueba",
          cargo,
          titular: "",
        },
        firmaId,
      }),
    ).plantilla;
  };

  /** Datos fiscales CONFIRMADOS del emisor principal, con su domicilio (todo inventado). `numero` sube con cada versión. */
  const confirmarFiscales = async (mundo: MundoDeReservas, razonSocial: string, numero = 1) => {
    const emisor = (
      await dueno.query<{ id: string }>(
        "select id from emisor where empresa_id = $1 and es_principal",
        [mundo.empresa],
      )
    ).rows[0]!.id;
    const domicilio = id();
    await dueno.query(
      "insert into domicilio (id, empresa_id, calle, numero, localidad, provincia) select $1, $2, 'Calle Falsa', '123', 'Localidad', codigo from provincia order by codigo limit 1",
      [domicilio, mundo.empresa],
    );
    const version = id();
    const desde = new Date(Date.UTC(2026, 0, numero));
    await dueno.query(
      `insert into datos_fiscales (id, empresa_id, emisor_id, razon_social, condicion_iva, domicilio_fiscal_id, inicio_actividades, iibb_numero, iibb_condicion, creado_por)
       values ($1, $2, $3, $4, 'RESPONSABLE_INSCRIPTO', $5, '2020-01-01', '901-123456-7', 'LOCAL', $6)`,
      [version, mundo.empresa, emisor, razonSocial, domicilio, mundo.persona],
    );
    await dueno.query(
      `update datos_fiscales set estado = 'CONFIRMADA', numero = $3, vigente_desde = $4, confirmada_en = $4, confirmada_por = $2, motivo = 'alta' where id = $1`,
      [version, mundo.persona, numero, desde],
    );
  };

  const crear = async (mundo: MundoDeReservas = m) =>
    valor(
      await casos.crearPresupuesto(mundo.ctx(), {
        id: id(),
        sucursalId: mundo.sucursal,
        contenido: contenido(clientes.get(mundo) as string),
      }),
    ).presupuesto;
  const firma = (p: { id: string; version: number }) => ({
    presupuestoId: p.id,
    versionEsperada: p.version,
    emisionId: id(),
  });
  const pdfDe = async (p: { id: string }, mundo: MundoDeReservas = m) =>
    consultas.obtenerPdfDePresupuesto(mundo.ctx(), { presupuestoId: p.id });
  const contar = async (texto: string, parametros: unknown[]) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const emisiones = (presupuestoId: string) =>
    contar("select count(*) as n from emision_de_presupuesto where presupuesto_id = $1", [
      presupuestoId,
    ]);
  const envios = (presupuestoId: string) =>
    contar(
      "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = 'PRESUPUESTO_ENVIADO'",
      [presupuestoId],
    );
  const estado = async (presupuestoId: string) =>
    (
      await dueno.query<{ estado: string }>("select estado from presupuesto where id = $1", [
        presupuestoId,
      ])
    ).rows[0]?.estado;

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
    const dependencias = { transacciones: entorno, reglas: ABIERTO, almacen, armarPdf };
    casos = crearCasosDeUsoDePresupuestos(dependencias);
    consultas = crearConsultasDePresupuestos(dependencias);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    for (const nombre of ["m", "otra", "sinPlantilla", "sinFiscales"] as const) {
      const mundo = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
      clientes.set(mundo, await crearCliente(dueno, mundo));
      if (nombre === "m") m = mundo;
      else if (nombre === "otra") otra = mundo;
      else if (nombre === "sinPlantilla") sinPlantilla = mundo;
      else sinFiscales = mundo;
    }
    await configurar(m);
    await configurar(otra);
    await configurar(sinFiscales);
    for (const mundo of [m, otra, sinPlantilla])
      await confirmarFiscales(mundo, "Hostería de Prueba SRL");
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  it("firmar dos veces, también a la vez, deja una sola emisión, un solo envío y una sola auditoría", async () => {
    const p = await crear();
    const [uno, dos] = await Promise.all([
      casos.firmarPresupuesto(m.ctx(), firma(p)),
      casos.firmarPresupuesto(m.ctx(), firma(p)),
    ]);
    expect([valor(uno).yaEstaba, valor(dos).yaEstaba].sort()).toEqual([false, true]);
    const tres = valor(await casos.firmarPresupuesto(m.ctx(), firma(p)));
    expect(tres).toMatchObject({ yaEstaba: true, presupuesto: { estado: "ENVIADO" } });
    expect([await emisiones(p.id), await envios(p.id), await estado(p.id)]).toEqual([
      1,
      1,
      "ENVIADO",
    ]);
  });

  it("guarda el PDF una vez: la huella registrada es la de lo que se baja, y cambiar la plantilla no lo altera", async () => {
    const p = await crear();
    valor(await casos.firmarPresupuesto(m.ctx(), firma(p)));
    const fila = (
      await dueno.query<{ clave_del_objeto: string; huella_sha256: string; tamano: number }>(
        "select clave_del_objeto, huella_sha256, tamano_en_bytes as tamano from emision_de_presupuesto where presupuesto_id = $1",
        [p.id],
      )
    ).rows[0]!;
    const guardado = almacen.contenido(fila.clave_del_objeto)!;
    expect(fila.clave_del_objeto.startsWith(`archivos/${m.empresa}/`)).toBe(true);
    expect(createHash("sha256").update(guardado).digest("hex")).toBe(fila.huella_sha256);
    expect(guardado.length).toBe(fila.tamano);
    expect(new TextDecoder().decode(guardado.slice(0, 5))).toBe("%PDF-");
    await configurar(m, "Administración");
    expect(almacen.contenido(fila.clave_del_objeto)).toEqual(guardado);
    const bajada = valor(await pdfDe(p));
    expect(bajada).toMatchObject({ tipo: "EMITIDO", numero: p.numero });
    expect(bajada.tipo === "EMITIDO" && bajada.enlace).toContain(
      fila.clave_del_objeto.split("/").at(-1),
    );
  });

  it("lo impreso queda copiado en la emisión como estaba: cambiar después los datos fiscales o el contacto no lo toca", async () => {
    await dueno.query("update sucursal set telefono = '0000 111111' where id = $1", [m.sucursal]);
    const p = await crear();
    valor(await casos.firmarPresupuesto(m.ctx(), firma(p)));
    const copiado = async () =>
      (
        await dueno.query(
          "select razon_social, cuit, domicilio, telefono from emision_de_presupuesto where presupuesto_id = $1",
          [p.id],
        )
      ).rows[0] as Record<string, string>;
    const antes = await copiado();
    expect(antes).toMatchObject({
      razon_social: "Hostería de Prueba SRL",
      telefono: "0000 111111",
    });
    expect(antes["domicilio"]).toContain("Calle Falsa 123, Localidad");
    expect(antes["cuit"]).toMatch(/^[0-9]{11}$/);
    await confirmarFiscales(m, "Otra Razón SA", 2);
    await dueno.query("update sucursal set telefono = null where id = $1", [m.sucursal]);
    expect(await copiado()).toEqual(antes);
  });

  it("sin datos fiscales confirmados no se firma; el borrador se ve igual", async () => {
    const p = await crear(sinFiscales);
    expect(error(await casos.firmarPresupuesto(sinFiscales.ctx(), firma(p)))).toBe(
      "FALTAN_DATOS_FISCALES",
    );
    expect([await estado(p.id), await emisiones(p.id)]).toEqual(["BORRADOR", 0]);
    expect(valor(await pdfDe(p, sinFiscales)).tipo).toBe("BORRADOR");
  });

  it("firmar y aceptar sin firma a la vez: pasa uno solo, nunca quedan las dos cosas", async () => {
    const p = await crear();
    const [firmado, aceptado] = await Promise.all([
      casos.firmarPresupuesto(m.ctx(), firma(p)),
      casos.registrarRespuesta(m.ctx(), {
        presupuestoId: p.id,
        versionEsperada: p.version,
        respuesta: "ACEPTADO",
        motivo: null,
        confirmaVencido: false,
      }),
    ]);
    expect([firmado.ok, aceptado.ok].filter(Boolean)).toHaveLength(1);
    expect([await estado(p.id), await emisiones(p.id)]).toEqual(
      firmado.ok ? ["ENVIADO", 1] : ["ACEPTADO", 0],
    );
  });

  it("el borrador se ve al pedirlo y no se guarda ni cambia nada", async () => {
    const p = await crear();
    const objetos = almacen.claves().length;
    const r = valor(await pdfDe(p));
    expect(r.tipo === "BORRADOR" && new TextDecoder().decode(r.bytes.slice(0, 5))).toBe("%PDF-");
    expect([almacen.claves().length, await emisiones(p.id), await estado(p.id)]).toEqual([
      objetos,
      0,
      "BORRADOR",
    ]);
  });

  it("si mientras se dibuja editan el presupuesto o cambian la plantilla, no se envía y no queda nada a medias", async () => {
    const editado = await crear();
    mientrasSeDibuja = async () =>
      valor(
        await casos.editarPresupuesto(m.ctx(), {
          presupuestoId: editado.id,
          versionEsperada: editado.version,
          contenido: contenido(clientes.get(m) as string, "Cambiado"),
        }),
      );
    expect(error(await casos.firmarPresupuesto(m.ctx(), firma(editado)))).toBe(
      "VERSION_DESACTUALIZADA",
    );
    const conOtrosDatos = await crear();
    mientrasSeDibuja = () => confirmarFiscales(m, "Cambiada en el medio SA", 3);
    expect(error(await casos.firmarPresupuesto(m.ctx(), firma(conOtrosDatos)))).toBe(
      "VERSION_DESACTUALIZADA",
    );
    const conOtra = await crear();
    mientrasSeDibuja = () => configurar(m, "Dirección");
    expect(error(await casos.firmarPresupuesto(m.ctx(), firma(conOtra)))).toBe(
      "VERSION_DESACTUALIZADA",
    );
    const anulado = await crear();
    mientrasSeDibuja = async () =>
      valor(
        await casos.anularPresupuesto(m.ctx(), {
          presupuestoId: anulado.id,
          versionEsperada: anulado.version,
          motivo: "No va",
        }),
      );
    expect(error(await casos.firmarPresupuesto(m.ctx(), firma(anulado)))).toBe(
      "VERSION_DESACTUALIZADA",
    );
    for (const p of [editado, conOtrosDatos, conOtra, anulado]) {
      expect([await emisiones(p.id), await envios(p.id)]).toEqual([0, 0]);
    }
    expect([await estado(editado.id), await estado(anulado.id)]).toEqual(["BORRADOR", "ANULADO"]);
  });

  it("si falla la auditoría, el almacén o falta la plantilla, sigue en borrador y sin emisión", async () => {
    const p = await crear();
    fallos.auditoria = true;
    await expect(casos.firmarPresupuesto(m.ctx(), firma(p))).rejects.toThrow("auditoría");
    fallos.auditoria = false;
    almacen.fallarLasProximas(1);
    expect(error(await casos.firmarPresupuesto(m.ctx(), firma(p)))).toBe("ALMACEN_NO_DISPONIBLE");
    const sin = crearCasosDeUsoDePresupuestos({ transacciones: entorno, reglas: ABIERTO });
    expect(error(await sin.firmarPresupuesto(m.ctx(), firma(p)))).toBe("ALMACEN_NO_DISPONIBLE");
    expect([await estado(p.id), await emisiones(p.id)]).toEqual(["BORRADOR", 0]);
    const suyo = await crear(sinPlantilla);
    expect(error(await casos.firmarPresupuesto(sinPlantilla.ctx(), firma(suyo)))).toBe(
      "FALTA_PLANTILLA",
    );
    // Reintentar después de los fallos anda.
    expect(valor(await casos.firmarPresupuesto(m.ctx(), firma(p))).yaEstaba).toBe(false);
  });

  it("quién puede: el administrador firma, el operador no, con el módulo cerrado nadie y otra empresa no lo ve ni lo baja", async () => {
    const p = await crear();
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    expect(error(await casos.firmarPresupuesto(operador(), firma(p)))).toBe("SIN_PERMISO");
    expect(
      error(await consultas.obtenerPdfDePresupuesto(operador(), { presupuestoId: p.id })),
    ).toBe("SIN_PERMISO");
    const cerrados = crearCasosDeUsoDePresupuestos({
      transacciones: entorno,
      reglas: CERRADO,
      almacen,
      armarPdf,
    });
    expect(error(await cerrados.firmarPresupuesto(m.ctx(), firma(p)))).toBe("MODULO_EN_DESARROLLO");
    expect(error(await casos.firmarPresupuesto(otra.ctx(), firma(p)))).toBe(
      "PRESUPUESTO_NO_ENCONTRADO",
    );
    const administrador = await sumarPersonaDeReservas(dueno, m, "ADMINISTRADOR");
    valor(await casos.firmarPresupuesto(administrador(), firma(p)));
    expect(error(await pdfDe(p, otra))).toBe("PRESUPUESTO_NO_ENCONTRADO");
  });

  it("la base no deja enviar sin PDF, ni un PDF sin envío, ni cambiar o borrar una emisión", async () => {
    const p = await crear();
    const persona = (
      await dueno.query<{ creado_por: string }>(
        "select creado_por from presupuesto where id = $1",
        [p.id],
      )
    ).rows[0]?.creado_por as string;
    await expect(
      dueno.query(
        "update presupuesto set estado = 'ENVIADO', version = version + 1, enviado_por = $2, enviado_en = now() where id = $1",
        [p.id, persona],
      ),
    ).rejects.toThrow();
    const firmado = await crear();
    valor(await casos.firmarPresupuesto(m.ctx(), firma(firmado)));
    await expect(
      dueno.query("update emision_de_presupuesto set tamano_en_bytes = 1"),
    ).rejects.toThrow();
    await expect(dueno.query("delete from emision_de_presupuesto")).rejects.toThrow();
  });

  it("la reversión frena con documentos firmados y sin ellos vuelve como estaba", async () => {
    const carpeta = join(CARPETA_DE_MIGRACIONES, "reversiones");
    const archivo = readdirSync(carpeta).find((a) => a.endsWith("_emision_de_presupuesto.sql"));
    const reversion = await readFile(join(carpeta, archivo as string), "utf8");
    await dueno.query("begin");
    await expect(dueno.query(reversion)).rejects.toThrow(/no se revierte/);
    await dueno.query("rollback");
    await dueno.query("begin");
    await dueno.query("set local session_replication_role = replica");
    await dueno.query("delete from emision_de_presupuesto");
    await dueno.query("set local session_replication_role = origin");
    await dueno.query(reversion);
    const quedan = await dueno.query<{ t: string | null }>(
      "select to_regclass('public.emision_de_presupuesto')::text as t",
    );
    await dueno.query("rollback");
    expect(quedan.rows[0]?.t).toBeNull();
  });
});
