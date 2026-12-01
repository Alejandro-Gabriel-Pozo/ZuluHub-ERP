import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Servicio } from "../persistencia/repositorio-de-servicios";
import {
  exigirAlcance,
  exigirJornadaAbierta,
  exigirUuid,
  jornadaPorReloj,
  prepararComando,
  traducir,
} from "./comun";
import type { DependenciasDeVentas, TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";

type R<S> = Resultado<S, ErrorDeVentas>;

export type EntradaDeAbrirServicio = Readonly<{
  /** Lo manda la pantalla: es la clave de idempotencia de la apertura (un doble toque es un solo servicio). */
  servicioId: string;
  sucursalId: string;
}>;

export type SalidaDeAbrirServicio = Readonly<{
  servicioId: string;
  numero: number;
  fechaNegocio: string;
  /** `true` si lo que se devuelve ya existía: el mismo pedido repetido o el servicio que ya estaba abierto en la sucursal. */
  yaExistia: boolean;
}>;

const salida = (s: Servicio, yaExistia: boolean): SalidaDeAbrirServicio => ({
  servicioId: s.id,
  numero: s.numero,
  fechaNegocio: s.fechaNegocio,
  yaExistia,
});

/**
 * `abrirServicio` (SAL-SRV, D1 y D7). Una transacción serializable: guard (`servicio.abrir`), la empresa opera, la sucursal existe, está activa y en el alcance
 * de quien pide, y la jornada está abierta (`JORNADA_EN_AUDITORIA` / `JORNADA_CERRADA`); recién ahí crea el siguiente servicio de la jornada (1, 2, …) ABIERTO, con la
 * fecha de negocio por reloj. El `servicioId` lo manda la pantalla: repetir el pedido devuelve el mismo servicio (`yaExistia`); el mismo id con otra sucursal es
 * `SERVICIO_ID_EN_USO`. Con otro servicio ya abierto en la sucursal devuelve ESE (`yaExistia`): nunca hay dos abiertos (la única parcial de la base lo impone aunque este
 * código fallara). Audita `SERVICIO_ABIERTO` en la misma transacción.
 */
async function abrir(
  tx: TxDeVentas,
  dependencias: DependenciasDeVentas,
  contexto: ContextoOperativo,
  entrada: EntradaDeAbrirServicio,
): Promise<R<SalidaDeAbrirServicio>> {
  const persona = await prepararComando(tx, contexto, dependencias.reglas, ["servicio.abrir"]);
  if (!persona.ok) return persona;
  const { empresaId } = contexto;
  const ids = exigirUuid(entrada.servicioId, entrada.sucursalId);
  if (!ids.ok) return ids;
  const sucursal = sucursalId(entrada.sucursalId);
  const alcance = await exigirAlcance(tx, contexto, sucursal);
  if (!alcance.ok) return alcance;
  const fila = await tx.sucursales.obtener(empresaId, sucursal);
  if (fila === null) return err("SUCURSAL_NO_ENCONTRADA");
  if (!fila.activa) return err("SUCURSAL_INACTIVA");

  const guardado = await tx.servicios.obtener(empresaId, entrada.servicioId);
  if (guardado !== null) {
    return guardado.sucursalId === sucursal
      ? ok(salida(guardado, true))
      : err("SERVICIO_ID_EN_USO");
  }
  const abierto = await tx.servicios.abiertoDeLaSucursal(empresaId, sucursal, "VER");
  if (abierto !== null) return ok(salida(abierto, true));

  // Con una caja de la sucursal cerrándose no se abre un servicio nuevo (D6): el cierre de la caja mira a su vez el servicio abierto, así que dos que se pisan, una pierde.
  if (await tx.sesiones.hayEnCierre(empresaId, sucursal)) return err("CAJA_EN_CIERRE");
  const fecha = await jornadaPorReloj(tx, contexto, sucursal);
  if (!fecha.ok) return fecha;
  const jornada = await exigirJornadaAbierta(tx, contexto, sucursal, fecha.valor);
  if (!jornada.ok) return jornada;
  const numero = await tx.servicios.siguienteNumero(empresaId, sucursal, fecha.valor);
  await tx.servicios.insertar(empresaId, {
    id: entrada.servicioId,
    sucursalId: sucursal,
    fechaNegocio: fecha.valor,
    numero,
    abiertoPor: persona.valor,
    abiertoEn: contexto.ahora,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona.valor,
    accion: "SERVICIO_ABIERTO",
    entidad: "servicio_de_sucursal",
    entidadId: entrada.servicioId,
    despues: { sucursalId: sucursal, fechaNegocio: fecha.valor, numero },
  });
  return ok({
    servicioId: entrada.servicioId,
    numero,
    fechaNegocio: fecha.valor,
    yaExistia: false,
  });
}

export function armarAbrirServicio(dependencias: DependenciasDeVentas) {
  return async function abrirServicio(
    contexto: ContextoOperativo,
    entrada: EntradaDeAbrirServicio,
  ): Promise<R<SalidaDeAbrirServicio>> {
    const resultado = traducir(
      await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
        abrir(tx, dependencias, contexto, entrada),
      ),
    );
    if (resultado.ok || resultado.error !== "SERVICIO_YA_ABIERTO") return resultado;
    // Dos aperturas simultáneas de la misma sucursal: la segunda perdió por la única de la base y su transacción se revirtió; se devuelve el servicio que ganó (a lo sumo
    // uno abierto por sucursal), que es lo que hubiera devuelto la segunda si hubiera llegado después.
    return dependencias.transacciones.ejecutar(
      { contexto, soloLectura: true, aislamiento: "read committed" },
      async (tx) => {
        const ganador = await tx.servicios.abiertoDeLaSucursal(
          contexto.empresaId,
          sucursalId(entrada.sucursalId),
          "VER",
        );
        return ganador === null ? err("SERVICIO_YA_ABIERTO") : ok(salida(ganador, true));
      },
    );
  };
}
