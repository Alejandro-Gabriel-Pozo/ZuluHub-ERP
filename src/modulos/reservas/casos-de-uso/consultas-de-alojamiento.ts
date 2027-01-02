import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeCancelacionDesdeTexto } from "../../../primitivas/texto/motivo-de-cancelacion-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  datosDeConsulta,
  transicionDeConsultaPermitida,
  type EstadoDeConsulta,
  type PedidoDeConsulta,
} from "../dominio/consulta-de-alojamiento";
import type { ConsultaDeAlojamiento } from "../persistencia/repositorio-de-consultas";
import { dejarConstancia, ES_UUID, exigirLaSucursal, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCargarConsulta = PedidoDeConsulta &
  Readonly<{
    /** Lo genera la pantalla por intento: es el id de la consulta y la clave de idempotencia. */
    id: string;
    sucursalId: string;
  }>;
export type SalidaDeCargarConsulta = Readonly<{
  consulta: ConsultaDeAlojamiento;
  yaExistia: boolean;
}>;

const CAMPOS_DEL_PEDIDO = [
  "sucursalId",
  "nombre",
  "telefono",
  "email",
  "entrada",
  "salida",
  "adultos",
  "menores",
  "mensaje",
] as const;

/**
 * Cargar en el mostrador una consulta que llegó por teléfono o en persona (guard `consultas.atender`; la sucursal en el
 * alcance). No retiene nada. Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve la ya cargada sin escribir.
 */
export function armarCargarConsulta(dependencias: DependenciasDeReservas) {
  return async function cargarConsulta(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarConsulta,
  ): Promise<R<SalidaDeCargarConsulta>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.sucursalId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    const sucursalId = entrada.sucursalId.toLowerCase();
    // Lo que el dominio deje pasar y la base no admita sale como el dato a revisar, no como una falla.
    const escrito = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCargarConsulta>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, "consultas.atender");
        if (!previo.ok) return previo;
        const alcance = await exigirLaSucursal(tx, contexto, sucursalId);
        if (!alcance.ok) return alcance;
        // La repetición se mira antes de validar fechas: un reintento de ayer no pasa a ser «fecha en el pasado».
        const hecha = await tx.consultas.porId(empresaId, entrada.id);
        const datos = datosDeConsulta(entrada, hecha === null ? hoy.valor : hecha.entrada);
        if (!datos.ok) return hecha === null ? datos : err("CLAVE_REUTILIZADA");
        const pedido = { ...datos.valor, sucursalId };
        const repetida = (existente: ConsultaDeAlojamiento): R<SalidaDeCargarConsulta> =>
          CAMPOS_DEL_PEDIDO.every((campo) => existente[campo] === pedido[campo])
            ? ok({ consulta: existente, yaExistia: true })
            : err("CLAVE_REUTILIZADA");
        if (hecha !== null) return repetida(hecha);
        const escrita = await tx.consultas.insertar(empresaId, {
          id: entrada.id,
          ...pedido,
          creadaPor: previo.valor.persona,
          recibidaEn: contexto.ahora,
        });
        const consulta = await tx.consultas.porId(empresaId, entrada.id);
        // No escribió y no se ve: el id es de otra empresa.
        if (consulta === null) return err("CLAVE_REUTILIZADA");
        if (!escrita) return repetida(consulta);
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "CONSULTA_CARGADA",
          entidad: "consulta",
          entidadId: entrada.id,
          // Sin datos de la persona: la auditoría no se anonimiza.
          despues: {
            sucursalId,
            estado: "NUEVA",
            entrada: pedido.entrada,
            salida: pedido.salida,
            adultos: pedido.adultos,
            menores: pedido.menores,
          },
        });
        return ok({ consulta, yaExistia: false });
      },
    );
    return traducirErrores(escrito, ["CONTACTO_INVALIDO", "TITULAR_INVALIDO", "NOTA_INVALIDA"]);
  };
}

export type SalidaDeCambiarConsulta = Readonly<{
  consulta: ConsultaDeAlojamiento;
  yaEstaba: boolean;
}>;

