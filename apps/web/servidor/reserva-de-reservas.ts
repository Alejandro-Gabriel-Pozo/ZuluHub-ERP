import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  cancelarLaHabitacion,
  marcarQueNoSePresento,
  registrarLaEntrada,
  noPermitirLosConsumos,
  volverAPermitirLosConsumos,
  verLaReserva,
  type ReservaParaLaPantalla,
} from "../../../src/composicion/reserva-web";
import {
  registrarLaSalida,
  verLosSaldosAlSalir,
  type SaldoAlSalir,
} from "../../../src/composicion/salida-de-la-reserva-web";
import { revalidatePath } from "next/cache";
import {
  ajustarElPrecio,
  copiarElPrecio,
  darLaCortesia,
  ponerElPrecio,
  quitarElPrecio,
  verElReparto,
} from "../../../src/composicion/reserva-precio-web";
import { vincularLaReservaConElCliente } from "../../../src/composicion/reserva-cliente-web";
import {
  cambiarElProductoDeLaHabitacion,
  clientesParaLaReserva,
  fichaDelTitularDeLaReserva,
  editarLaHabitacion,
  reprogramarLaHabitacion,
  vincularLaHabitacionConCliente,
  type ClienteDeLaReserva,
} from "../../../src/composicion/reserva-modificar-web";
import { RUTA_DE_CALENDARIO, RUTA_DE_RESERVA } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { dependenciasDeSesion } from "./sesion";
import { dependencias, enLaSucursal, sucursalDeTrabajo } from "./reservas";
import { textoDe } from "./formularios-de-caja";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { fechaParaMostrar } from "../../../src/primitivas/tiempo/fecha-para-mostrar";
import { formatearImporte } from "../ui/patrones/formato-fiscal";
import { civil } from "../ui/plantillas/reservas/fechas-del-calendario";
import type { RepartoParaLaVentana } from "../ui/plantillas/reservas/vista-de-la-reserva";

/**
 * El servidor de la pantalla «Reserva» de Reservas (maqueta v1 del dueño; DEC-RES-046). La empresa y la persona las pone `conLaEmpresa`; la sucursal, `sucursalDelPedido` (la efectiva del
 * dispositivo, `""` si ninguna: la composición cierra con el genérico, nunca «todas»). De la dirección solo viene el id de la reserva y se valida en la lectura. La estadía de cada acción la liga la
 * página con `.bind` (Next la cifra: no viaja en un campo); del formulario de «Cancelar» solo se lee el motivo. Con éxito, la reserva y el Calendario se vuelven a pedir (`revalidatePath`) y la
 * pantalla se refresca sola. Repetir una acción es inocuo: el caso de uso devuelve lo ya hecho. Chequeo: `test/integracion/reserva-web.test.ts` (con la base real).
 */

/** La reserva de la dirección, en la sucursal de trabajo, con todas sus habitaciones. Un id que no es de esa sucursal o no existe sale como el genérico. */
export async function cargarLaReserva(
  contexto: ContextoOperativo,
  reservaId: string,
): Promise<Respuesta<ReservaParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  if (!sucursal.ok) return sucursal;
  return verLaReserva(dependencias, contexto, sucursal.dato, reservaId);
}

/** Las pantallas que muestran el estado de una estadía: la reserva y el Calendario. */
const POR_UNA_ESTADIA = [RUTA_DE_RESERVA, RUTA_DE_CALENDARIO] as const;

export function registrarLaEntradaDeLaEstadia(estadiaId: string): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) => registrarLaEntrada(dependencias, contexto, sucursalId, { estadiaId }),
    POR_UNA_ESTADIA,
  );
}

/** Los rechazos por saldo: la ficha se vuelve a pedir para que la ventana, que sigue abierta, muestre el importe de ahora. */
const POR_EL_SALDO: ReadonlySet<string> = new Set([
  "RESERVAS_SALIDA_SALDO_CAMBIO",
  "RESERVAS_SALIDA_CON_SALDO",
]);

export async function registrarLaSalidaDeLaEstadia(
  estadiaId: string,
  saldoVisto: string,
): Promise<ResultadoDeAccion> {
  const resultado = await enLaSucursal(
    (contexto, sucursalId) =>
      registrarLaSalida(dependencias, contexto, sucursalId, {
        estadiaId,
        ...(saldoVisto === "" ? {} : { saldoVisto }),
      }),
    POR_UNA_ESTADIA,
  );
  if (resultado.error !== null && POR_EL_SALDO.has(resultado.error.codigo)) {
    revalidatePath(RUTA_DE_RESERVA);
  }
  return resultado;
}

/** El saldo sin cobrar de las habitaciones en la casa (para avisarlo antes de registrar la salida). */
export function cargarLosSaldosAlSalir(
  contexto: ContextoOperativo,
  estadiaIds: readonly string[],
): Promise<Readonly<Record<string, SaldoAlSalir>>> {
  return verLosSaldosAlSalir(dependencias, contexto, estadiaIds);
}

