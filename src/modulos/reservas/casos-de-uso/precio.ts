import type { ContextoOperativo } from "../../../contexto/contexto";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { estaAbierta } from "../dominio/estadias";
import { esCero, importeDeRenglon, nochesSinPrecio } from "../dominio/precio-pactado";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { DatosDelRenglon, Renglon, TipoDePacto } from "../persistencia/repositorio-de-precio";
import { ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { estadiaBloqueada } from "./estadias";
import {
  accionDelPrecio,
  constanciaDePrecio,
  exigirElPermiso,
  leerElMotivo,
  leerElPrecio,
  leerLaCortesia,
  pactarEnTx,
  precioActual,
  type PrecioPedido,
  type SalidaDePrecio,
} from "./precio-en-tx";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/** Los errores de la base que forman parte del contrato de las operaciones de precio. */
const DE_LA_BASE = [
  "PRODUCTO_NO_VENDIBLE",
  "IMPORTE_INVALIDO",
  "MOTIVO_INVALIDO",
  "CORTESIA_SIN_MOTIVO",
  "ESTADIA_CERRADA",
] as const;

export type EntradaDePactarPrecio = PrecioPedido & Readonly<{ estadiaId: string }>;

/**
 * Pactar el precio de las noches que todavía no lo tienen (las elige el servidor). Con `tarifaId`, el importe lo cotiza el servidor (guard `estadias.pactar_precio`, además de `tarifas.ver`);
 * con `productoId` y `total`, es un precio escrito a mano (guard `estadias.ajustar_precio`) repartido entre las noches con el resto en la última. La estadía tiene que estar abierta.
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): la misma clave y el mismo pedido no escriben; con otro pedido, `CLAVE_REUTILIZADA`. Concurrencia: la estadía se toma `FOR UPDATE` y la base no deja
 * dos renglones vigentes iguales.
 */
export function armarPactarPrecio(dependencias: DependenciasDeReservas) {
  return async function pactarPrecio(
    contexto: ContextoOperativo,
    entrada: EntradaDePactarPrecio,
  ): Promise<R<SalidaDePrecio>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    const precio = leerElPrecio(entrada);
    if (!precio.ok) return precio;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDePrecio>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            accionDelPrecio(precio.valor),
          );
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          return pactarEnTx(
            tx,
            contexto,
            dependencias.reglas,
            previo.valor.persona,
            actual.valor,
            precio.valor,
          );
        },
      ),
      DE_LA_BASE,
    );
  };
}

/** Lo que se hace sobre renglones que ya existen: la estadía tomada, la repetición por clave y la estadía con precio posible. */
async function prepararSobreRenglones(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadiaId: string,
  clave: string,
  huella: string,
): Promise<R<Readonly<{ estadia: Estadia; repetida: SalidaDePrecio | null }>>> {
  const actual = await estadiaBloqueada(tx, contexto, estadiaId);
  if (!actual.ok) return actual;
  const estadia = actual.valor;
  const previo = await tx.renglonesPactados.pactoPorId(contexto.empresaId, clave);
  if (previo !== null) {
    return previo.huella === huella
      ? ok({ estadia, repetida: await precioActual(tx, contexto, estadia.id, true) })
      : err("CLAVE_REUTILIZADA");
  }
  // Una finalizada todavía se puede ajustar (la cuenta de la estadía se cierra después); una cancelada o sin presentarse no tiene precio.
  if (estadia.estado === "CANCELADA" || estadia.estado === "NO_SHOW") return err("ESTADIA_CERRADA");
  return ok({ estadia, repetida: null });
}

