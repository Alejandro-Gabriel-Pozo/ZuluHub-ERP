import { randomUUID } from "node:crypto";
import {
  crearCuentaDeEstadiaDeVentas,
  crearHabitacionDelTicket,
} from "../../src/composicion/cuenta-de-estadia-de-ventas";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import type { ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import type { Transacciones } from "../../src/puertos/transacciones";
import { crearRepositoriosDeComandas } from "../../src/modulos/comandas/publico";
import { crearStockDeVentas } from "../../src/composicion/stock-de-ventas";
import {
  crearCasosDeUsoDeSalon,
  crearConsultasDeSalon,
  crearRepositoriosDeSalon,
  type TxDeConsultasDeSalon,
  type TxDeSalon,
} from "../../src/modulos/salon/publico";
import type { TxDePrueba } from "./entorno";
import type { BaseDePruebas } from "./global";
import { crearCuentaCorrienteDeVentas } from "../../src/composicion/cuenta-corriente-de-ventas";
import {
  conReservasDisponible,
  montarVentas,
  REGLAS_DE_PRUEBA,
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
} from "./ventas-apoyo";

/**
 * Apoyo de las pruebas de integración del salón (E7): el mundo de ventas (base propia, caja, cierre, catálogo) con los módulos `salon` y `comandas`
 * ACTIVOS para la empresa (los módulos reales están en desarrollo: se inyectan `reglas` con ambos disponibles; el ROL y el ALCANCE salen de la base,
 * como siempre) y los repositorios del salón sobre la MISMA conexión de la transacción. Lo que se prueba pasa por el rol real.
 */
export const reglasDeSalon = (base: ReglasDeEmpresa): ReglasDeEmpresa => ({
  ...base,
  catalogo: {
    ...base.catalogo,
    comandas: { ...CATALOGO_DE_MODULOS.comandas, estado: "disponible" },
    salon: { ...CATALOGO_DE_MODULOS.salon, estado: "disponible" },
  },
});
const REGLAS_DE_SALON = reglasDeSalon(REGLAS_DE_PRUEBA);

/** Suma a la transacción de prueba los repositorios del salón y deja activos `salon` y `comandas` para el actor (lo demás lo deja `montarVentas`). */
function conSalon(tx: TxDePrueba, plan: { perillaSalon: boolean }): TxDePrueba {
  const salon = crearRepositoriosDeSalon(tx.db);
  const comandas = crearRepositoriosDeComandas(tx.db);
  return {
    ...tx,
    ...salon,
    ...comandas,
    // El plan de las pruebas no enciende extras: la perilla `salon` se muestra encendida salvo que la prueba la apague.
    derechos: {
      ...tx.derechos,
      deLaEmpresa: async (contexto) => {
        const reales = await tx.derechos.deLaEmpresa(contexto);
        return {
          ...reales,
          perillas: new Map(
            [...reales.perillas].map(([perilla, valor]) => [
              perilla,
              perilla === "salon" && valor.tipo === "INTERRUPTOR"
                ? { ...valor, encendida: plan.perillaSalon }
                : valor,
            ]),
          ),
        };
      },
    },
    autorizacion: {
      ...tx.autorizacion,
      delActor: async (contexto) => {
        const datos = await tx.autorizacion.delActor(contexto);
        return datos.rol === null
          ? datos
          : {
              ...datos,
              modulosActivados: [...datos.modulosActivados, "salon", "comandas"],
              modulosHabilitados: [...datos.modulosHabilitados, "salon", "comandas"],
            };
      },
    },
  };
}

export async function montarSalon(
  base: BaseDePruebas,
  opciones: Readonly<{
    conexiones?: number;
    stock?: boolean;
    cuentaCorriente?: boolean;
    habitaciones?: boolean;
    /** E1: arma también fiscal sobre la misma conexión (ver `montarVentas`). */
    facturacion?: boolean;
    /** Envuelve la transacción ya armada (para inyectar una falla o una barrera). */
    ajustarTx?: (tx: TxDePrueba) => TxDePrueba;
  }> = {},
) {
  const plan = { perillaSalon: true };
  const m = await montarVentas(base, {
    ...opciones,
    ajustarTx: (tx) => (opciones.ajustarTx ?? ((t: TxDePrueba) => t))(conSalon(tx, plan)),
  });
  const reglasSinReservas: ReglasDeEmpresa =
    opciones.cuentaCorriente === true
      ? reglasDeSalon(REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE)
      : opciones.stock === true
        ? {
            ...REGLAS_DE_SALON,
            catalogo: {
              ...REGLAS_DE_SALON.catalogo,
              stock: { ...CATALOGO_DE_MODULOS.stock, estado: "disponible" },
            },
          }
        : REGLAS_DE_SALON;
  const reglas =
    opciones.habitaciones === true ? conReservasDisponible(reglasSinReservas) : reglasSinReservas;
  const transacciones = m.entorno as unknown as Transacciones<TxDeSalon>;
  const lecturas = m.entorno as unknown as Transacciones<TxDeConsultasDeSalon>;
  /**
   * El escenario del salón deja el SERVICIO de la sucursal principal ABIERTO: sin servicio abierto no se toman pedidos en el salón (SAL-SRV, D4). Las pruebas de lo que pasa sin
   * servicio lo cierran (`cerrarServicio`) o usan `m.escenario()` de ventas.
   */
  const escenario = async () => {
    const e = await m.escenario();
    const abierto = await m.casos.abrirServicio(e.gerente, {
      servicioId: randomUUID(),
      sucursalId: e.sucursal,
    });
    if (!abierto.ok)
      throw new Error(`no se pudo abrir el servicio de prueba: ${JSON.stringify(abierto.error)}`);
    return e;
  };
  return {
    ...m,
    escenario,
    /** El escenario de ventas SIN abrir el servicio (para probar lo que pasa sin servicio). */
    escenarioSinServicio: m.escenario,
    reglas,
    /** Apaga o enciende la perilla `salon` del plan (extra de pago): encendida de entrada. */
    perillaSalon: (encendida: boolean) => {
      plan.perillaSalon = encendida;
    },
    salon: crearCasosDeUsoDeSalon({
      transacciones,
      reglas,
      ...(opciones.stock === true ? { stock: crearStockDeVentas(reglas) } : {}),
      ...(opciones.cuentaCorriente === true
        ? { cuentaCorriente: crearCuentaCorrienteDeVentas(reglas) }
        : {}),
      ...(opciones.habitaciones === true
        ? {
            cuentaDeEstadia: crearCuentaDeEstadiaDeVentas(),
            habitacionDelTicket: crearHabitacionDelTicket(),
          }
        : {}),
    }),
    consultasDeSalon: crearConsultasDeSalon({ transacciones: lecturas, reglas }),
  };
}

export type MundoDeSalon = Awaited<ReturnType<typeof montarSalon>>;