export function cambiarElPermisoDeConsumosDeLaEstadia(
  estadiaId: string,
  permite: boolean,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      (permite ? volverAPermitirLosConsumos : noPermitirLosConsumos)(
        dependencias,
        contexto,
        sucursalId,
        { estadiaId },
      ),
    POR_UNA_ESTADIA,
  );
}

export function marcarElNoShowDeLaEstadia(estadiaId: string): Promise<ResultadoDeAccion> {
  return enLaSucursal(async (contexto, sucursalId) => {
    const hecho = await marcarQueNoSePresento(dependencias, contexto, sucursalId, { estadiaId });
    if (hecho.ok) return hecho;
    // Dice a quién pedírselo: el permiso común o, el mismo día de la entrada, el de antes de hora.
    return {
      ok: false,
      error: await errorConElPermisoQueFalta(contexto, hecho.error, [
        "estadias.marcar_no_show",
        "estadias.marcar_no_show_anticipado",
      ]),
    };
  }, POR_UNA_ESTADIA);
}

export function cancelarLaEstadia(estadiaId: string, datos: FormData): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      cancelarLaHabitacion(dependencias, contexto, sucursalId, {
        estadiaId,
        motivo: textoDe(datos, "motivo"),
      }),
    POR_UNA_ESTADIA,
  );
}

/**
 * Vincula con el cliente (el que se acaba de crear en Clientes) todas las habitaciones de la reserva que aún no tienen uno (DEC-RES-048). Nada viene del navegador más que los dos ids: la
 * composición los valida como identificadores y el caso de uso decide el permiso, la empresa y la sucursal. Repetirla es inocuo (`yaEstaba`). Con éxito, la reserva y el Calendario se vuelven a pedir.
 */
export function vincularLaReservaConElClienteDeReservas(
  reservaId: string,
  parteId: string,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      vincularLaReservaConElCliente(dependencias, contexto, sucursalId, { reservaId, parteId }),
    POR_UNA_ESTADIA,
  );
}

/** Un campo opcional del formulario: vacío es «sin dato» (no viaja). */
const opcional = (datos: FormData, nombre: string): string | undefined => {
  const valor = textoDe(datos, nombre);
  return valor === "" ? undefined : valor;
};

/**
 * Modificar una habitación (DEC-RES-049). La estadía y la versión que se vio al abrir la ficha las liga la página con `.bind`; del formulario solo se leen los campos de cada ventana, por nombre. El importe
 * pactado, la nota y la habitación no se leen nunca (la composición conserva los de la estadía). Con éxito, la reserva y el Calendario se vuelven a pedir.
 */
export function editarLaHabitacionDeLaReserva(
  estadiaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      editarLaHabitacion(dependencias, contexto, sucursalId, {
        estadiaId,
        versionEsperada,
        titular: textoDe(datos, "titular"),
        telefono: opcional(datos, "telefono"),
        email: opcional(datos, "email"),
        documentoTipo: opcional(datos, "documentoTipo"),
        documentoNumero: opcional(datos, "documentoNumero"),
        adultos: textoDe(datos, "adultos"),
        menores: textoDe(datos, "menores"),
      }),
    POR_UNA_ESTADIA,
  );
}

export function reprogramarLaHabitacionDeLaReserva(
  estadiaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      reprogramarLaHabitacion(dependencias, contexto, sucursalId, {
        estadiaId,
        versionEsperada,
        entrada: textoDe(datos, "entrada"),
        salida: textoDe(datos, "salida"),
      }),
    POR_UNA_ESTADIA,
  );
}

export function cambiarElProductoDeLaHabitacionDeLaReserva(
  estadiaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      cambiarElProductoDeLaHabitacion(dependencias, contexto, sucursalId, {
        estadiaId,
        versionEsperada,
        armadoId: textoDe(datos, "armadoId"),
        camaId: opcional(datos, "camaId"),
      }),
    POR_UNA_ESTADIA,
  );
}

export function vincularLaHabitacionConElCliente(
  estadiaId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      vincularLaHabitacionConCliente(dependencias, contexto, sucursalId, {
        estadiaId,
        parteId: textoDe(datos, "parteId"),
      }),
    POR_UNA_ESTADIA,
  );
}

/** Los clientes para «Vincular cliente» y para nombrar el de cada habitación; `null` sin el permiso de Clientes o ante un fallo (la ficha se ve igual). */
export function cargarLosClientesDeLaReserva(
  contexto: ContextoOperativo,
): Promise<readonly ClienteDeLaReserva[] | null> {
  return clientesParaLaReserva(
    { consultas: web.consultasDeClientes, respuesta: dependenciasDeSesion.respuesta },
    contexto,
  );
}

