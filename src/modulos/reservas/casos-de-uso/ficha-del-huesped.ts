import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearRegistroDePartes } from "../../clientes/publico";
import { esLaMismaPersona } from "../dominio/misma-persona";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import { dejarConstancia, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import { fichasParecidasEnTx } from "./fichas-parecidas";

/**
 * La ficha del huésped (DEC-RES-105): al registrar la entrada o al cargar el documento de quien ya está en la casa, en la MISMA transacción que ese cambio. La ficha es un cliente (`parte`) del directorio; la crea su puerto (`crearEnTx`), así las
 * reglas de documento y la unicidad por empresa viven una sola vez. Sin documento NO se crea (no habría con qué reconocerlo y las fichas no se unen ni se borran). NUNCA traba la entrada: lo que no se puede resolver queda como `SIN_FICHA` con su motivo. Nunca pisa datos de una ficha que
 * ya existe ni la vincula sola: la propone. Concurrencia: dos entradas a la vez con el mismo documento chocan en `parte_documento_uk`; la que pierde se reintenta y recibe la propuesta.
 * Idempotencia: la clave del alta es la estadía, y una estadía ya vinculada no vuelve a escribir.
 */
export type FichaDelHuesped =
  | Readonly<{ estado: "VINCULADA"; parteId: string; nueva: boolean }>
  /** Ya hay una ficha con ese documento: la persona confirma con «Vincular cliente». */
  | Readonly<{ estado: "PROPUESTA"; parteId: string }>
  | Readonly<{
      estado: "SIN_FICHA";
      motivo:
        "SIN_DOCUMENTO" | "SIN_PERMISO" | "FALTA_PAIS" | "FICHA_INACTIVA" | "DATOS_INCOMPLETOS";
    }>;

const sinFicha = (motivo: Extract<FichaDelHuesped, { estado: "SIN_FICHA" }>["motivo"]) =>
  ({ estado: "SIN_FICHA", motivo }) as const;

/** La ficha que la estadía ya tiene, sin escribir nada. */
export function fichaYaVinculada(estadia: Estadia): FichaDelHuesped | null {
  return estadia.parteId === null
    ? null
    : { estado: "VINCULADA", parteId: estadia.parteId, nueva: false };
}

export async function fichaDelHuespedEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  persona: PersonaId,
  estadia: Estadia,
): Promise<FichaDelHuesped> {
  const vinculada = fichaYaVinculada(estadia);
  if (vinculada !== null) return vinculada;
  const { documentoTipo, documentoNumero } = estadia;
  if (documentoTipo === null || documentoNumero === null) return sinFicha("SIN_DOCUMENTO");
  // La estadía no guarda el país, y un pasaporte se identifica por país y número: se crea desde «Crear cliente», donde se carga el país.
  if (documentoTipo === "PASAPORTE") return sinFicha("FALTA_PAIS");
  return crearYVincular(tx, contexto, reglas, persona, estadia, {
    tipo: documentoTipo,
    numero: documentoNumero,
  });
}

