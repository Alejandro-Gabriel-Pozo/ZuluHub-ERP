import { z } from "zod";
import { PASOS_DE_REDONDEO } from "../primitivas/dinero/variacion-de-tarifa";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";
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

const AGREGAR_REGLA = z.object({
  claveDeCreacion: identificador,
  tarifaId: identificador,
  versionEsperada: entero,
  temporadaId: identificador,
  cuando: z.enum(["DIA_DE_SEMANA", "FERIADO"]),
  /** 1 = lunes … 7 = domingo; vacío en un feriado. */
  diaDeSemana: z.enum(["", "1", "2", "3", "4", "5", "6", "7"]),
  productoId: identificador,
  /** Vacío = todos los tipos. */
  categoriaId: z.union([z.literal(""), identificador]),
  /** Vacío = todas; si no, el id del armado o la cantidad de adultos. */
  ocupacion: texto,
  tipo: texto,
  valor: texto,
});
const QUITAR_REGLA = z.object({
  claveDeCreacion: identificador,
  tarifaId: identificador,
  versionEsperada: entero,
  temporadaId: identificador,
  /** La combinación de la regla que se quita, como la mostró la ficha. */
  combinacion: z.object({
    cuando: texto,
    diaDeSemana: z.number().int().nullable(),
    productoId: identificador,
    categoriaId: identificador.nullable(),
    clave: texto.nullable(),
    adultos: z.number().int().nullable(),
    armadoId: identificador.nullable(),
  }),
});

const VINCULAR = z.object({
  claveDeCreacion: identificador,
  tarifaId: identificador,
  versionEsperada: entero,
  /** Las casillas marcadas. Cuántas pueden ir juntas lo decide el módulo. */
  sucursales: z.array(identificador).min(1).max(100),
});
const DESVINCULAR = z.object({
  tarifaId: identificador,
  miembroId: identificador,
  versionEsperada: entero,
});

export const leerElPedidoDeVincular = (crudo: unknown) => leer(VINCULAR, crudo);
export const leerElPedidoDeDesvincular = (crudo: unknown) => leer(DESVINCULAR, crudo);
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
export const leerElPedidoDeAgregarRegla = (crudo: unknown) => leer(AGREGAR_REGLA, crudo);
export const leerElPedidoDeQuitarRegla = (crudo: unknown) => leer(QUITAR_REGLA, crudo);
