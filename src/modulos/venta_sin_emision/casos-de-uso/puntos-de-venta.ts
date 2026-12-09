import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  esNumeroDeComprobanteValido,
  esPuntoDeVentaValido,
} from "../../../primitivas/comprobante-fiscal/tipos-de-comprobante";
import { esTipoDeVentaCargada } from "../../../primitivas/comprobante-fiscal/tipos-de-venta-cargada";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { NumeroInicial, PuntoDeVentaExterno } from "../persistencia/repositorio-de-puntos";
import { dejarConstancia, exigirLaSucursal, FORMA_DE_LA_CLAVE, prepararCaso } from "./comun";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import type { ErrorDeVentaSinEmision } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeVentaSinEmision | ErrorDePersistencia>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACCION = "ventas_cargadas.administrar_puntos_de_venta";

export type EntradaDeAltaDePunto = Readonly<{
  /** Lo genera la pantalla por intento: es la clave de idempotencia del alta. */
  clave: string;
  emisorId: string;
  sucursalId: string;
  numero: number;
  /** El número inicial de cada tipo (uno por tipo, a lo sumo): el primero que se propone al cargar un comprobante de ese tipo. */
  numerosIniciales: readonly NumeroInicial[];
}>;
export type SalidaDeAltaDePunto = Readonly<{
  punto: PuntoDeVentaExterno;
  numerosIniciales: readonly NumeroInicial[];
  yaExistia: boolean;
}>;

/** Los números iniciales ordenados por tipo, para comparar un pedido con lo ya guardado. */
const ordenados = (iniciales: readonly NumeroInicial[]): readonly NumeroInicial[] =>
  [...iniciales].sort((a, b) => (a.tipo < b.tipo ? -1 : a.tipo > b.tipo ? 1 : 0));

const mismosIniciales = (a: readonly NumeroInicial[], b: readonly NumeroInicial[]): boolean => {
  const x = ordenados(a);
  const y = ordenados(b);
  return (
    x.length === y.length && x.every((n, i) => n.tipo === y[i]?.tipo && n.numero === y[i]?.numero)
  );
};

/**
 * Dar de alta un punto de venta externo (CVC-2b; guard `ventas_cargadas.administrar_puntos_de_venta`): número (1 a 99998), emisor, SU sucursal (en el alcance de quien lo da de alta) y el
 * número inicial de cada tipo (1 a 99.999.999, a lo sumo uno por tipo). Un número ya usado por un punto del SISTEMA activo se rechaza (`PUNTO_DEL_SISTEMA_ACTIVO`, DEC-CVC-014, con la lectura que arma la composición); uno ya usado por otro punto externo ACTIVO, `PUNTO_YA_EXISTE`. La letra permitida por la condición del emisor no se controla acá
 * (acá es solo un número; la letra la valida el comprobante, CVC-2c).
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): el MISMO pedido otra vez (misma clave, mismo contenido) devuelve el punto ya creado (`yaExistia`) sin escribir ni auditar, aunque el número ya
 * lo use otro punto del sistema desde entonces; la misma clave con otro contenido es `CLAVE_REUTILIZADA`. Concurrencia: dos altas del mismo número a la vez dejan UN punto ACTIVO (el
 * alta es `INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la base). Todo (punto, números iniciales y auditoría) entra en UNA transacción: o entra todo o no entra nada.
 */