/** El alta del huésped en el directorio y su vínculo con la estadía. La clave del alta es la estadía: repetirlo no crea otra ficha. */
async function crearYVincular(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  persona: PersonaId,
  estadia: Estadia,
  documento: Readonly<{ tipo: string; numero: string }> | null,
): Promise<FichaDelHuesped> {
  // Vincular es «editar la estadía»; el alta de la ficha exige además `partes.crear` (lo pide el puerto).
  const puede = await prepararCaso(tx, contexto, reglas, "estadias.editar");
  if (!puede.ok) return sinFicha("SIN_PERMISO");

  const alta = await crearRegistroDePartes().crearEnTx(tx, contexto, reglas, {
    idempotencia: estadia.id,
    roles: ["CUSTOMER"],
    naturaleza: "HUMANA",
    nombre: estadia.titular,
    telefono: estadia.telefono,
    email: estadia.email,
    ...(documento === null ? {} : { documento }),
  });
  if (!alta.ok) {
    const error = alta.error;
    // Un rechazo del guard (sin el permiso, sin el módulo de clientes o la empresa no opera) es «no puede»; los demás rechazos son por los datos.
    if (error === "CLAVE_REUTILIZADA") return sinFicha("DATOS_INCOMPLETOS");
    if (typeof error === "string" || !("error" in error)) return sinFicha("SIN_PERMISO");
    if (error.error === "DOCUMENTO_YA_REGISTRADO" && error.parteId !== null) {
      return { estado: "PROPUESTA", parteId: error.parteId };
    }
    if (error.error === "PARTE_INACTIVA_CON_ESE_DOCUMENTO") return sinFicha("FICHA_INACTIVA");
    return sinFicha("DATOS_INCOMPLETOS");
  }

  const parteId = alta.valor.parteId;
  const hecho = await tx.estadias.vincularConCliente(contexto.empresaId, estadia.id, parteId);
  // Con la estadía tomada FOR UPDATE y sin cliente, otro resultado es imposible: no se confirma una entrada con la ficha a medias.
  if (hecho !== "VINCULADA")
    throw new Error("reservas: la ficha recién creada no se pudo vincular");
  await dejarConstancia(tx, contexto, persona, {
    accion: "ESTADIA_VINCULADA_CON_CLIENTE",
    entidad: "estadia",
    entidadId: estadia.id,
    antes: { parteId: null },
    despues: { parteId, sucursalId: estadia.sucursalId },
  });
  return { estado: "VINCULADA", parteId, nueva: true };
}

/**
 * La ficha para cobrarle a quien todavía no tiene cliente (DEC-RES-138): con documento argentino, la regla de siempre (`fichaDelHuespedEnTx`); sin documento o con pasaporte se crea acá con lo mínimo
 * (nombre, teléfono y correo). Nunca vincula sola por parecido: atarle plata a la ficha de otra persona es peor que una ficha repetida; las parecidas se avisan y elige la persona (`fichas-parecidas.ts`).
 * Si el documento ya es de otra ficha no la vincula sola: la propone. Va en la transacción del cobro: si el cobro no entra, no queda ficha.
 */
async function fichaParaCobrarEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  persona: PersonaId,
  estadia: Estadia,
): Promise<FichaDelHuesped> {
  const conDocumento = await fichaDelHuespedEnTx(tx, contexto, reglas, persona, estadia);
  if (
    conDocumento.estado !== "SIN_FICHA" ||
    (conDocumento.motivo !== "SIN_DOCUMENTO" && conDocumento.motivo !== "FALTA_PAIS")
  ) {
    return conDocumento;
  }
  return crearYVincular(tx, contexto, reglas, persona, estadia, null);
}

type ErrorAlBuscarAQuienCobrar =
  | "SIN_PERMISO"
  | "CLIENTE_NO_IDENTIFICADO"
  | "DOCUMENTO_DE_OTRA_FICHA"
  | "CLIENTES_DISTINTOS_EN_LA_RESERVA"
  | "HAY_FICHAS_PARECIDAS"
  | "FICHA_ELEGIDA_NO_DISPONIBLE";

/** Lo que eligió la persona ante las fichas parecidas: una de ellas (su id) o una nueva. Sin fichas para elegir, no viene. */
export type EleccionDeFicha = string;
export const FICHA_NUEVA = "NUEVA";

/**
 * A quién cobrarle una estadía sin cliente. Primero las otras habitaciones de la reserva de la MISMA persona (`esLaMismaPersona`): si alguna ya tiene cliente, es ese; si hay dos distintos, no se
 * elige. Si ninguna, se arma la ficha (`fichaParaCobrarEnTx`). El cliente queda solo en las habitaciones sin cliente de esa persona: las de otro titular no se tocan, porque el vínculo no se cambia.
 * Con fichas parecidas y sin `eleccion` no cobra (`HAY_FICHAS_PARECIDAS`); una elegida que ya no es parecida, o un cliente que apareció mientras tanto, es `FICHA_ELEGIDA_NO_DISPONIBLE`.
 * Quien llama ya tomó las estadías de la reserva (`bloquearLasDeLaReserva`). Vincular pide `estadias.editar` y el alta, además, `partes.crear`.
 */
