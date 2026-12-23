import { z } from "zod";
import type { EntradaDeContenido } from "../modulos/presupuestos/publico";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { decimal, entero, identificador, leer, texto } from "./entradas-de-facturacion";

/**
 * La entrada de las pantallas de Presupuestos (P3): de lo que manda el formulario a lo que aceptan los casos de uso. Pura. Lista de permitidos: de cada pedido solo se leen las claves de su esquema
 * (no se puede mandar la empresa, la persona, la sucursal, el origen de un renglón ni un importe). Los precios son CON IVA, como en «Emitir factura»; el total lo calcula el servidor. Si un texto,
 * una fecha o un número valen lo decide el dominio.
 */
const FECHA = z.string().max(10);
const optativo = (esquema: z.ZodString) => esquema.transform((v) => (v.trim() === "" ? null : v));

const RENGLON = z.object({
  fecha: optativo(FECHA),
  descripcion: texto,
  cantidad: decimal,
  precio: decimal,
  descuento: optativo(decimal),
  /** `""`: la empresa no discrimina IVA. */
  alicuota: optativo(z.string().max(12)),
});

const SECCION = z.object({
  titulo: texto,
  descripcion: optativo(texto),
  renglones: z.array(RENGLON).max(500),
});

const CONTENIDO = z.object({
  parteId: identificador,
  titulo: texto,
  subtitulo: optativo(texto),
  destinatario: optativo(texto),
  servicioDesde: optativo(FECHA),
  servicioHasta: optativo(FECHA),
  validezHasta: FECHA,
  secciones: z.array(SECCION).max(100),
});

const aContenido = (c: z.infer<typeof CONTENIDO>): EntradaDeContenido => ({
  parteId: c.parteId,
  modoDePrecio: "IVA_INCLUIDO",
  validezHasta: c.validezHasta,
  titulo: c.titulo,
  subtitulo: c.subtitulo,
  destinatario: c.destinatario,
  servicioDesde: c.servicioDesde,
  servicioHasta: c.servicioHasta,
  secciones: c.secciones.map((s) => ({
    titulo: s.titulo,
    descripcion: s.descripcion,
    renglones: s.renglones.map((r) => ({
      fecha: r.fecha,
      descripcion: r.descripcion,
      cantidad: r.cantidad,
      precioUnitario: r.precio,
      descuento: r.descuento,
      alicuota: r.alicuota,
      unidad: null,
      codigo: null,
    })),
  })),
});

const FORMA_DE_CREAR = z.object({ claveDeCreacion: identificador, contenido: CONTENIDO });
const FORMA_DE_EDITAR = z.object({
  presupuestoId: identificador,
  versionEsperada: entero,
  contenido: CONTENIDO,
});
const FORMA_DE_REEMPLAZAR = z.object({
  claveDeCreacion: identificador,
  reemplazaA: identificador,
  versionEsperada: entero,
  motivo: texto,
  contenido: CONTENIDO,
});
const DATOS_DE_LA_PLANTILLA = z.object({
  razonSocial: texto,
  cuit: texto,
  banco: texto,
  tipoDeCuenta: texto,
  cbu: texto,
  alias: texto,
  telefono: texto,
  correo: texto,
  web: texto,
  direccion: texto,
  firmante: texto,
  cargo: texto,
});
/** La página fija el id de la versión, la versión que se vio y las imágenes vigentes; del formulario salen solo los datos. */
const FORMA_DE_PLANTILLA = z.object({
  claveDeGuardado: identificador,
  versionEsperada: entero,
  cabeceraId: identificador.nullable(),
  firmaId: identificador.nullable(),
  datos: DATOS_DE_LA_PLANTILLA,
});

const FORMA_DE_ANULAR = z.object({
  presupuestoId: identificador,
  versionEsperada: entero,
  motivo: texto,
});
const FORMA_DE_RESPONDER = z.object({
  presupuestoId: identificador,
  versionEsperada: entero,
  respuesta: z.enum(["ACEPTADO", "RECHAZADO"]),
  motivo: optativo(texto),
  confirmaVencido: z.boolean(),
});

function con<T, S>(esquema: z.ZodType<T>, armar: (forma: T) => S) {
  return (crudo: unknown): Resultado<S, unknown> => {
    const forma = leer(esquema, crudo);
    return forma.ok ? ok(armar(forma.valor)) : forma;
  };
}

export const leerElPedidoDeCrear = con(FORMA_DE_CREAR, (f) => ({
  claveDeCreacion: f.claveDeCreacion,
  contenido: aContenido(f.contenido),
}));
export const leerElPedidoDeEditar = con(FORMA_DE_EDITAR, (f) => ({
  presupuestoId: f.presupuestoId,
  versionEsperada: f.versionEsperada,
  contenido: aContenido(f.contenido),
}));
export const leerElPedidoDeReemplazar = con(FORMA_DE_REEMPLAZAR, (f) => ({
  claveDeCreacion: f.claveDeCreacion,
  reemplazaA: f.reemplazaA,
  versionEsperada: f.versionEsperada,
  motivo: f.motivo,
  contenido: aContenido(f.contenido),
}));
export const leerElPedidoDeAnular = con(FORMA_DE_ANULAR, (f) => f);
export const leerElPedidoDeResponder = con(FORMA_DE_RESPONDER, (f) => f);
export const leerElPedidoDePlantilla = con(FORMA_DE_PLANTILLA, (f) => f);
