import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { rutaDeLaParteNuevaPrecargada } from "../clientes/precarga-de-parte";
import type { OfertasDelPrecio } from "./modelo-del-precio";
import { puede, type OfertasDeLaPantalla } from "./modelo-de-reservas";
import { rutaParaVolverDeClientes } from "./rutas-de-reservas";
import type { AvisoDelHuesped } from "./vista-de-la-reserva";

/** Lo que el aviso mira de la reserva (lo entrega `modelo-de-la-reserva.ts`, que la usa: importarlo de ahí armaría un ciclo). */
type ReservaDelAviso = Readonly<{
  id: string;
  huesped: Readonly<{
    titular: string;
    telefono: string | null;
    email: string | null;
    documentoTipo: string | null;
    documentoNumero: string | null;
    yaSeAlojo?: boolean | undefined;
  }>;
  habitaciones: readonly Readonly<{ estado: string; conCliente: boolean }>[];
}>;

/** Cómo seguir con un pasaporte según lo que puede quien mira: si falta un permiso, se lo nombra (A-78). Los dos caminos: vincular al que ya es cliente o crearlo con el país. */
function salidaConPasaporte(
  ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>,
  d: DiccionarioResuelto,
): string {
  if (!puede(ofertas.editarEstadia)) {
    return texto(d, "reservas.reserva.pasaporte_sin_permiso_de_editar", {
      permiso: texto(d, "roles.accion.estadias.editar"),
    });
  }
  // Sin ver los clientes no hay «Vincular cliente»: se nombra ese permiso.
  if (!puede(ofertas.verClientes)) {
    return texto(d, "reservas.reserva.pasaporte_sin_permiso_de_editar", {
      permiso: texto(d, "roles.accion.partes.ver"),
    });
  }
  if (!puede(ofertas.crearCliente)) {
    return texto(d, "reservas.reserva.pasaporte_sin_permiso_de_crear", {
      permiso: texto(d, "roles.accion.partes.crear"),
    });
  }
  return texto(d, "reservas.reserva.pasaporte_sin_ficha");
}

/**
 * El aviso del huésped que ya se alojó antes (DEC-RES-045) y el del huésped con pasaporte (DEC-RES-166: su ficha no se crea sola, porque la estadía no guarda el país) y, dentro, «Crear cliente a partir de este huésped» (DEC-RES-048).
 * El botón se ofrece SOLO si alguna habitación todavía no tiene cliente y la persona puede editar la estadía Y crear un cliente (una ayuda: el servidor decide al ejecutar); sin alguno de los dos, no se dibuja. El formulario de Clientes sale
 * precargado con TODO el titular en «Nombre» (sin partir por coma) y el documento, el teléfono y el correo solo si la estadía los tiene.
 */
export function avisoDelHuesped(
  datos: ReservaDelAviso,
  ofertas: Partial<OfertasDeLaPantalla & OfertasDelPrecio>,
  hayFicha: boolean,
  d: DiccionarioResuelto,
): AvisoDelHuesped | null {
  const h = datos.huesped;
  const conPasaporte =
    !hayFicha &&
    h.documentoTipo === "PASAPORTE" &&
    datos.habitaciones.some(
      (e) => !e.conCliente && (e.estado === "CONFIRMADA" || e.estado === "EN_CASA"),
    );
  const textos = [
    ...(h.yaSeAlojo ? [texto(d, "reservas.cargar_reserva.huesped_ya_se_alojo")] : []),
    ...(conPasaporte ? [salidaConPasaporte(ofertas, d)] : []),
  ];
  const [primero, ...resto] = textos;
  if (primero === undefined) return null;
  // Si el documento ya es de una ficha, crear otra no tiene salida: se propone esa.
  const ofrecer =
    !hayFicha &&
    puede(ofertas.editarEstadia) &&
    puede(ofertas.crearCliente) &&
    // Con pasaporte y sin ver los clientes no se sabe si ya existe: crear desde acá podría duplicarlo.
    (!conPasaporte || puede(ofertas.verClientes)) &&
    datos.habitaciones.some((e) => !e.conCliente);
  const conDocumento = h.documentoTipo !== null && h.documentoNumero !== null;
  return {
    texto: primero,
    ...(resto.length === 0 ? {} : { detalle: resto.join(" ") }),
    crearCliente: ofrecer
      ? {
          texto: texto(d, "reservas.reserva.crear_cliente"),
          // `rol=cliente`: la casilla «Cliente» nace tildada, como en la ficha que se crea sola; sin ese rol no aparece en «Vincular cliente».
          href: `${rutaDeLaParteNuevaPrecargada(
            {
              nombre: h.titular,
              ...(conDocumento
                ? { documentoTipo: h.documentoTipo ?? "", documentoNumero: h.documentoNumero ?? "" }
                : {}),
              telefono: h.telefono ?? "",
              email: h.email ?? "",
            },
            rutaParaVolverDeClientes(datos.id),
          )}&rol=cliente`,
        }
      : null,
  };
}
