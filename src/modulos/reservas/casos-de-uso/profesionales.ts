import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreDeProfesionalDesdeTexto } from "../../../primitivas/texto/nombre-de-profesional";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { Profesional } from "../persistencia/repositorio-de-profesionales";
import { dejarConstancia, ES_UUID, exigirLaSucursal, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;
export type SalidaDeProfesional = Readonly<{ profesional: Profesional; yaEstaba: boolean }>;

/** `recurso_nombre_uk` y `recurso_de_agenda_persona_uk` son compartidas con las habitaciones y las mesas: acá se dicen como lo que son. */
const conLosNombresDeAca = <S>(r: R<S>): R<S> =>
  !r.ok && r.error === "HABITACION_YA_EXISTE" ? err("PROFESIONAL_YA_EXISTE") : r;

const usuario = (personaId: string | null | undefined): string | null =>
  personaId === undefined || personaId === null || personaId === ""
    ? null
    : personaId.toLowerCase();

export type EntradaDeCrearProfesional = Readonly<{
  /** Lo genera la pantalla por intento: es el id del recurso y la clave de idempotencia del alta. */
  id: string;
  sucursalId: string;
  nombre: string;
  /** Su usuario, si tiene. */
  personaId?: string | null | undefined;
}>;

/** Cargar un profesional (guard `turnos.configurar`). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve el ya cargado; el mismo id con otro contenido, `CLAVE_REUTILIZADA`. */
export function armarCrearProfesional(dependencias: DependenciasDeReservas) {
  return async function crearProfesional(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearProfesional,
  ): Promise<R<SalidaDeProfesional>> {
    const { empresaId } = contexto;
    const personaId = usuario(entrada.personaId);
    if (
      !ES_UUID.test(entrada.id) ||
      !ES_UUID.test(entrada.sucursalId) ||
      (personaId !== null && !ES_UUID.test(personaId))
    ) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const nombre = nombreDeProfesionalDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    const resultado = traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeProfesional>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.configurar");
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
          if (!alcance.ok) return alcance;
          const hoy = hoyDelPedido(contexto);
          if (!hoy.ok) return hoy;
          const pedido = {
            id: entrada.id,
            sucursalId: entrada.sucursalId.toLowerCase(),
            nombre: nombre.valor,
            personaId,
          };
          const yaCargado = async (): Promise<R<SalidaDeProfesional> | null> => {
            const p = await tx.profesionales.porId(empresaId, entrada.id);
            if (p === null) return null;
            const igual =
              p.sucursalId === pedido.sucursalId &&
              p.nombre === pedido.nombre &&
              p.personaId === pedido.personaId;
            return igual ? ok({ profesional: p, yaEstaba: true }) : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCargado();
          if (repetido !== null) return repetido;
          const escrito = await tx.profesionales.insertar(empresaId, {
            ...pedido,
            activoDesde: hoy.valor,
            creadoPor: previo.valor.persona,
            dadoDeAltaEn: contexto.ahora,
          });
          // El id ya es de un recurso que no es un profesional que se vea (una habitación, o de otra empresa).
          if (!escrito) return (await yaCargado()) ?? err("CLAVE_REUTILIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "PROFESIONAL_CREADO",
            entidad: "recurso_de_agenda",
            entidadId: entrada.id,
            despues: {
              sucursalId: pedido.sucursalId,
              nombre: pedido.nombre,
              personaId: pedido.personaId,
            },
          });
          return ok({ profesional: pedido, yaEstaba: false });
        },
      ),
      ["HABITACION_YA_EXISTE", "PERSONA_YA_ES_PROFESIONAL", "PERSONA_NO_ENCONTRADA"],
    );
    return conLosNombresDeAca<SalidaDeProfesional>(resultado);
  };
}

export type EntradaDeVincularUsuario = Readonly<{
  recursoId: string;
  /** `null`: sin usuario. */
  personaId: string | null;
}>;

/** Decir qué usuario es ese profesional (guard `turnos.configurar`): decide qué agenda es «la propia». Es «dejarlo así»: repetirlo no escribe ni audita. */
export function armarVincularUsuarioDeProfesional(dependencias: DependenciasDeReservas) {
  return async function vincularUsuarioDeProfesional(
    contexto: ContextoOperativo,
    entrada: EntradaDeVincularUsuario,
  ): Promise<R<SalidaDeProfesional>> {
    const { empresaId } = contexto;
    const personaId = usuario(entrada.personaId);
    if (!ES_UUID.test(entrada.recursoId) || (personaId !== null && !ES_UUID.test(personaId))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeProfesional>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.configurar");
          if (!previo.ok) return previo;
          const antes = await tx.profesionales.porId(empresaId, entrada.recursoId);
          if (antes === null) return err("RECURSO_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, antes.sucursalId);
          if (!alcance.ok) return alcance;
          if (antes.personaId === personaId) return ok({ profesional: antes, yaEstaba: true });
          await tx.profesionales.vincularUsuario(empresaId, antes.id, personaId);
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "PROFESIONAL_VINCULADO",
            entidad: "recurso_de_agenda",
            entidadId: antes.id,
            antes: { personaId: antes.personaId },
            despues: { personaId },
          });
          return ok({ profesional: { ...antes, personaId }, yaEstaba: false });
        },
      ),
      ["PERSONA_YA_ES_PROFESIONAL", "PERSONA_NO_ENCONTRADA"],
    );
  };
}
