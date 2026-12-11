import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { FilaDeComprobanteImportado } from "../../src/modulos/venta_sin_emision/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type MundoDeVentaSinEmision,
  type TxDeVentaSinEmisionDePrueba,
} from "./venta-sin-emision-casos-apoyo";

/**
 * Importar comprobantes de ARCA (CVC-7b; brief PR-CVC-7 §8) con una base real: la vista previa agrupa por punto de la UNA sucursal en la que trabaja la persona (otra sucursal, punto no registrado e inactivo no se importan ni se
 * cuentan), subir el mismo archivo devuelve la misma importación, confirmar es UN lote por punto con la clave primaria como idempotencia (repetir y dos a la vez dejan uno), un archivo distinto del visto se rechaza sin escribir,
 * un lote es todo o nada, la Factura T entra como cualquier tipo (DEC-CVC-053), el operador no importa y otra empresa no ve nada, y la auditoría no lleva documentos ni nombres.
 * Previene: un archivo importado dos veces que duplica comprobantes, un lote a medias, datos de otra sucursal o empresa en la vista previa, una T rechazada por juzgar la condición de la empresa y un cliente en la auditoría.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const HOY = hoyDeNegocio();
const sha = (): string => createHash("sha256").update(randomUUID()).digest("hex");
const DOCUMENTO = "20123456786";
const NOMBRE = "Cliente de Prueba 001";

describe.skipIf(base === null)("venta sin emisión: importación de comprobantes de ARCA", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let ctxOperador: () => ReturnType<MundoDeVentaSinEmision["ctx"]>;
  let sucursalNorte: string;
  const puntos: Record<number, string> = {};
  let numero = 5000;
  let filaDeOrigen = 2;
  const fallos = { auditoriaDesde: Number.POSITIVE_INFINITY, auditorias: 0 };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8, (tx): TxDeVentaSinEmisionDePrueba => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          fallos.auditorias += 1;
          if (fallos.auditorias >= fallos.auditoriaDesde) {
            return Promise.reject(new Error("falla de la auditoría"));
          }
          return tx.auditoria.registrar(e);
        },
      },
    }));
    casos = armarCasosDeVentaSinEmision(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otra = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    ctxOperador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
    sucursalNorte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    puntos[3] = await nuevoPunto(m, m.sucursal, 3);
    puntos[4] = await nuevoPunto(m, m.sucursal, 4);
    puntos[5] = await nuevoPunto(m, sucursalNorte, 5);
    puntos[6] = await nuevoPunto(m, m.sucursal, 6);
    valor(
      await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
        puntoId: puntos[6] as string,
        versionEsperada: 1,
      }),
    );
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const auditorias = (accion: string) =>
    contar("select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2", [
      m.empresa,
      accion,
    ]);
  const comprobantes = (importacion: string) =>
    contar(
      "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1 and importacion_id = $2",
      [m.empresa, importacion],
    );
  const lotes = (importacion: string) =>
    contar(
      "select count(*) as n from lote_de_importacion where empresa_id = $1 and importacion_id = $2",
      [m.empresa, importacion],
    );

  async function nuevoPunto(
    mundo: MundoDeVentaSinEmision,
    sucursal: string,
    n: number,
  ): Promise<string> {
    const r = await casos.altaDePuntoDeVentaExterno(mundo.ctx(), {
      clave: randomUUID(),
      emisorId: mundo.emisor,
      sucursalId: sucursal,
      numero: n,
      numerosIniciales: [],
    });
    return valor(r).punto.id;
  }

  /** Una factura A de $ 1.210,00 (neto 1.000,00 + IVA 210,00 que cierra) tal como la lee el importador; `parcial` pisa lo que se quiera. */
  const fila = (parcial: Partial<FilaDeComprobanteImportado> = {}): FilaDeComprobanteImportado => ({
    filaDeOrigen: filaDeOrigen++,
    puntoDeVenta: 3,
    tipo: "FACTURA_A",
    numero: numero++,
    fecha: HOY,
    receptor: { codigoDeTipoDeDocumento: 80, numero: DOCUMENTO },
    denominacion: NOMBRE,
    cae: "74123456789012",
    importesPorAlicuota: [
      {
        alicuota: "21",
        netoEnCentavos: 100000n,
        ivaDeArcaEnCentavos: 21000n,
        ivaCalculadoEnCentavos: 21000n,
      },
    ],
    netoGravadoTotalEnCentavos: 100000n,
    noGravadoEnCentavos: 0n,
    exentoEnCentavos: 0n,
    otrosTributosEnCentavos: 0n,
    ivaTotalDeArcaEnCentavos: 21000n,
    ivaTotalCalculadoEnCentavos: 21000n,
    totalEnCentavos: 121000n,
    reintegro: null,
    soloConElTotal: false,
    diferencias: {
      cierreContraElTotal: 0n,
      ivaDeArcaContraElCalculado: 0n,
      netoPorAlicuotaContraElTotal: 0n,
      ivaPorAlicuotaContraElTotal: 0n,
    },
    conAlarma: false,
    ...parcial,
  });
  const previsualizar = (
    archivo: string,
    filas: readonly FilaDeComprobanteImportado[],
    ctx = m.ctx(),
    sucursalElegida: string | null = m.sucursal,
  ) =>
    casos.previsualizarImportacion(ctx, {
      sucursalElegida,
      sha256: archivo,
      filas,
      filasConProblemas: [],
    });
  const confirmar = (
    importacionId: string,
    archivo: string,
    puntoDeVenta: number,
    filas: readonly FilaDeComprobanteImportado[],
    ctx = m.ctx(),
  ) =>
    casos.confirmarUnLoteDeImportacion(ctx, {
      sucursalElegida: m.sucursal,
      importacionId,
      sha256: archivo,
      puntoDeVenta,
      filas,
    });

  it("la vista previa agrupa por punto de la sucursal; otra sucursal, no registrado e inactivo no se cuentan ni se importan", async () => {
    const archivo = sha();
    const filas = [
      fila(),
      fila(),
      fila({ puntoDeVenta: 4 }),
      fila({ puntoDeVenta: 5 }),
      fila({ puntoDeVenta: 6 }),
      fila({ puntoDeVenta: 99 }),
      fila({ tipo: "FACTURA_C" }),
    ];
    const r = valor(await previsualizar(archivo, filas));
    const por = (n: number) => r.grupos.find((g) => g.puntoDeVenta === n);
    // Lo que ARCA emitió existe: una C en una empresa que hoy emite A y B no se juzga, entra (DEC-CVC-053).
    expect(por(3)).toMatchObject({
      estado: "DE_LA_SUCURSAL",
      nuevas: 3,
      yaCargadas: 0,
      filasDelArchivo: 3,
      conProblemas: [],
    });
    expect(por(4)).toMatchObject({ estado: "DE_LA_SUCURSAL", nuevas: 1 });
    expect(por(5)).toMatchObject({
      estado: "DE_OTRA_SUCURSAL",
      nuevas: 0,
      yaCargadas: 0,
      filasDelArchivo: 1,
    });
    expect(por(6)).toMatchObject({ estado: "INACTIVO", nuevas: 0 });
    expect(por(99)).toMatchObject({ estado: "NO_REGISTRADO", nuevas: 0 });
    // La vista previa no escribe comprobantes ni lotes.
    expect(await comprobantes(r.importacionId)).toBe(0);
    expect(await lotes(r.importacionId)).toBe(0);
  });

  it("subir dos veces el mismo archivo devuelve la misma importación y una sola auditoría", async () => {
    const archivo = sha();
    const filas = [fila()];
    const antes = await auditorias("IMPORTACION_DE_COMPROBANTES_SUBIDA");
    const una = valor(await previsualizar(archivo, filas));
    const dos = valor(await previsualizar(archivo, filas));
    expect(dos.importacionId).toBe(una.importacionId);
    expect([una.yaExistia, dos.yaExistia]).toEqual([false, true]);
    expect(await auditorias("IMPORTACION_DE_COMPROBANTES_SUBIDA")).toBe(antes + 1);
    expect(
      await contar(
        "select count(*) as n from importacion_de_comprobantes where empresa_id = $1 and sha256 = $2",
        [m.empresa, archivo],
      ),
    ).toBe(1);
  });

  it("dos subidas a la vez del mismo archivo dejan UNA importación", async () => {
    const archivo = sha();
    const filas = [fila()];
    const [a, b] = await Promise.all([
      previsualizar(archivo, filas),
      previsualizar(archivo, filas),
    ]);
    expect(valor(a).importacionId).toBe(valor(b).importacionId);
    expect(
      await contar(
        "select count(*) as n from importacion_de_comprobantes where empresa_id = $1 and sha256 = $2",
        [m.empresa, archivo],
      ),
    ).toBe(1);
  });

  it("confirmar un lote deja los comprobantes pendientes de completar con lo que informa ARCA y la auditoría sin documentos ni nombres", async () => {
    const archivo = sha();
    const primera = fila();
    const conDiferencia = fila({
      totalEnCentavos: 121011n,
      diferencias: {
        cierreContraElTotal: -11n,
        ivaDeArcaContraElCalculado: 0n,
        netoPorAlicuotaContraElTotal: 0n,
        ivaPorAlicuotaContraElTotal: 0n,
      },
      conAlarma: true,
    });
    const tique = fila({
      tipo: "TIQUE",
      receptor: null,
      denominacion: null,
      cae: null,
      importesPorAlicuota: [],
      netoGravadoTotalEnCentavos: 0n,
      ivaTotalDeArcaEnCentavos: 0n,
      ivaTotalCalculadoEnCentavos: 0n,
      totalEnCentavos: 80000n,
      soloConElTotal: true,
      diferencias: {
        cierreContraElTotal: 0n,
        ivaDeArcaContraElCalculado: 0n,
        netoPorAlicuotaContraElTotal: 0n,
        ivaPorAlicuotaContraElTotal: 0n,
      },
    });
    const filas = [primera, conDiferencia, tique];
    const { importacionId } = valor(await previsualizar(archivo, filas));
    const r = valor(await confirmar(importacionId, archivo, 3, filas));
    expect(r).toMatchObject({ nuevas: 3, yaCargadas: 0, yaEstaba: false });
    const guardadas = (
      await dueno.query<Record<string, unknown>>(
        `select tipo, estado, origen, total::text, neto_gravado::text, iva::text, iva_calculado::text, diferencia_de_cierre::text, diferencia_con_arca, cae, receptor_documento
           from comprobante_de_venta_cargado where empresa_id = $1 and importacion_id = $2 order by fila_de_importacion`,
        [m.empresa, importacionId],
      )
    ).rows;
    expect(guardadas).toEqual([
      expect.objectContaining({
        estado: "PENDIENTE_DE_COMPLETAR",
        origen: "ARCA",
        total: "1210.00",
        neto_gravado: "1000.00",
        iva: "210.00",
        iva_calculado: "210.00",
        diferencia_de_cierre: "0.00",
        diferencia_con_arca: false,
      }),
      expect.objectContaining({
        total: "1210.11",
        diferencia_de_cierre: "-0.11",
        diferencia_con_arca: true,
      }),
      expect.objectContaining({
        tipo: "TIQUE",
        total: "800.00",
        neto_gravado: null,
        iva_calculado: null,
        cae: null,
        receptor_documento: null,
      }),
    ]);
    expect(
      await contar(
        "select count(*) as n from importe_por_alicuota_de_venta_cargada i join comprobante_de_venta_cargado c on c.id = i.comprobante_id where c.importacion_id = $1 and i.iva_calculado is not null",
        [importacionId],
      ),
    ).toBe(2);
    expect(await lotes(importacionId)).toBe(1);
    // La auditoría no lleva el documento ni el nombre del cliente.
    const texto = JSON.stringify(
      (
        await dueno.query(
          "select antes, despues from auditoria_empresa where empresa_id = $1 and accion in ('COMPROBANTE_DE_VENTA_IMPORTADO', 'IMPORTACION_DE_COMPROBANTES_CONFIRMADA', 'IMPORTACION_DE_COMPROBANTES_SUBIDA')",
          [m.empresa],
        )
      ).rows,
    );
    expect(texto.includes(DOCUMENTO)).toBe(false);
    expect(texto.includes(NOMBRE)).toBe(false);
  });

  it("confirmar dos veces el mismo lote deja uno solo: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
    const archivo = sha();
    const filas = [fila(), fila()];
    const { importacionId } = valor(await previsualizar(archivo, filas));
    const primera = valor(await confirmar(importacionId, archivo, 3, filas));
    const auditadas = await auditorias("COMPROBANTE_DE_VENTA_IMPORTADO");
    const confirmadas = await auditorias("IMPORTACION_DE_COMPROBANTES_CONFIRMADA");
    const segunda = valor(await confirmar(importacionId, archivo, 3, filas));
    expect(primera).toMatchObject({ nuevas: 2, yaEstaba: false });
    expect(segunda).toMatchObject({ nuevas: 2, yaCargadas: 0, yaEstaba: true });
    expect(await comprobantes(importacionId)).toBe(2);
    expect(await lotes(importacionId)).toBe(1);
    expect(await auditorias("COMPROBANTE_DE_VENTA_IMPORTADO")).toBe(auditadas);
    expect(await auditorias("IMPORTACION_DE_COMPROBANTES_CONFIRMADA")).toBe(confirmadas);
  });

  it("dos confirmaciones del mismo lote a la vez dejan los comprobantes UNA vez y un solo lote", async () => {
    const archivo = sha();
    const filas = [fila(), fila(), fila()];
    const { importacionId } = valor(await previsualizar(archivo, filas));
    const [a, b] = await Promise.all([
      confirmar(importacionId, archivo, 3, filas),
      confirmar(importacionId, archivo, 3, filas),
    ]);
    // Una de las dos puede perder contra la restricción única o contra el lote: lo que importa es que no duplican.
    const resultados = [a, b].filter((r) => r.ok);
    expect(resultados.length).toBeGreaterThanOrEqual(1);
    expect(await comprobantes(importacionId)).toBe(3);
    expect(await lotes(importacionId)).toBe(1);
  });

  it("dos archivos que se pisan: el segundo ve lo ya cargado y no duplica", async () => {
    const compartida = fila();
    const propia1 = fila();
    const propia2 = fila();
    const a = sha();
    const b = sha();
    const impA = valor(await previsualizar(a, [compartida, propia1])).importacionId;
    const impB = valor(await previsualizar(b, [compartida, propia2])).importacionId;
    valor(await confirmar(impA, a, 3, [compartida, propia1]));
    const vista = valor(await previsualizar(b, [compartida, propia2]));
    expect(vista.grupos.find((g) => g.puntoDeVenta === 3)).toMatchObject({
      nuevas: 1,
      yaCargadas: 1,
    });
    const r = valor(await confirmar(impB, b, 3, [compartida, propia2]));
    expect(r).toMatchObject({ nuevas: 1, yaCargadas: 1 });
    expect(
      await contar(
        "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1 and tipo = 'FACTURA_A' and numero = $2 and estado <> 'ANULADO'",
        [m.empresa, compartida.numero],
      ),
    ).toBe(1);
  });

  it("un archivo distinto del que se vio se rechaza sin escribir; una importación ajena o inexistente no se encuentra", async () => {
    const archivo = sha();
    const filas = [fila()];
    const { importacionId } = valor(await previsualizar(archivo, filas));
    expect(error(await confirmar(importacionId, sha(), 3, filas))).toBe("ARCHIVO_DISTINTO");
    expect(await comprobantes(importacionId)).toBe(0);
    expect(error(await confirmar(randomUUID(), archivo, 3, filas))).toBe(
      "IMPORTACION_NO_ENCONTRADA",
    );
    const deOtra = await casos.confirmarUnLoteDeImportacion(otra.ctx(), {
      sucursalElegida: otra.sucursal,
      importacionId,
      sha256: archivo,
      puntoDeVenta: 3,
      filas,
    });
    expect(error(deOtra)).toBe("IMPORTACION_NO_ENCONTRADA");
    expect(error(await confirmar("no-es-un-id", archivo, 3, filas))).toBe("IDENTIFICADOR_INVALIDO");
    expect(error(await previsualizar("corto", filas))).toBe("ARCHIVO_INVALIDO");
  });

  it("un punto de otra sucursal, no registrado o inactivo no se confirma", async () => {
    const archivo = sha();
    const filas = [fila({ puntoDeVenta: 5 })];
    const { importacionId } = valor(await previsualizar(archivo, filas));
    expect(error(await confirmar(importacionId, archivo, 5, filas))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    expect(error(await confirmar(importacionId, archivo, 6, [fila({ puntoDeVenta: 6 })]))).toBe(
      "PUNTO_INACTIVO",
    );
    expect(error(await confirmar(importacionId, archivo, 99, [fila({ puntoDeVenta: 99 })]))).toBe(
      "PUNTO_NO_ENCONTRADO",
    );
    // Las filas de otro punto en el lote se rechazan: el lote es de UN punto.
    expect(error(await confirmar(importacionId, archivo, 3, [fila({ puntoDeVenta: 4 })]))).toBe(
      "ARCHIVO_INVALIDO",
    );
    expect(await comprobantes(importacionId)).toBe(0);
  });

  it("el lote es todo o nada: si falla a mitad no queda ningún comprobante ni el lote, y se puede reintentar", async () => {
    const archivo = sha();
    const filas = [fila(), fila(), fila()];
    const { importacionId } = valor(await previsualizar(archivo, filas));
    // La auditoría falla desde la tercera constancia de este lote: la transacción entera se deshace.
    fallos.auditorias = 0;
    fallos.auditoriaDesde = 3;
    await expect(confirmar(importacionId, archivo, 3, filas)).rejects.toThrow();
    fallos.auditoriaDesde = Number.POSITIVE_INFINITY;
    expect(await comprobantes(importacionId)).toBe(0);
    expect(await lotes(importacionId)).toBe(0);
    const reintento = valor(await confirmar(importacionId, archivo, 3, filas));
    expect(reintento).toMatchObject({ nuevas: 3, yaEstaba: false });
    expect(await comprobantes(importacionId)).toBe(3);
  });

  it("la Factura T (195) se importa sin propiedad de empresa y queda cargada con su reintegro (DEC-CVC-053)", async () => {
    const archivo = sha();
    const t = fila({
      tipo: "FACTURA_T",
      totalEnCentavos: 110000n,
      reintegro: { importeEnCentavos: 11000n, derivado: true },
    });
    const vista = valor(await previsualizar(archivo, [t]));
    expect(vista.grupos.find((g) => g.puntoDeVenta === 3)).toMatchObject({
      nuevas: 1,
      conProblemas: [],
    });
    const r = valor(await confirmar(vista.importacionId, archivo, 3, [t]));
    expect(r).toMatchObject({ nuevas: 1, yaCargadas: 0 });
    const guardada = (
      await dueno.query<Record<string, unknown>>(
        "select tipo, estado, reintegro::text, diferencia_de_cierre::text, diferencia_con_arca from comprobante_de_venta_cargado where empresa_id = $1 and importacion_id = $2",
        [m.empresa, vista.importacionId],
      )
    ).rows;
    expect(guardada).toEqual([
      {
        tipo: "FACTURA_T",
        estado: "PENDIENTE_DE_COMPLETAR",
        reintegro: "110.00",
        diferencia_de_cierre: "0.00",
        diferencia_con_arca: false,
      },
    ]);
  });

  it("no se juzga la condición de la empresa: una factura B de una empresa que figura como monotributo, o sin condición confirmada, se importa (DEC-CVC-053)", async () => {
    for (const condicion of ["MONOTRIBUTO", null] as const) {
      const mundo = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
        condicionDelEmisor: condicion,
      });
      const punto = valor(
        await casos.altaDePuntoDeVentaExterno(mundo.ctx(), {
          clave: randomUUID(),
          emisorId: mundo.emisor,
          sucursalId: mundo.sucursal,
          numero: 8,
          numerosIniciales: [],
        }),
      ).punto.id;
      const archivo = sha();
      const b = fila({ puntoDeVenta: 8, tipo: "FACTURA_B" });
      const vista = valor(
        await casos.previsualizarImportacion(mundo.ctx(), {
          sucursalElegida: mundo.sucursal,
          sha256: archivo,
          filas: [b],
          filasConProblemas: [],
        }),
      );
      expect(vista.grupos[0]).toMatchObject({ nuevas: 1, conProblemas: [] });
      const r = valor(
        await casos.confirmarUnLoteDeImportacion(mundo.ctx(), {
          sucursalElegida: mundo.sucursal,
          importacionId: vista.importacionId,
          sha256: archivo,
          puntoDeVenta: 8,
          filas: [b],
        }),
      );
      expect(r).toMatchObject({ nuevas: 1, yaCargadas: 0 });
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1 and punto_de_venta_externo_id = $2 and tipo = 'FACTURA_B'",
          [mundo.empresa, punto],
        ),
      ).toBe(1);
    }
  });

  it("el operador no importa (SIN_PERMISO) y sin sucursal elegida con dos abiertas no se supone ninguna", async () => {
    const archivo = sha();
    const filas = [fila()];
    expect(error(await previsualizar(archivo, filas, ctxOperador()))).toBe("SIN_PERMISO");
    expect(error(await previsualizar(archivo, filas, m.ctx(), null))).toBe("SUCURSAL_NO_ELEGIDA");
    expect(
      await contar(
        "select count(*) as n from importacion_de_comprobantes where empresa_id = $1 and sha256 = $2",
        [m.empresa, archivo],
      ),
    ).toBe(0);
  });
});