/** Los renglones pedidos, todos vigentes: uno que ya se anuló es que otro se adelantó (`VERSION_DESACTUALIZADA`); uno que no es de la estadía no existe. */
async function vigentesPedidos(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadiaId: string,
  ids: readonly string[],
): Promise<R<readonly Renglon[]>> {
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadiaId);
  const pedidos: Renglon[] = [];
  for (const id of ids) {
    const renglon = vigentes.find((r) => r.id === id);
    if (renglon === undefined) {
      return (await tx.renglonesPactados.existe(contexto.empresaId, estadiaId, id))
        ? err("VERSION_DESACTUALIZADA")
        : err("RENGLON_NO_ENCONTRADO");
    }
    pedidos.push(renglon);
  }
  return ok(pedidos);
}

/** Cierra una operación de precio: el pacto (con su clave), la anulación de lo viejo y, si hay, los renglones nuevos; todo en la transacción. */
async function reemplazarEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: Parameters<typeof constanciaDePrecio>[2],
  operacion: Readonly<{
    clave: string;
    huella: string;
    tipo: Extract<TipoDePacto, "AJUSTAR" | "QUITAR">;
    motivo: string;
    estadia: Estadia;
    viejos: readonly Renglon[];
    nuevos: readonly DatosDelRenglon[];
  }>,
): Promise<R<SalidaDePrecio>> {
  const { estadia } = operacion;
  const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
  const pactoId = await tx.renglonesPactados.insertarPacto(contexto.empresaId, {
    id: operacion.clave,
    sucursalId: estadia.sucursalId,
    estadiaId: estadia.id,
    tipo: operacion.tipo,
    huella: operacion.huella,
    motivo: operacion.motivo,
    hechoPor: persona,
    hechoEn: contexto.ahora,
  });
  if (pactoId === undefined) return err("CLAVE_REUTILIZADA");
  const anulados = await tx.renglonesPactados.anular(
    contexto.empresaId,
    estadia.id,
    operacion.viejos.map((r) => r.id),
    { pactoId, motivo: operacion.tipo === "AJUSTAR" ? "AJUSTE" : "QUITADO" },
  );
  if (anulados !== operacion.viejos.length) return err("VERSION_DESACTUALIZADA");
  await tx.renglonesPactados.insertarRenglones(
    contexto.empresaId,
    estadia,
    pactoId,
    operacion.nuevos,
  );
  await constanciaDePrecio(tx, contexto, persona, {
    accion: operacion.tipo === "AJUSTAR" ? "PRECIO_AJUSTADO" : "PRECIO_QUITADO",
    pactoId,
    estadia,
    totalAntes,
    motivo: operacion.motivo,
  });
  return ok(await precioActual(tx, contexto, estadia.id, false));
}

export type CambioDeRenglon = Readonly<{
  renglonId: string;
  /** Texto decimal en pesos. */
  importe: string;
  motivoDeCortesia?: string | null | undefined;
}>;
export type EntradaDeAjustarPrecio = Readonly<{
  id: string;
  estadiaId: string;
  cambios: readonly CambioDeRenglon[];
  motivo: string;
}>;

const idsValidos = (ids: readonly unknown[]): boolean =>
  ids.length >= 1 &&
  ids.length <= 1000 &&
  ids.every((i) => typeof i === "string" && ES_UUID.test(i)) &&
  new Set(ids).size === ids.length;

/**
 * Cambiar el importe de renglones pactados (guard `estadias.ajustar_precio`), con motivo: cada uno se anula y se carga de nuevo a mano, todo o nada. Sirve en una estadía abierta o finalizada.
 * Repetición: la misma clave y el mismo pedido no escriben. Concurrencia: la estadía se toma `FOR UPDATE` y el renglón que se cambia tiene que seguir vigente (su id hace de versión:
 * quien llega segundo recibe `VERSION_DESACTUALIZADA`).
 */
