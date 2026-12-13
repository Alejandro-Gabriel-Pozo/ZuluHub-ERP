import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { rutaDeLaParteNuevaPrecargada } from "../clientes/precarga-de-parte";
import { civil } from "./fechas-del-calendario";
import { puede, type OfertasDeLaPantalla } from "./modelo-de-reservas";
import { rutaParaVolverDeClientes } from "./rutas-de-reservas";
import type {
  AvisoDelHuesped,
  BotonDeLaHabitacion,
  DatoDelHuesped,
  EstadoDeLaTarjeta,
  ReservaArmada,
  TarjetaDeLaReserva,
} from "./vista-de-la-reserva";

/**
 * El modelo de vista de la pantalla «Reserva» de Reservas (maqueta v1 del dueño; DEC-RES-046): de lo que entrega la composición (`reserva-web.ts`, que la interfaz no importa), lo que se dibuja: el
 * título con el número, los datos del huésped que existen y una tarjeta por habitación con su estado y las acciones que se le ofrecen. Puro: sin React ni servidor. Los textos salen del catálogo
 * (`reservas.reserva.*` y los ya aprobados que la maqueta reusa); no se arma ningún texto nuevo, solo se unen los existentes.
 *
 * Reglas (cada una con su prueba en `test/web/modelo-de-la-reserva.test.ts`):
 *  - **Cada estado ofrece lo suyo y solo con el permiso de ESA acción** (una ayuda: el servidor vuelve a decidir al ejecutar). Confirmada: entrada, no se presentó y cancelar; en la casa: salida;
 *    finalizada, cancelada y no se presentó: solo se mira.
 *  - **Solo lo que el servidor entregó.** El huésped muestra los datos que existen (el documento, solo del titular y solo si está completo); el producto, lo que se pudo leer; el motivo, solo en una cancelada.
 *  - **Sin dinero.** Ningún importe llega ni se dibuja.
 */

/** Lo que entrega la composición (`src/composicion/reserva-web.ts`, que la interfaz no importa). */
export type DatosDeLaReserva = Readonly<{
  id: string;
  numero: number;
  huesped: Readonly<{
    titular: string;
    documentoTipo: string | null;
    documentoNumero: string | null;
    telefono: string | null;
    email: string | null;
    nota: string | null;
    yaSeAlojo: boolean;
  }>;
  habitaciones: readonly Readonly<{
    id: string;
    habitacion: string;
    estado: "CONFIRMADA" | "EN_CASA" | "FINALIZADA" | "CANCELADA" | "NO_SHOW";
    tipo: string | null;
    armado: string | null;
    cama: string | null;
    entrada: string;
    salida: string;
    noches: number;
    adultos: number;
    menores: number;
    motivoDeCancelacion: string | null;
    conCliente: boolean;
  }>[];
}>;

type Habitacion = DatosDeLaReserva["habitaciones"][number];

const ESTADOS: Readonly<Record<Habitacion["estado"], EstadoDeLaTarjeta>> = {
  CONFIRMADA: "confirmada",
  EN_CASA: "en_casa",
  FINALIZADA: "finalizada",
  CANCELADA: "cancelada",
  NO_SHOW: "no_show",
};

const TEXTO_DEL_ESTADO: Readonly<Record<EstadoDeLaTarjeta, ClaveDeTexto>> = {
  confirmada: "reservas.calendario.estado_a_llegar",
  en_casa: "reservas.calendario.en_la_casa",
  finalizada: "reservas.calendario.finalizada",
  cancelada: "reservas.reserva.cancelada",
  no_show: "reservas.reserva.no_se_presento",
};

/** Los tipos de documento que el servidor guarda, con su texto. Uno que no está sale como se guardó (nunca se completa ni se oculta). */
const TIPOS_DE_DOCUMENTO: Readonly<Record<string, ClaveDeTexto>> = {
  DNI: "fiscal.pantalla.documento_dni",
  CUIT: "fiscal.pantalla.documento_cuit",
  CUIL: "fiscal.pantalla.documento_cuil",
  CDI: "fiscal.pantalla.documento_cdi",
  PASAPORTE: "fiscal.pantalla.documento_pasaporte",
};

const cuantasNoches = (n: number, d: DiccionarioResuelto): string =>
  n === 1
    ? texto(d, "reservas.calendario.noche")
    : texto(d, "reservas.calendario.noches", { n: String(n) });

const conValor = (rotulo: string, valor: string | null): DatoDelHuesped[] =>
  valor === null || valor === "" ? [] : [{ rotulo, valor }];

function documentoDelTitular(
  h: DatosDeLaReserva["huesped"],
  d: DiccionarioResuelto,
): string | null {
  if (h.documentoTipo === null || h.documentoNumero === null) return null;
  const clave = Object.hasOwn(TIPOS_DE_DOCUMENTO, h.documentoTipo)
    ? TIPOS_DE_DOCUMENTO[h.documentoTipo]
    : undefined;
  const tipo = clave === undefined ? h.documentoTipo : texto(d, clave);
  return `${tipo} ${h.documentoNumero}`;
}