export async function clienteParaCobrarEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  persona: PersonaId,
  estadia: Estadia,
  eleccion: EleccionDeFicha | undefined,
): Promise<Resultado<string, ErrorAlBuscarAQuienCobrar>> {
  const puede = await prepararCaso(tx, contexto, reglas, "estadias.editar");
  if (!puede.ok) return err("SIN_PERMISO");
  const reservaId = estadia.reservaId;
  const suyas = (
    reservaId === null ? [] : await tx.estadias.delaReserva(contexto.empresaId, reservaId)
  ).filter((h) => h.id !== estadia.id && esLaMismaPersona(h, estadia));
  const clientes = [...new Set(suyas.flatMap((h) => (h.parteId === null ? [] : [h.parteId])))];
  if (clientes.length > 1) return err("CLIENTES_DISTINTOS_EN_LA_RESERVA");
  let parteId = clientes[0];
  // Lo que la persona eligió se miró sin cliente: si ya hay uno y no es ese, lo que vio cambió.
  if (parteId !== undefined && eleccion !== undefined && eleccion !== parteId) {
    return err("FICHA_ELEGIDA_NO_DISPONIBLE");
  }
  if (parteId === undefined && eleccion !== FICHA_NUEVA) {
    const parecidas = await fichasParecidasEnTx(tx, contexto, reglas, estadia);
    if (eleccion !== undefined) {
      if (!parecidas.some((f) => f.parteId === eleccion)) return err("FICHA_ELEGIDA_NO_DISPONIBLE");
      parteId = eleccion;
    } else if (parecidas.length > 0) {
      return err("HAY_FICHAS_PARECIDAS");
    }
  }
  if (parteId === undefined) {
    const ficha = await fichaParaCobrarEnTx(tx, contexto, reglas, persona, estadia);
    if (ficha.estado === "PROPUESTA") return err("DOCUMENTO_DE_OTRA_FICHA");
    if (ficha.estado === "SIN_FICHA") {
      return err(ficha.motivo === "SIN_PERMISO" ? "SIN_PERMISO" : "CLIENTE_NO_IDENTIFICADO");
    }
    parteId = ficha.parteId;
  }
  // La ficha nueva ya quedó en esta habitación al crearse («ya estaba»); falta esta si el cliente vino de otra, y las demás de la misma persona.
  for (const e of [estadia, ...suyas.filter((h) => h.parteId === null)]) {
    const hecho = await tx.estadias.vincularConCliente(contexto.empresaId, e.id, parteId);
    if (hecho === "YA_ESTABA") continue;
    // Con las estadías tomadas y sin cliente, otro resultado es imposible.
    if (hecho !== "VINCULADA") throw new Error("reservas: una habitación no se pudo vincular");
    await dejarConstancia(tx, contexto, persona, {
      accion: "ESTADIA_VINCULADA_CON_CLIENTE",
      entidad: "estadia",
      entidadId: e.id,
      antes: { parteId: null },
      despues: { parteId, sucursalId: e.sucursalId },
    });
  }
  return ok(parteId);
}

/**
 * Al corregir los datos: si quien ya está en la casa carga o cambia su documento y no tiene ficha, se arma. Devuelve la estadía vigente (vincular le sube la versión).
 */
export async function conLaFichaDelDocumento(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  persona: PersonaId,
  { antes, despues }: Readonly<{ antes: Estadia; despues: Estadia }>,
): Promise<Estadia> {
  const cargoDocumento =
    despues.documentoTipo !== antes.documentoTipo ||
    despues.documentoNumero !== antes.documentoNumero;
  if (despues.estado !== "EN_CASA" || !cargoDocumento) return despues;
  const ficha = await fichaDelHuespedEnTx(tx, contexto, reglas, persona, despues);
  if (ficha.estado !== "VINCULADA") return despues;
  const vigente = await tx.estadias.porId(contexto.empresaId, despues.id);
  if (vigente === null) throw new Error("reservas: la estadía vinculada no se pudo releer");
  return vigente;
}