/** La ficha que ya tiene el documento del titular, para proponerla; `null` sin permiso de Clientes, sin documento o si no hay. */
export function cargarLaFichaDelTitular(
  contexto: ContextoOperativo,
  titular: Readonly<{ documentoTipo: string | null; documentoNumero: string | null }>,
): Promise<ClienteDeLaReserva | null> {
  return fichaDelTitularDeLaReserva(
    { consultas: web.consultasDeClientes, respuesta: dependenciasDeSesion.respuesta },
    contexto,
    titular,
  );
}

/** Los conceptos que se vieron al abrir la ficha, con su importe: los liga la página. */
export type ConceptoVisto = Readonly<{ id: string; importe: string }>;

/** «Editar» el precio de una noche: solo viajan los conceptos cuyo importe cambió respecto de lo que se vio. */
export function ajustarElPrecioDeLaNoche(
  estadiaId: string,
  clave: string,
  vistos: readonly ConceptoVisto[],
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const cambios = vistos.flatMap((c) => {
    const importe = textoDe(datos, `importe-${c.id}`);
    return importe === c.importe ? [] : [{ renglonId: c.id, importe }];
  });
  return enLaSucursal(
    (contexto, sucursalId) =>
      ajustarElPrecio(dependencias, contexto, sucursalId, {
        estadiaId,
        id: clave,
        cambios,
        motivo: textoDe(datos, "motivo"),
      }),
    POR_UNA_ESTADIA,
  );
}

export function quitarElPrecioDeLaNoche(
  estadiaId: string,
  clave: string,
  renglonIds: readonly string[],
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      quitarElPrecio(dependencias, contexto, sucursalId, {
        estadiaId,
        id: clave,
        renglonIds,
        motivo: textoDe(datos, "motivo"),
      }),
    POR_UNA_ESTADIA,
  );
}

export function copiarElPrecioDeLaNoche(
  estadiaId: string,
  clave: string,
  noche: string,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      copiarElPrecio(dependencias, contexto, sucursalId, { estadiaId, id: clave, noche }),
    POR_UNA_ESTADIA,
  );
}

/** «Dar una noche de cortesía»: sin conceptos vistos, la noche no tenía precio. */
export function darLaCortesiaDeLaNoche(
  estadiaId: string,
  clave: string,
  noche: string,
  renglonIds: readonly string[],
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal(
    (contexto, sucursalId) =>
      darLaCortesia(dependencias, contexto, sucursalId, {
        estadiaId,
        id: clave,
        noche,
        renglonIds,
        motivo: textoDe(datos, "motivo"),
      }),
    POR_UNA_ESTADIA,
  );
}

/** Lo que se vio de una tarifa al abrir la ficha: lo liga la página. */
export type TarifaVista = Readonly<{
  tarifaId: string;
  visto: readonly Readonly<{ noche: string; total: string }>[];
}>;

/** El reparto de un total escrito a mano, ya con formato, antes de guardar. Solo lee: sin `revalidatePath`. */
export async function verElRepartoDeLaEstadia(
  estadiaId: string,
  total: string,
): Promise<RepartoParaLaVentana> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    return sucursal.ok
      ? verElReparto(dependencias, contexto, sucursal.dato, { estadiaId, total })
      : sucursal;
  });
  if (!respuesta.ok) return { tipo: "ERROR", error: respuesta.error };
  const reparto = respuesta.dato;
  if (reparto.tipo === "CERO") return reparto;
  return {
    tipo: "REPARTO",
    visto: reparto.noches,
    noches: reparto.noches.map((n) => ({
      fecha: fechaParaMostrar(civil(n.noche)),
      importe: formatearImporte(n.total),
    })),
    totalParaMostrar: formatearImporte(reparto.total),
  };
}

/** El reparto que viaja con «Guardar»; si no se entiende, va vacío y la entrada lo rechaza. */
function repartoVisto(texto: string): unknown {
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    return undefined;
  }
}

/** «Poner precio»: con la tarifa elegida y lo que se vio noche por noche, o con el total escrito a mano. */
export function ponerElPrecioDeLaEstadia(
  estadiaId: string,
  clave: string,
  tarifas: readonly TarifaVista[],
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const tarifa = tarifas.find((t) => t.tarifaId === textoDe(datos, "tarifaId"));
  return enLaSucursal(
    (contexto, sucursalId) =>
      ponerElPrecio(dependencias, contexto, sucursalId, {
        estadiaId,
        id: clave,
        ...(textoDe(datos, "motivo") === "" ? {} : { motivo: textoDe(datos, "motivo") }),
        ...(tarifa === undefined
          ? { total: textoDe(datos, "total"), visto: repartoVisto(textoDe(datos, "visto")) }
          : { tarifaId: tarifa.tarifaId, visto: tarifa.visto }),
      }),
    POR_UNA_ESTADIA,
  );
}