function botonesDe(
  e: Habitacion,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto,
): BotonDeLaHabitacion[] {
  if (e.estado === "CONFIRMADA") {
    return [
      ...(puede(ofertas.registrarEntrada)
        ? [{ accion: "entrada", texto: texto(d, "reservas.reserva.registrar_entrada") } as const]
        : []),
      ...(puede(ofertas.noSePresento)
        ? [{ accion: "no_show", texto: texto(d, "reservas.reserva.no_se_presento") } as const]
        : []),
      ...(puede(ofertas.cancelarEstadia)
        ? [{ accion: "cancelar", texto: texto(d, "catalogo.accion.cancelar") } as const]
        : []),
    ];
  }
  if (e.estado === "EN_CASA" && puede(ofertas.registrarSalida)) {
    return [{ accion: "salida", texto: texto(d, "reservas.reserva.registrar_salida") }];
  }
  return [];
}

function tarjetaDe(
  e: Habitacion,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto,
): TarjetaDeLaReserva {
  const estado = ESTADOS[e.estado];
  const producto = [e.tipo, e.armado, e.cama].filter((x): x is string => x !== null);
  return {
    id: e.id,
    titulo: `${texto(d, "reservas.calendario.habitacion")} ${e.habitacion}`,
    estado,
    textoDelEstado: texto(d, TEXTO_DEL_ESTADO[estado]),
    producto: producto.length === 0 ? null : producto.join(" · "),
    detalle: [
      `${texto(d, "stock.accion.entrada")} ${fechaParaMostrar(civil(e.entrada))}`,
      `${texto(d, "stock.accion.salida")} ${fechaParaMostrar(civil(e.salida))}`,
      cuantasNoches(e.noches, d),
      `${texto(d, "reservas.cargar_reserva.adultos")} ${String(e.adultos)}`,
      `${texto(d, "reservas.cargar_reserva.menores")} ${String(e.menores)}`,
    ].join(" · "),
    motivo:
      e.estado === "CANCELADA" && e.motivoDeCancelacion !== null
        ? `${texto(d, "stock.accion.motivo")}: ${e.motivoDeCancelacion}`
        : null,
    botones: botonesDe(e, ofertas, d),
  };
}

/**
 * El aviso del huésped que ya se alojó antes (DEC-RES-045) y, dentro, «Crear cliente a partir de este huésped» (DEC-RES-048). El botón se ofrece SOLO si alguna habitación todavía no tiene cliente y
 * la persona puede editar la estadía Y crear un cliente (una ayuda: el servidor decide al ejecutar); sin alguno de los dos, no se dibuja y no se explica por qué. El formulario de Clientes sale
 * precargado con TODO el titular en «Nombre» (sin partir por coma) y el documento, el teléfono y el correo solo si la estadía los tiene.
 */
function avisoDelHuesped(
  datos: DatosDeLaReserva,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto,
): AvisoDelHuesped | null {
  const h = datos.huesped;
  if (!h.yaSeAlojo) return null;
  const ofrecer =
    puede(ofertas.editarEstadia) &&
    puede(ofertas.crearCliente) &&
    datos.habitaciones.some((e) => !e.conCliente);
  const conDocumento = h.documentoTipo !== null && h.documentoNumero !== null;
  return {
    texto: texto(d, "reservas.cargar_reserva.huesped_ya_se_alojo"),
    crearCliente: ofrecer
      ? {
          texto: texto(d, "reservas.reserva.crear_cliente"),
          href: rutaDeLaParteNuevaPrecargada(
            {
              nombre: h.titular,
              ...(conDocumento
                ? { documentoTipo: h.documentoTipo ?? "", documentoNumero: h.documentoNumero ?? "" }
                : {}),
              telefono: h.telefono ?? "",
              email: h.email ?? "",
            },
            rutaParaVolverDeClientes(datos.id),
          ),
        }
      : null,
  };
}

export function armarLaReserva(
  datos: DatosDeLaReserva,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto = {},
): ReservaArmada {
  const h = datos.huesped;
  return {
    titulo: texto(d, "reservas.reserva.titulo", { numero: String(datos.numero) }),
    huesped: {
      titulo: texto(d, "reservas.cargar_reserva.huesped"),
      datos: [
        ...conValor(texto(d, "fiscal.pantalla.config_cert_titular"), h.titular),
        ...conValor(
          texto(d, "fiscal.pantalla.listado_rotulo_documento"),
          documentoDelTitular(h, d),
        ),
        ...conValor(texto(d, "sucursal.telefono"), h.telefono),
        ...conValor(texto(d, "clientes.formulario.email"), h.email),
        ...conValor(texto(d, "clientes.formulario.nota"), h.nota),
      ],
    },
    aviso: avisoDelHuesped(datos, ofertas, d),
    habitaciones: {
      titulo: texto(d, "reservas.habitaciones.titulo"),
      tarjetas: datos.habitaciones.map((e) => tarjetaDe(e, ofertas, d)),
    },
    ventana: {
      cancelar: texto(d, "catalogo.accion.cancelar"),
      volver: texto(d, "ventas.ticket.volver"),
      cerrar: texto(d, "salon.texto.escritorio_cerrar"),
      motivo: texto(d, "stock.accion.motivo"),
    },
  };
}
