import type { PartesDeDireccion } from "../capacidades/activos/direccion-externa";
import type { AlcanceDelHost } from "../capacidades/experiencia/puerta";

/**
 * Puerto `SitioPublico` (sitio de la empresa, migraciones 0481 y 0482): la lectura PÚBLICA del sitio del DUEÑO de un host de sitio. Solo lectura y sin sesión. `null` es la única
 * respuesta para todo lo que no se sirve (host que no es de una empresa, sitio sin guardar o apagado, empresa que no opera, plan sin el módulo): sin oráculo.
 */
export type TarjetaDelSitio = Readonly<{
  nombre: string;
  telefono: string | null;
  foto: PartesDeDireccion | null;
  /** La carta en línea de esa sucursal y el host en el que se ve; `null` si no tiene carta en línea o no hay un host de carta inequívoco. */
  carta: Readonly<{ host: string; codigo: string; nombreDeDireccion: string | null }> | null;
}>;

export type SitioPublicado = Readonly<{
  /** La clave con la que la memoria de imágenes separa una empresa de otra. */
  empresaId: string;
  encabezado: string;
  tituloDeSucursales: string | null;
  texto: string | null;
  /** Las cuentas de imagen ACTIVAS de la empresa: solo una imagen de una de estas cuentas se sirve. */
  cuentasDeImagen: readonly string[];
  /** En el orden en que se ven: el lugar de cada una es el de la dirección de su foto. */
  tarjetas: readonly TarjetaDelSitio[];
  /** Los tipos de habitación por sucursal; vacío si el interruptor está apagado, la empresa no tiene Reservas o no hay ninguno. Sin ids. */
  alojamiento: readonly Readonly<{
    nombre: string;
    telefono: string | null;
    tipos: readonly Readonly<{ nombre: string; plazas: number }>[];
  }>[];
}>;

export interface SitioPublico {
  delHost(host: AlcanceDelHost): Promise<SitioPublicado | null>;
}