export function armarAltaDePuntoDeVentaExterno(dependencias: DependenciasDeVentaSinEmision) {
  return async function altaDePuntoDeVentaExterno(
    contexto: ContextoOperativo,
    entrada: EntradaDeAltaDePunto,
  ): Promise<R<SalidaDeAltaDePunto>> {
    const { empresaId } = contexto;
    if (!FORMA_DE_LA_CLAVE.test(entrada.clave)) return err("CLAVE_INVALIDA");
    if (!ES_UUID.test(entrada.emisorId) || !ES_UUID.test(entrada.sucursalId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!Number.isInteger(entrada.numero) || !esPuntoDeVentaValido(entrada.numero)) {
      return err("PUNTO_NUMERO_INVALIDO");
    }
    const tipos = new Set<string>();
    for (const inicial of entrada.numerosIniciales) {
      if (!esTipoDeVentaCargada(inicial.tipo) || tipos.has(inicial.tipo)) {
        return err("TIPO_INVALIDO");
      }
      tipos.add(inicial.tipo);
      if (!Number.isInteger(inicial.numero) || !esNumeroDeComprobanteValido(inicial.numero)) {
        return err("NUMERO_INICIAL_INVALIDO");
      }
    }
    const pedido = {
      emisorId: entrada.emisorId,
      sucursalId: entrada.sucursalId,
      numero: entrada.numero,
    };
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAltaDePunto>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, ACCION);
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
          if (!alcance.ok) return alcance;
          const yaCargado = async (): Promise<R<SalidaDeAltaDePunto> | null> => {
            const existente = await tx.puntosExternos.porClave(empresaId, entrada.clave);
            if (existente === null) return null;
            const iniciales = await tx.puntosExternos.numerosIniciales(empresaId, existente.id);
            const igual =
              existente.emisorId === pedido.emisorId &&
              existente.sucursalId === pedido.sucursalId &&
              existente.numero === pedido.numero &&
              mismosIniciales(iniciales, entrada.numerosIniciales);
            return igual
              ? ok({ punto: existente, numerosIniciales: iniciales, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCargado();
          if (repetido !== null) return repetido;
          if (await tx.puntosDelSistema.existeActivo(empresaId, entrada.emisorId, entrada.numero)) {
            return err("PUNTO_DEL_SISTEMA_ACTIVO");
          }
          const creado = await tx.puntosExternos.insertar(empresaId, {
            ...pedido,
            claveDeIdempotencia: entrada.clave,
            creadoPor: previo.valor.persona,
          });
          if (creado === undefined) {
            // No escribió: la otra alta con esa clave ganó (se lee lo hecho) o el número ya lo ocupa otro punto activo.
            const ganado = await yaCargado();
            return ganado ?? err("PUNTO_YA_EXISTE");
          }
          for (const inicial of entrada.numerosIniciales) {
            await tx.puntosExternos.insertarNumeroInicial(empresaId, creado.id, inicial);
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "PUNTO_DE_VENTA_EXTERNO_CREADO",
            entidad: "punto_de_venta_externo",
            entidadId: creado.id,
            despues: {
              numero: creado.numero,
              emisorId: creado.emisorId,
              sucursalId: creado.sucursalId,
              numerosIniciales: ordenados(entrada.numerosIniciales).map(
                (n) => `${n.tipo}:${String(n.numero)}`,
              ),
            },
          });
          return ok({
            punto: creado,
            numerosIniciales: ordenados(entrada.numerosIniciales),
            yaExistia: false,
          });
        },
      ),
      [
        "PUNTO_YA_EXISTE",
        "EMISOR_NO_ENCONTRADO",
        "SUCURSAL_NO_ENCONTRADA",
        "PUNTO_NUMERO_INVALIDO",
      ],
    );
  };
}

export type EntradaDeCambiarEstadoDePunto = Readonly<{ puntoId: string; versionEsperada: number }>;
export type SalidaDeCambiarEstadoDePunto = Readonly<{
  punto: PuntoDeVentaExterno;
  yaEstaba: boolean;
}>;

/**
 * Desactivar un punto de venta externo (guard `ventas_cargadas.administrar_puntos_de_venta`; la sucursal del punto en el alcance): no se borra y lo ya cargado no cambia; deja de
 * aceptar comprobantes nuevos y libera su número. El punto se toma bloqueado (`FOR UPDATE`): desactivarlo y cargarle un comprobante a la vez se serializan. La hora y el rastro los
 * fija la base. Repetición (`YA_ESTABA`): desactivar uno ya desactivado devuelve lo vigente aunque la versión sea vieja, sin escribir ni auditar.
 */
export function armarDesactivarPuntoDeVentaExterno(dependencias: DependenciasDeVentaSinEmision) {
  return async function desactivarPuntoDeVentaExterno(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarEstadoDePunto,
  ): Promise<R<SalidaDeCambiarEstadoDePunto>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.puntoId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambiarEstadoDePunto>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, ACCION);
        if (!previo.ok) return previo;
        const actual = await tx.puntosExternos.bloquear(empresaId, entrada.puntoId);
        if (actual === null) return err("PUNTO_NO_ENCONTRADO");
        const alcance = await exigirLaSucursal(tx, contexto, actual.sucursalId);
        if (!alcance.ok) return alcance;
        if (actual.estado === "INACTIVO") return ok({ punto: actual, yaEstaba: true });
        if (actual.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        const desactivado = await tx.puntosExternos.desactivar(
          empresaId,
          actual.id,
          actual.version,
          previo.valor.persona,
        );
        if (desactivado === null) return err("VERSION_DESACTUALIZADA");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "PUNTO_DE_VENTA_EXTERNO_DESACTIVADO",
          entidad: "punto_de_venta_externo",
          entidadId: actual.id,
          antes: { estado: "ACTIVO" },
          despues: { estado: "INACTIVO" },
        });
        return ok({ punto: desactivado, yaEstaba: false });
      },
    );
  };
}

