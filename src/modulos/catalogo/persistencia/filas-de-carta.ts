import type { Selectable } from "kysely";
import {
  sonPartesValidas,
  type PartesDeDireccion,
} from "../../../capacidades/activos/direccion-externa";
import { esCaraDeVidriera } from "../../../capacidades/experiencia/vidriera/caras";
import {
  esModeloDeVidriera,
  type ModeloDeVidriera,
} from "../../../capacidades/experiencia/vidriera/modelos";
import { empresaId, personaId, sucursalId } from "../../../primitivas/identificadores/marca";
import type { CartaPublica, Disponibilidad, EstadoDeCarta } from "../dominio/carta-publica";
import { cartaPublicaId, productoId } from "../dominio/identificadores";
import type { TablasDeCarta } from "./esquema-de-carta";

/** Lo que la base guarda y el dominio no conoce (un estado fuera de la lista) es una falla, no un dato: nunca se autoriza a ciegas. */
function estadoDeCarta(texto: string): EstadoDeCarta {
  if (texto === "EN_LINEA" || texto === "FUERA_DE_LINEA") return texto;
  throw new RangeError(`estado de carta inválido en la base: ${texto}`);
}

/** Lo que la base guarda y el dominio no conoce (un modelo fuera de la lista) es una falla, no un dato. */
export function modeloDeCarta(texto: string): ModeloDeVidriera {
  if (esModeloDeVidriera(texto)) return texto;
  throw new RangeError(`modelo de carta inválido en la base: ${texto}`);
}

export function caraDeCarta(texto: string | null) {
  if (texto === null) return null;
  if (esCaraDeVidriera(texto)) return texto;
  throw new RangeError(`cara de carta inválida en la base: ${texto}`);
}

export type ColumnasDeImagen = Readonly<{
  proveedor: string | null;
  cuenta: string | null;
  idPublico: string | null;
  version: string | null;
  extension: string | null;
}>;

/** Las cinco partes juntas o ninguna (la base lo exige con la restricción de cada imagen); si llegan mal, falla en vez de servir una imagen dudosa. Reusada por la foto de producto (0179, DEC-CAT-044): una regla, un lugar. */
export function imagenDeCarta(c: ColumnasDeImagen, cual: string): PartesDeDireccion | null {
  const { proveedor: p, cuenta, idPublico, version, extension } = c;
  if (p === null && cuenta === null && idPublico === null && version === null && extension === null)
    return null;
  if (
    p === "CLOUDINARY" &&
    cuenta !== null &&
    idPublico !== null &&
    version !== null &&
    extension !== null &&
    sonPartesValidas({ proveedor: p, cuenta, idPublico, version, extension })
  ) {
    return { proveedor: p, cuenta, idPublico, version, extension };
  }
  throw new RangeError(`${cual} de carta inválido en la base: ${JSON.stringify(c)}`);
}

export function logoDeCarta(
  f: Readonly<{
    logo_proveedor: string | null;
    logo_cuenta: string | null;
    logo_id_publico: string | null;
    logo_version: string | null;
    logo_extension: string | null;
  }>,
): PartesDeDireccion | null {
  return imagenDeCarta(
    {
      proveedor: f.logo_proveedor,
      cuenta: f.logo_cuenta,
      idPublico: f.logo_id_publico,
      version: f.logo_version,
      extension: f.logo_extension,
    },
    "logo",
  );
}

/** La portada del Libro (0124): las mismas cinco partes, en sus propias columnas. */
export function portadaDeCarta(
  f: Readonly<{
    portada_proveedor: string | null;
    portada_cuenta: string | null;
    portada_id_publico: string | null;
    portada_version: string | null;
    portada_extension: string | null;
  }>,
): PartesDeDireccion | null {
  return imagenDeCarta(
    {
      proveedor: f.portada_proveedor,
      cuenta: f.portada_cuenta,
      idPublico: f.portada_id_publico,
      version: f.portada_version,
      extension: f.portada_extension,
    },
    "portada",
  );
}

export function aCartaPublica(fila: Selectable<TablasDeCarta["vidriera_publica"]>): CartaPublica {
  return {
    id: cartaPublicaId(fila.id),
    empresaId: empresaId(fila.empresa_id),
    sucursalId: sucursalId(fila.sucursal_id),
    codigo: fila.codigo,
    nombre: fila.nombre,
    rubro: fila.rubro,
    lugar: fila.lugar,
    mensajeDePortada: fila.mensaje_de_portada,
    estado: estadoDeCarta(fila.estado),
    modelo: modeloDeCarta(fila.modelo),
    cara: caraDeCarta(fila.cara),
    colorPropio: fila.color_propio,
    logo: logoDeCarta(fila),
    nombreDeDireccion: fila.nombre_de_direccion,
    portada: portadaDeCarta(fila),
    redes: {
      instagram: fila.red_instagram,
      whatsapp: fila.red_whatsapp,
      ubicacion: fila.red_ubicacion,
      facebook: fila.red_facebook,
    },
    version: fila.version,
  };
}

export function aDisponibilidad(
  fila: Selectable<TablasDeCarta["disponibilidad_de_producto"]>,
): Disponibilidad {
  return {
    empresaId: empresaId(fila.empresa_id),
    productoId: productoId(fila.producto_id),
    sucursalId: fila.sucursal_id === null ? null : sucursalId(fila.sucursal_id),
    oculto: fila.oculto,
    fueraDeCarta: fila.fuera_de_vidriera,
    actualizadoPor: fila.actualizado_por === null ? null : personaId(fila.actualizado_por),
    actualizadoEn: fila.actualizado_en,
    version: fila.version,
  };
}
