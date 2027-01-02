import type { AlcanceDelHost } from "../../../capacidades/experiencia/puerta";
import {
  estadoEfectivo,
  puedeOperar,
  type EstadoDeEmpresa,
  type EstadoDeTenant,
} from "../../../contexto/estados";
import type { EmpresaId, TenantId } from "../../../primitivas/identificadores/marca";
import type { SitioPublicado, TarjetaDelSitio } from "../../../puertos/sitio-publico";
import {
  armarAlojamiento,
  type AsignacionLeida,
  type CapacidadLeida,
  type HabitacionLeida,
  type TipoLeido,
} from "./alojamiento-publicado";
import type { CartaDelPortal } from "./portal-publicado";
import type { ContenidoDelSitio } from "./sitio";
import type { Tarjeta } from "./portal";

export type SitioLeido = ContenidoDelSitio &
  Readonly<{
    empresaId: EmpresaId;
    tenantId: TenantId;
    marcaId: string;
    estadoDeLaEmpresa: EstadoDeEmpresa;
    estadoDelTenant: EstadoDeTenant;
    cuentasDeImagen: readonly string[];
    sucursalesAbiertas: readonly string[];
    /** Las tarjetas VISIBLES del portal de la empresa. */
    tarjetas: readonly Tarjeta[];
    /** Las cartas EN LÍNEA de la empresa. */
    cartas: readonly CartaDelPortal[];
    /** El host donde se ven las cartas de la empresa, o `null` si no hay uno inequívoco. */
    hostDeLaCarta: string | null;
    /** Lo que la puerta dejó leer de alojamiento; vacío si el interruptor está apagado. */
    alojamiento: Readonly<{
      tipos: readonly TipoLeido[];
      capacidades: readonly CapacidadLeida[];
      habitaciones: readonly HabitacionLeida[];
      asignaciones: readonly AsignacionLeida[];
    }>;
  }>;

/**
 * De lo que lee la puerta pública a lo que ve el visitante: función PURA. Solo un host de ESA empresa y de su marca sirve el sitio. Una tarjeta sale si está visible, su
 * sucursal abierta, tiene nombre (propio o el de su carta) y hay ALGO que hacer o ver con ella (carta, teléfono o foto).
 */
export function armarSitioPublicado(
  leido: SitioLeido,
  host: AlcanceDelHost,
  /** La fecha civil de Argentina de la visita. */
  hoy: string,
): SitioPublicado | null {
  if (leido.marcaId !== host.marcaId) return null;
  if (host.duenio.tipo !== "EMPRESA" || host.duenio.empresaId !== leido.empresaId) return null;
  if (!puedeOperar(estadoEfectivo(leido.estadoDelTenant, leido.estadoDeLaEmpresa))) return null;

  const abiertas = new Set(leido.sucursalesAbiertas);
  const cartaDe = new Map(leido.cartas.map((c) => [c.sucursalId, c]));
  const tarjetas = [...leido.tarjetas]
    .sort((a, b) => a.orden - b.orden)
    .flatMap((t): TarjetaDelSitio[] => {
      if (!t.visible || !abiertas.has(t.sucursalId)) return [];
      const carta = cartaDe.get(t.sucursalId);
      const nombre = t.nombre ?? carta?.nombre;
      if (nombre === undefined) return [];
      const foto = t.foto !== null && leido.cuentasDeImagen.includes(t.foto.cuenta) ? t.foto : null;
      const enlace =
        carta === undefined || leido.hostDeLaCarta === null
          ? null
          : {
              host: leido.hostDeLaCarta,
              codigo: carta.codigo,
              nombreDeDireccion: carta.nombreDeDireccion,
            };
      if (enlace === null && t.telefono === null && foto === null) return [];
      return [{ nombre, telefono: t.telefono, foto, carta: enlace }];
    });
  // Una sucursal del alojamiento es una tarjeta visible y abierta con nombre; las demás no se nombran.
  const sucursales = [...leido.tarjetas]
    .sort((a, b) => a.orden - b.orden)
    .flatMap((t) => {
      const nombre = t.nombre ?? cartaDe.get(t.sucursalId)?.nombre;
      return t.visible && abiertas.has(t.sucursalId) && nombre !== undefined
        ? [{ sucursalId: t.sucursalId, nombre, telefono: t.telefono }]
        : [];
    });
  return {
    alojamiento: armarAlojamiento({ sucursales, ...leido.alojamiento }, hoy),
    empresaId: leido.empresaId,
    encabezado: leido.encabezado,
    tituloDeSucursales: leido.tituloDeSucursales,
    texto: leido.texto,
    cuentasDeImagen: leido.cuentasDeImagen,
    tarjetas,
  };
}