/**
 * Reactivar un punto de venta externo desactivado (mismo guard y alcance). Solo si su número NO es hoy un punto del SISTEMA activo (`PUNTO_DEL_SISTEMA_ACTIVO`, DEC-CVC-014) ni de otro punto externo activo (`PUNTO_YA_EXISTE`, lo decide la única de la base). La desactivación anterior NO se borra: queda en la fila
 * junto a quién y cuándo reactivó (la hora, de la base). Repetición (`YA_ESTABA`): reactivar uno ya activo devuelve lo vigente, sin escribir ni auditar.
 */
export function armarReactivarPuntoDeVentaExterno(dependencias: DependenciasDeVentaSinEmision) {
  return async function reactivarPuntoDeVentaExterno(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarEstadoDePunto,
  ): Promise<R<SalidaDeCambiarEstadoDePunto>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.puntoId)) return err("IDENTIFICADOR_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambiarEstadoDePunto>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, ACCION);
          if (!previo.ok) return previo;
          const actual = await tx.puntosExternos.bloquear(empresaId, entrada.puntoId);
          if (actual === null) return err("PUNTO_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, actual.sucursalId);
          if (!alcance.ok) return alcance;
          if (actual.estado === "ACTIVO") return ok({ punto: actual, yaEstaba: true });
          if (actual.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          if (await tx.puntosDelSistema.existeActivo(empresaId, actual.emisorId, actual.numero)) {
            return err("PUNTO_DEL_SISTEMA_ACTIVO");
          }
          const reactivado = await tx.puntosExternos.reactivar(
            empresaId,
            actual.id,
            actual.version,
            previo.valor.persona,
          );
          if (reactivado === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "PUNTO_DE_VENTA_EXTERNO_REACTIVADO",
            entidad: "punto_de_venta_externo",
            entidadId: actual.id,
            antes: { estado: "INACTIVO" },
            despues: { estado: "ACTIVO" },
          });
          return ok({ punto: reactivado, yaEstaba: false });
        },
      ),
      ["PUNTO_YA_EXISTE"],
    );
  };
}

export type EntradaDeCorregirNumeroInicial = Readonly<{
  puntoId: string;
  tipo: string;
  numero: number;
}>;
export type SalidaDeCorregirNumeroInicial = Readonly<{
  inicial: NumeroInicial;
  yaEstaba: boolean;
}>;

/**
 * Corregir el número inicial de un tipo de un punto (guard `ventas_cargadas.administrar_puntos_de_venta`; la sucursal del punto en el alcance; DEC-CVC-016): solo mientras el punto no
 * tenga NINGÚN comprobante (ni anulado) de ese tipo; después queda congelado (`NUMERO_INICIAL_CONGELADO`, lo impone el disparador de la base). El punto se toma bloqueado: corregir y
 * cargar un comprobante a la vez se serializan. La corrección deja en la auditoría quién, cuándo, el valor anterior y el nuevo. Repetición (`SIN_CAMBIOS`): corregir al valor que ya
 * tiene devuelve lo vigente, sin escribir ni auditar.
 */
export function armarCorregirNumeroInicialDelPunto(dependencias: DependenciasDeVentaSinEmision) {
  return async function corregirNumeroInicialDelPunto(
    contexto: ContextoOperativo,
    entrada: EntradaDeCorregirNumeroInicial,
  ): Promise<R<SalidaDeCorregirNumeroInicial>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.puntoId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esTipoDeVentaCargada(entrada.tipo)) return err("TIPO_INVALIDO");
    if (!Number.isInteger(entrada.numero) || !esNumeroDeComprobanteValido(entrada.numero)) {
      return err("NUMERO_INICIAL_INVALIDO");
    }
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCorregirNumeroInicial>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, ACCION);
          if (!previo.ok) return previo;
          const punto = await tx.puntosExternos.bloquear(empresaId, entrada.puntoId);
          if (punto === null) return err("PUNTO_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, punto.sucursalId);
          if (!alcance.ok) return alcance;
          const actual = await tx.puntosExternos.inicialBloqueado(
            empresaId,
            punto.id,
            entrada.tipo,
          );
          if (actual === null) return err("NUMERO_INICIAL_NO_ENCONTRADO");
          if (actual.numero === entrada.numero) return ok({ inicial: actual, yaEstaba: true });
          const corregido = await tx.puntosExternos.corregirNumeroInicial(
            empresaId,
            punto.id,
            entrada.tipo,
            entrada.numero,
          );
          if (corregido === null) return err("NUMERO_INICIAL_NO_ENCONTRADO");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "NUMERO_INICIAL_CORREGIDO",
            entidad: "punto_de_venta_externo",
            entidadId: punto.id,
            antes: { tipo: actual.tipo, numero: actual.numero },
            despues: { tipo: corregido.tipo, numero: corregido.numero },
          });
          return ok({ inicial: corregido, yaEstaba: false });
        },
      ),
      ["NUMERO_INICIAL_CONGELADO", "NUMERO_INICIAL_INVALIDO"],
    );
  };
}
