import { z } from "zod";
import { VARIANTES_DE_PORTAL, type EntradaDePortal } from "../modulos/portal/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { decimal, entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";

/**
 * La entrada de guardar el portal de la vidriera: de lo que manda el formulario a lo que acepta `guardarPortalDeLaVidriera`. Pura: sin base ni servidor.
 *
 * Lista de permitidos: de cada pedido solo se leen las claves que declara su esquema (`z.object` descarta el resto): NO se puede mandar la empresa, la persona, el código del portal
 * ni la versión de una tarjeta o zona. Esta capa dice si el dato tiene la FORMA pedida; qué es un título, un color, una dirección de imagen o un porcentaje válido lo decide el dominio.
 * `portalId` es la clave del gesto (la fija la página al abrirse; repetir el alta con la misma clave devuelve el portal ya creado) y `versionEsperada` la que la persona vio (obligatoria para
 * cambiar un portal que ya existe: la decide el caso de uso). Lo AUSENTE se conserva: sin `imagen`, queda la que tiene el portal (cambiar de variante no la pierde); vacía la quita.
 * Las tarjetas y zonas viajan con cantidad acotada (un pedido sin tope haría una transacción sin tope). Chequeo: `entradas-de-portal.test.ts`.
 */

/** Tope de tarjetas (una por sucursal) y de zonas por pedido: acota la transacción; el dominio valida cada una. */
export const TOPE_DE_ELEMENTOS_DEL_PORTAL_POR_PEDIDO = 50;

const TARJETA = z.object({
  sucursalId: identificador,
  orden: entero,
  visible: z.boolean(),
  nombre: texto.nullable().optional(),
  telefono: texto.nullable().optional(),
  foto: texto.nullable().optional(),
});
const ZONA = z.object({
  id: identificador,
  sucursalId: identificador,
  x: decimal,
  y: decimal,
  ancho: decimal,
  alto: decimal,
  visible: z.boolean(),
});
const FORMA_DE_GUARDAR = z.object({
  portalId: identificador,
  versionEsperada: entero.nullable(),
  variante: z.enum(VARIANTES_DE_PORTAL),
  lineaSuperior: texto.nullable().optional(),
  titulo: texto.nullable().optional(),
  colorEncabezado: texto.nullable().optional(),
  colorPagina: texto.nullable().optional(),
  colorDetras: texto.nullable().optional(),
  logoVisible: z.boolean(),
  imagen: texto.nullable().optional(),
  logo: texto.nullable().optional(),
  tarjetas: z.array(TARJETA).max(TOPE_DE_ELEMENTOS_DEL_PORTAL_POR_PEDIDO).optional(),
  zonas: z.array(ZONA).max(TOPE_DE_ELEMENTOS_DEL_PORTAL_POR_PEDIDO).optional(),
});

export type PedidoDeGuardarElPortal = Readonly<{
  portalId: string;
  versionEsperada: number | null;
  portal: EntradaDePortal;
}>;

type Pedido<T> = Resultado<T, "PEDIDO_INVALIDO">;

/** Solo lo que vino: lo ausente no se manda (el caso de uso lo conserva), a diferencia de lo vacío o `null`, que lo quita. */
const si = <K extends string, V>(clave: K, valor: V | undefined): { [P in K]?: V } =>
  valor === undefined ? {} : ({ [clave]: valor } as { [P in K]?: V });

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida (sin decir cuál campo ni el valor recibido). */
export function leerElPedidoDeGuardarElPortal(crudo: unknown): Pedido<PedidoDeGuardarElPortal> {
  const forma = leer(FORMA_DE_GUARDAR, crudo);
  if (!forma.ok) return err("PEDIDO_INVALIDO");
  const f = forma.valor;
  return ok({
    portalId: f.portalId,
    versionEsperada: f.versionEsperada,
    portal: {
      variante: f.variante,
      logoVisible: f.logoVisible,
      ...si("lineaSuperior", f.lineaSuperior),
      ...si("titulo", f.titulo),
      ...si("colorEncabezado", f.colorEncabezado),
      ...si("colorPagina", f.colorPagina),
      ...si("colorDetras", f.colorDetras),
      ...si("imagen", f.imagen),
      ...si("logo", f.logo),
      ...si(
        "tarjetas",
        f.tarjetas?.map((t) => ({
          sucursalId: t.sucursalId,
          orden: t.orden,
          visible: t.visible,
          ...si("nombre", t.nombre),
          ...si("telefono", t.telefono),
          ...si("foto", t.foto),
        })),
      ),
      ...si("zonas", f.zonas),
    },
  });
}
