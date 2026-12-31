import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { CodigoFiscal } from "../../../src/capacidades/experiencia/respuesta-fiscal";
import {
  ajustarElStock,
  anularElMovimiento,
  opcionesParaMover,
  registrarElMovimiento,
  transferirElStock,
  type DependenciasDeMovimientosWeb,
  type OpcionesDeMovimiento,
} from "../../../src/composicion/movimientos-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTAS_DE_MOVIMIENTOS } from "../ui/plantillas/stock/movimientos/modelo-de-formularios";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { aLaLista, textoDe } from "./formularios-de-caja";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { laSucursalDeStock } from "./stock";

/**
 * Los movimientos de stock a mano de la web: la lectura de lo que ofrecen los formularios y las cinco acciones (Entrada, Salida, Transferir, Ajustar, Anular). Finas a propósito (ADR-015, punto 2):
 * resuelven QUIÉN y DÓNDE actúan (`laSucursalDeStock`: la elegida en el dispositivo, nunca la del navegador) y llaman a `src/composicion/movimientos-web.ts`. La clave de idempotencia la genera la
 * página al abrir el formulario y viaja ligada a la acción (`bind`): repetir el envío no duplica. El permiso, la cantidad, el costo y las reglas los decide el servidor dentro de su transacción.
 */

/** El código con que el servidor dice que otra persona cambió lo que se estaba viendo. */
const YA_CAMBIO = "FISCAL_VERSION_DESACTUALIZADA" satisfies CodigoFiscal;

const dependencias: DependenciasDeMovimientosWeb = {
  casosDeUso: web.casosDeUsoDeStock,
  consultas: web.consultasDeStock,
  respuesta: dependenciasDeSesion.respuesta,
};

export async function cargarLasOpcionesDeMovimiento(
  contexto: ContextoOperativo,
): Promise<Respuesta<OpcionesDeMovimiento>> {
  const sucursal = await laSucursalDeStock(contexto);
  if (!sucursal.ok) return sucursal;
  return opcionesParaMover(dependencias, contexto, sucursal.dato);
}

const campos = (datos: FormData, nombres: readonly string[]): Record<string, string> =>
  Object.fromEntries(nombres.map((n) => [n, textoDe(datos, n)]));

/** Entrada (`entrada: true`) o salida a mano; si sale bien vuelve a Movimientos. */
export async function registrarEntradaOSalidaDeStock(
  clave: string,
  entrada: boolean,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return aLaLista(
    await conLaEmpresa(async (contexto) => {
      const sucursal = await laSucursalDeStock(contexto);
      if (!sucursal.ok) return sucursal;
      const respuesta = await registrarElMovimiento(
        dependencias,
        contexto,
        sucursal.dato,
        entrada,
        {
          clave,
          ...campos(datos, [
            "depositoId",
            "articuloId",
            "cantidad",
            "motivo",
            "costoUnitario",
            // El lote de una ENTRADA de un artículo controlado por lote (STK-E2b): sin estos campos el lote tipeado se perdería en silencio y la entrada iría al «Sin asignar».
            "loteCodigo",
            "loteVence",
            "detalle",
            "confirmar",
            // «Cargar igual» del aviso de lote vencido (DEC-STK-039): sin este campo el aviso volvería una y otra vez.
            "confirmarVencido",
            // La fecha y la confirmación de sus avisos (DEC-STK-042 y DEC-STK-036): sin ellas la carga quedaría con la fecha de hoy en silencio.
            "fecha",
            "confirmarFecha",
            "confirmarParecida",
          ]),
        },
      );
      if (respuesta.ok) return respuesta;
      // Sin el permiso (lo perdió con la pantalla abierta) se nombra cuál falta (DEC-PAN-138). «Ajustar» solo lo piden algunos motivos: si está la acción, es el que faltó.
      return {
        ok: false as const,
        error: await errorConElPermisoQueFalta(contexto, respuesta.error, [
          entrada ? "stock.registrar_entrada" : "stock.registrar_salida",
          "stock.ajustar",
        ]),
      };
    }),
    RUTAS_DE_MOVIMIENTOS.lista,
  );
}

export async function transferirElStockDeLaSucursal(
  clave: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return aLaLista(
    await conLaEmpresa(async (contexto) => {
      const sucursal = await laSucursalDeStock(contexto);
      if (!sucursal.ok) return sucursal;
      const respuesta = await transferirElStock(dependencias, contexto, sucursal.dato, {
        clave,
        ...campos(datos, ["origenId", "destinoId", "articuloId", "cantidad", "confirmar"]),
      });
      if (respuesta.ok) return respuesta;
      return {
        ok: false as const,
        error: await errorConElPermisoQueFalta(contexto, respuesta.error, ["stock.transferir"]),
      };
    }),
    RUTAS_DE_MOVIMIENTOS.lista,
  );
}

export async function ajustarElStockDeLaSucursal(
  clave: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return aLaLista(
    await conLaEmpresa(async (contexto) => {
      const sucursal = await laSucursalDeStock(contexto);
      if (!sucursal.ok) return sucursal;
      const respuesta = await ajustarElStock(dependencias, contexto, sucursal.dato, {
        clave,
        ...campos(datos, ["depositoId", "articuloId", "sentido", "cantidad", "detalle"]),
      });
      if (respuesta.ok) return respuesta;
      return {
        ok: false as const,
        error: await errorConElPermisoQueFalta(contexto, respuesta.error, ["stock.ajustar"]),
      };
    }),
    RUTAS_DE_MOVIMIENTOS.lista,
  );
}

/** El movimiento a anular lo fija la página (`bind`); el detalle es lo único que escribe la persona. */
export async function anularElMovimientoDeLaSucursal(
  clave: string,
  movimientoId: string,
  depositoId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    const r = await anularElMovimiento(dependencias, contexto, {
      clave,
      movimientoId,
      detalle: textoDe(datos, "detalle"),
    });
    // Sin el permiso (lo perdió con la pantalla abierta) se nombra cuál falta (DEC-PAN-138).
    return r.ok
      ? r
      : {
          ok: false as const,
          error: await errorConElPermisoQueFalta(contexto, r.error, ["stock.anular"]),
        };
  });
  // Otra persona lo anuló antes: repetir el formulario no sirve. La lista lo muestra «Anulado» y avisa que los datos cambiaron.
  if (!respuesta.ok && respuesta.error.codigo === YA_CAMBIO) {
    const consulta = new URLSearchParams({ deposito: depositoId, cambiaron: "1" });
    return aLaLista(
      { ok: true, dato: null },
      `${RUTAS_DE_MOVIMIENTOS.lista}?${consulta.toString()}`,
    );
  }
  // La lista avisa si el stock volvió a un producto oculto (DEC-STK-041); la dirección solo lleva ids.
  const lista = respuesta.ok
    ? `${RUTAS_DE_MOVIMIENTOS.lista}?${new URLSearchParams({
        deposito: respuesta.dato.depositoId,
        anulacion: respuesta.dato.anulacionId,
      }).toString()}`
    : RUTAS_DE_MOVIMIENTOS.lista;
  return aLaLista(respuesta, lista);
}