export function armarAjustarPrecio(dependencias: DependenciasDeReservas) {
  return async function ajustarPrecio(
    contexto: ContextoOperativo,
    entrada: EntradaDeAjustarPrecio,
  ): Promise<R<SalidaDePrecio>> {
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.estadiaId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!Array.isArray(entrada.cambios)) return err("CAMBIOS_INVALIDOS");
    const pedidos: readonly CambioDeRenglon[] = entrada.cambios;
    if (!idsValidos(pedidos.map((c) => c.renglonId))) return err("CAMBIOS_INVALIDOS");
    const motivo = leerElMotivo(entrada.motivo);
    if (!motivo.ok) return motivo;
    const cambios: { renglonId: string; importe: string; cortesia: string | null }[] = [];
    for (const c of pedidos) {
      const cortesia = leerLaCortesia(c.motivoDeCortesia);
      if (!cortesia.ok) return cortesia;
      const importe = importeDeRenglon(c.importe, cortesia.valor !== null);
      if (!importe.ok) return importe;
      cambios.push({ renglonId: c.renglonId, importe: importe.valor, cortesia: cortesia.valor });
    }
    const huella = huellaDeComando(
      "AJUSTAR",
      [entrada.estadiaId, motivo.valor],
      cambios.map((c) => [c.renglonId, c.importe, c.cortesia]),
    );
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDePrecio>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "estadias.ajustar_precio",
          );
          if (!previo.ok) return previo;
          const sobre = await prepararSobreRenglones(
            tx,
            contexto,
            entrada.estadiaId,
            entrada.id,
            huella,
          );
          if (!sobre.ok) return sobre;
          if (sobre.valor.repetida !== null) return ok(sobre.valor.repetida);
          const viejos = await vigentesPedidos(
            tx,
            contexto,
            entrada.estadiaId,
            cambios.map((c) => c.renglonId),
          );
          if (!viejos.ok) return viejos;
          return reemplazarEnTx(tx, contexto, previo.valor.persona, {
            clave: entrada.id,
            huella,
            tipo: "AJUSTAR",
            motivo: motivo.valor,
            estadia: sobre.valor.estadia,
            viejos: viejos.valor,
            nuevos: viejos.valor.map((r, i) => {
              const cambio = cambios[i] as (typeof cambios)[number];
              return {
                noche: r.noche,
                productoId: r.productoId,
                clave: r.clave,
                cantidad: r.cantidad,
                importe: cambio.importe,
                origen: "MANUAL" as const,
                tarifaId: null,
                valorId: null,
                origenDelPrecio: null,
                motivoDeCortesia: cambio.cortesia,
              };
            }),
          });
        },
      ),
      DE_LA_BASE,
    );
  };
}

export type EntradaDeQuitarRenglones = Readonly<{
  id: string;
  estadiaId: string;
  renglonIds: readonly string[];
  motivo: string;
}>;

/**
 * Quitar renglones pactados (guard `estadias.ajustar_precio`), con motivo: quedan anulados y la noche vuelve a no tener precio. Misma repetición y concurrencia que ajustar.
 */
export function armarQuitarRenglones(dependencias: DependenciasDeReservas) {
  return async function quitarRenglones(
    contexto: ContextoOperativo,
    entrada: EntradaDeQuitarRenglones,
  ): Promise<R<SalidaDePrecio>> {
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.estadiaId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!Array.isArray(entrada.renglonIds) || !idsValidos(entrada.renglonIds)) {
      return err("CAMBIOS_INVALIDOS");
    }
    const ids: readonly string[] = entrada.renglonIds;
    const motivo = leerElMotivo(entrada.motivo);
    if (!motivo.ok) return motivo;
    const huella = huellaDeComando("QUITAR", [entrada.estadiaId, motivo.valor], [[...ids].sort()]);
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDePrecio>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "estadias.ajustar_precio",
          );
          if (!previo.ok) return previo;
          const sobre = await prepararSobreRenglones(
            tx,
            contexto,
            entrada.estadiaId,
            entrada.id,
            huella,
          );
          if (!sobre.ok) return sobre;
          if (sobre.valor.repetida !== null) return ok(sobre.valor.repetida);
          const viejos = await vigentesPedidos(tx, contexto, entrada.estadiaId, ids);
          if (!viejos.ok) return viejos;
          return reemplazarEnTx(tx, contexto, previo.valor.persona, {
            clave: entrada.id,
            huella,
            tipo: "QUITAR",
            motivo: motivo.valor,
            estadia: sobre.valor.estadia,
            viejos: viejos.valor,
            nuevos: [],
          });
        },
      ),
      DE_LA_BASE,
    );
  };
}

