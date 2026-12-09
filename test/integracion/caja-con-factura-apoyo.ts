import { randomUUID } from "node:crypto";
import type pg from "pg";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import type { TransaccionesDePostgres } from "../../src/adaptadores/postgres/transacciones";
import type { armarCaja } from "./caja-configuracion-apoyo";
import { crearMundoDeCobro, type MundoDeCobro } from "./caja-cobrar-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";
import type { TxDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  confirmarDatosFiscales,
  type armarCasosDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * Lo que comparten las pruebas de «un cobro vinculado a un comprobante de venta cargado no se anula ni se devuelve» (CCB-1 y CCB-2; DEC-CVC-022 y DEC-CVC-029): una empresa con caja abierta y con lo
 * necesario para cargar comprobantes (datos fiscales, punto de venta y concepto), y las operaciones de vincular y desvincular un cobro. Una sola copia de este armado.
 */
export type MundoConFactura = Readonly<{
  m: MundoDeCobro;
  sesion: string;
  punto: string;
  concepto: string;
}>;

export const valorDe = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};

/** El instante de la prueba: el día 1 a las 10:00 más `minutos`. */
export const enMinutos = (minutos = 0) =>
  new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);

export function armarApoyoDeFactura(deps: {
  entornoBase: TransaccionesDePostgres<TxDePrueba>;
  dueno: pg.Client;
  caja: ReturnType<typeof armarCaja>;
  comprobantes: ReturnType<typeof armarCasosDeVentaSinEmision>;
}) {
  const { entornoBase, dueno, caja, comprobantes } = deps;
  let numero = 31000;
  const ctxEn = (m: MundoDeCobro, minutos = 5) => conAhora(m.ctx(), enMinutos(minutos));

  const mundo = async (): Promise<MundoConFactura> => {
    const m = await crearMundoDeCobro(entornoBase, dueno, caja, {
      rol: "GERENTE",
      plan: ["caja", "cierre", "venta_sin_emision"],
    });
    const emisor = (
      await dueno.query<{ id: string }>(
        "select id from emisor where empresa_id = $1 and es_principal",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    await confirmarDatosFiscales(
      dueno,
      m.empresa,
      emisor,
      m.persona,
      1,
      "RESPONSABLE_INSCRIPTO",
      "2020-01-01T03:00:00Z",
    );
    const abrir = await caja.casos.abrirSesion(ctxEn(m, 0), {
      claveDeIdempotencia: claveNueva(),
      sucursalId: m.sucursal,
      cajaId: m.cajaId,
      fondoInicial: pesos("1000.00"),
    });
    if (!abrir.ok) throw new Error(`no se pudo abrir la sesión: ${JSON.stringify(abrir.error)}`);
    const punto = valorDe(
      await comprobantes.altaDePuntoDeVentaExterno(m.ctx(), {
        clave: randomUUID(),
        emisorId: emisor,
        sucursalId: m.sucursal,
        numero: 3,
        numerosIniciales: [],
      }),
    ).punto.id;
    const concepto = valorDe(
      await comprobantes.crearConceptoDeVentaCargada(m.ctx(), {
        clave: randomUUID(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
    return { m, sesion: abrir.valor.sesionId, punto, concepto };
  };

  const comprobante = async (w: MundoConFactura) =>
    valorDe(
      await comprobantes.cargarComprobante(w.m.ctx(), {
        clave: randomUUID(),
        puntoId: w.punto,
        tipo: "FACTURA_A",
        numero: numero++,
        fecha: hoyDeNegocio(),
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId: w.concepto, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" },
      }),
    ).comprobante;
  const vincular = (w: MundoConFactura, comprobanteId: string, cobroId: string, importe: string) =>
    comprobantes.vincularCobrosAlComprobante(w.m.ctx(), {
      comprobanteId,
      cobros: [{ cobroId, importeCubierto: importe }],
    });
  const desvincular = (w: MundoConFactura, comprobanteId: string, cobroId: string) =>
    comprobantes.desvincularCobroDelComprobante(w.m.ctx(), {
      comprobanteId,
      cobroId,
      motivo: "Se vinculó por error",
    });
  const vigentes = async (cobroId: string) =>
    Number(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from vinculo_de_cobro_de_venta_cargada where cobro_id = $1 and vigente",
          [cobroId],
        )
      ).rows[0]?.n,
    );
  return { ctxEn, mundo, comprobante, vincular, desvincular, vigentes };
}
