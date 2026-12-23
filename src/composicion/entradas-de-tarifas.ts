import { z } from "zod";
import { PASOS_DE_REDONDEO } from "../primitivas/dinero/variacion-de-tarifa";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion";
import { FECHA } from "./entradas-de-reservas";

/**
 * La entrada de la pantalla «Tarifas»: de lo que mandan los formularios a lo que aceptan los casos de uso de tarifas. Lista de permitidos: de cada pedido solo se leen las claves de su
 * esquema (la empresa, la persona y la sucursal las fija el servidor). Acá se mira la FORMA; si el nombre, el redondeo o el cómo se cobra valen lo decide el módulo.
 * El `id` de la tarifa y el del concepto base son las claves de creación: las fija la página, no el navegador.
 */
const PASO = z.enum(PASOS_DE_REDONDEO);
const COBRO = z.enum(["POR_ARMADO", "POR_CANTIDAD_DE_ADULTOS", "POR_PERSONA_ADULTA"]);

const CREAR = z.object({
  claveDeCreacion: identificador,
  claveDelConcepto: identificador,
  nombre: texto,
  redondeo: PASO,
  productoId: identificador,
  cobro: COBRO,
});
const EDITAR = z.object({
  tarifaId: identificador,
  versionEsperada: entero,
  nombre: texto,
  redondeo: PASO,
});
const UNA = z.object({ tarifaId: identificador, versionEsperada: entero });
const AGREGAR_CONCEPTO = z.object({
  claveDeCreacion: identificador,
  tarifaId: identificador,
  versionEsperada: entero,
  productoId: identificador,
  rol: z.enum(["BASE", "ADICIONAL"]),
  cobro: z.enum(["POR_ARMADO", "POR_CANTIDAD_DE_ADULTOS", "POR_PERSONA_ADULTA", "POR_MENOR"]),
  /** La casilla marcada manda "on"; sin marcar no manda nada (llega vacío). */
  incluido: z.enum(["", "on"]),
});
const QUITAR_CONCEPTO = z.object({
  tarifaId: identificador,
  versionEsperada: entero,
  conceptoId: identificador,
});

const AGREGAR_TEMPORADA = z.object({
  claveDeCreacion: identificador,
  tarifaId: identificador,
  versionEsperada: entero,
  desde: FECHA,
  hasta: FECHA,
});
const BAJA_DE_TEMPORADA = z.object({
  tarifaId: identificador,
  versionEsperada: entero,
  temporadaId: identificador,
});

const CARGA_DE_PRECIOS = z.object({
  claveDeCreacion: identificador,
  tarifaId: identificador,
  versionEsperada: entero,
  temporadaId: identificador,
  /** Solo las casillas que cambiaron. Cuántas entran en una carga y qué valores valen lo decide el módulo. */
  cambios: z.array(
    z.object({
      categoriaId: identificador,
      productoId: identificador,
      clave: texto,
      adultos: z.number().int().nullable(),
      armadoId: identificador.nullable(),
      /** `null` = retirar el precio. */
      importe: texto.nullable(),
    }),
  ),
});

const CARGA_DE_FERIADO = z.object({ claveDeCreacion: identificador, fecha: FECHA, nombre: texto });
const BAJA_DE_FERIADO = z.object({ feriadoId: identificador });

export const leerElPedidoDeCrearTarifa = (crudo: unknown) => leer(CREAR, crudo);
export const leerElPedidoDeEditarTarifa = (crudo: unknown) => leer(EDITAR, crudo);
export const leerElPedidoDeUnaTarifa = (crudo: unknown) => leer(UNA, crudo);
export const leerElPedidoDeAgregarConcepto = (crudo: unknown) => leer(AGREGAR_CONCEPTO, crudo);
export const leerElPedidoDeQuitarConcepto = (crudo: unknown) => leer(QUITAR_CONCEPTO, crudo);
export const leerElPedidoDeAgregarTemporada = (crudo: unknown) => leer(AGREGAR_TEMPORADA, crudo);
export const leerElPedidoDeBajaDeTemporada = (crudo: unknown) => leer(BAJA_DE_TEMPORADA, crudo);
export const leerElPedidoDeCargaDePrecios = (crudo: unknown) => leer(CARGA_DE_PRECIOS, crudo);
export const leerElPedidoDeCargaDeFeriado = (crudo: unknown) => leer(CARGA_DE_FERIADO, crudo);
export const leerElPedidoDeBajaDeFeriado = (crudo: unknown) => leer(BAJA_DE_FERIADO, crudo);