/** El cambio de estado con la consulta tomada: dos a la vez van de a uno y el segundo ve lo que hizo el primero. */
function cambiarEstado(
  dependencias: DependenciasDeReservas,
  contexto: ContextoOperativo,
  consultaId: string,
  hacia: EstadoDeConsulta,
  motivo: string | null,
  versionVista: number,
): Promise<R<SalidaDeCambiarConsulta>> {
  const { empresaId } = contexto;
  return dependencias.transacciones.ejecutar(
    { contexto },
    async (tx): Promise<R<SalidaDeCambiarConsulta>> => {
      const previo = await prepararCaso(tx, contexto, dependencias.reglas, "consultas.atender");
      if (!previo.ok) return previo;
      const actual = await tx.consultas.bloquear(empresaId, consultaId);
      if (actual === null) return err("CONSULTA_NO_ENCONTRADA");
      const alcance = await exigirLaSucursal(tx, contexto, actual.sucursalId);
      if (!alcance.ok) return alcance;
      if (actual.estado === hacia) return ok({ consulta: actual, yaEstaba: true });
      // Con una pantalla vieja no se revive una descartada ni se pisa lo que hizo otra persona.
      if (actual.version !== versionVista) return err("CONSULTA_CAMBIADA");
      if (!transicionDeConsultaPermitida(actual.estado, hacia)) {
        return err("TRANSICION_NO_PERMITIDA");
      }
      // Una consulta cerrada no retiene nada: se libera antes de cerrarla (la base lo exige).
      const liberadas =
        hacia === "DESCARTADA"
          ? await tx.consultas.liberarRetenciones(empresaId, consultaId, contexto.ahora)
          : 0;
      await tx.consultas.cambiarEstado(empresaId, consultaId, {
        estado: hacia,
        motivoDeDescarte: motivo,
      });
      await dejarConstancia(tx, contexto, previo.valor.persona, {
        accion: hacia === "DESCARTADA" ? "CONSULTA_DESCARTADA" : "CONSULTA_EN_SEGUIMIENTO",
        entidad: "consulta",
        entidadId: consultaId,
        antes: { estado: actual.estado },
        despues: {
          estado: hacia,
          ...(liberadas === 0 ? {} : { retencionesLiberadas: liberadas }),
        },
      });
      const consulta = await tx.consultas.porId(empresaId, consultaId);
      if (consulta === null) throw new Error("la consulta recién cambiada no se lee");
      return ok({ consulta, yaEstaba: false });
    },
  );
}

/** Marcar que alguien se está ocupando (también retoma una descartada). */
export function armarSeguirConsulta(dependencias: DependenciasDeReservas) {
  return async function seguirConsulta(
    contexto: ContextoOperativo,
    entrada: Readonly<{ consultaId: string; version: number }>,
  ): Promise<R<SalidaDeCambiarConsulta>> {
    if (!ES_UUID.test(entrada.consultaId)) return err("IDENTIFICADOR_INVALIDO");
    return cambiarEstado(
      dependencias,
      contexto,
      entrada.consultaId,
      "EN_SEGUIMIENTO",
      null,
      entrada.version,
    );
  };
}

/** Descartar, con motivo opcional. No borra: queda en la lista de descartadas. */
export function armarDescartarConsulta(dependencias: DependenciasDeReservas) {
  return async function descartarConsulta(
    contexto: ContextoOperativo,
    entrada: Readonly<{ consultaId: string; version: number; motivo?: string | undefined }>,
  ): Promise<R<SalidaDeCambiarConsulta>> {
    if (!ES_UUID.test(entrada.consultaId)) return err("IDENTIFICADOR_INVALIDO");
    let motivo: string | null = null;
    if (entrada.motivo !== undefined && entrada.motivo.trim() !== "") {
      const leido = motivoDeCancelacionDesdeTexto(entrada.motivo);
      if (!leido.ok) return err("MOTIVO_INVALIDO");
      motivo = leido.valor;
    }
    return cambiarEstado(
      dependencias,
      contexto,
      entrada.consultaId,
      "DESCARTADA",
      motivo,
      entrada.version,
    );
  };
}