export type EntradaDeCopiarPrecioPactado = Readonly<{
  id: string;
  estadiaId: string;
  /** La noche cuyo precio se copia a las noches sin precio. */
  noche: string;
}>;

/**
 * Agregar las noches sin precio al precio YA PACTADO de otra noche de la estadía (guard `estadias.pactar_precio`; D2 del dueño). Si lo que se copia no salió de la tarifa (a mano, una
 * cortesía o una copia), además exige `estadias.ajustar_precio`. Una noche en cero no se copia. Misma repetición y concurrencia que pactar.
 */
export function armarCopiarPrecioPactado(dependencias: DependenciasDeReservas) {
  return async function copiarPrecioPactado(
    contexto: ContextoOperativo,
    entrada: EntradaDeCopiarPrecioPactado,
  ): Promise<R<SalidaDePrecio>> {
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.estadiaId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (typeof entrada.noche !== "string") return err("FECHA_INVALIDA");
    const huella = huellaDeComando("COPIAR", [entrada.estadiaId, entrada.noche], []);
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDePrecio>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "estadias.pactar_precio",
          );
          if (!previo.ok) return previo;
          const sobre = await prepararSobreRenglones(
            tx,
            contexto,
            entrada.estadiaId,
            entrada.id,
            huella,
          );
          if (!sobre.ok) return sobre;
          if (sobre.valor.repetida !== null) return ok(sobre.valor.repetida);
          const { estadia } = sobre.valor;
          if (!estaAbierta(estadia.estado)) return err("ESTADIA_CERRADA");
          const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
          const origen = vigentes.filter((r) => r.noche === entrada.noche);
          if (origen.length === 0 || origen.some((r) => esCero(r.importe))) {
            return err("NOCHE_SIN_PRECIO_DE_ORIGEN");
          }
          if (origen.some((r) => r.origen !== "TARIFA")) {
            const puede = await exigirElPermiso(
              tx,
              contexto,
              dependencias.reglas,
              "estadias.ajustar_precio",
            );
            if (!puede.ok) return puede;
          }
          const libres = nochesSinPrecio(
            estadia.entrada as FechaCivil,
            estadia.salida as FechaCivil,
            vigentes.map((r) => r.noche),
          );
          if (libres.length === 0) return err("SIN_NOCHES_SIN_PRECIO");
          const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
          const pactoId = await tx.renglonesPactados.insertarPacto(contexto.empresaId, {
            id: entrada.id,
            sucursalId: estadia.sucursalId,
            estadiaId: estadia.id,
            tipo: "PACTAR",
            huella,
            motivo: null,
            hechoPor: previo.valor.persona,
            hechoEn: contexto.ahora,
          });
          if (pactoId === undefined) return err("CLAVE_REUTILIZADA");
          await tx.renglonesPactados.insertarRenglones(
            contexto.empresaId,
            estadia,
            pactoId,
            libres.flatMap((noche) =>
              origen.map((r) => ({
                noche,
                productoId: r.productoId,
                clave: r.clave,
                cantidad: r.cantidad,
                importe: r.importe,
                origen: "PACTADO" as const,
                tarifaId: null,
                valorId: null,
                origenDelPrecio: null,
                motivoDeCortesia: null,
              })),
            ),
          );
          await constanciaDePrecio(tx, contexto, previo.valor.persona, {
            accion: "PRECIO_PACTADO",
            pactoId,
            estadia,
            totalAntes,
          });
          return ok(await precioActual(tx, contexto, estadia.id, false));
        },
      ),
      DE_LA_BASE,
    );
  };
}
