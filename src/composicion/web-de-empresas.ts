import { fechaDeNegocio } from "../primitivas/tiempo/fecha-de-negocio";
import { ganchoDeSucursalDeCaja } from "../modulos/caja/publico";
import { crearGanchoDeCierreAlDesactivar } from "../modulos/cierre/publico";
import {
  crearCasosDeUsoDeEmpresas,
  crearCasosDeUsoDeGrupos,
  crearConsultasDeGrupos,
  crearConfiguracionDeLaEmpresa,
  crearConsultasDeEmpresas,
} from "../modulos/empresas/publico";
import { crearGanchoDeSucursalDeStock } from "../modulos/stock/publico";
import { APORTES_AL_CIERRE } from "./aportes-al-cierre";
import { perezoso } from "./perezoso";
import { armarRevisionEnWeb } from "./revision-en-web";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeEmpresas(base: BaseDeWeb) {
  const { conexiones, reglas } = base;
  return {
    ...armarRevisionEnWeb(base),
    casosDeUsoDeEmpresas: perezoso(() =>
      crearCasosDeUsoDeEmpresas({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        fechaDeNegocio,
        // Lo que nace con cada sucursal (decisión 165), en la misma transacción: «Caja 1» y, con stock activo, el depósito «De venta».
        ganchosDeSucursal: [ganchoDeSucursalDeCaja, crearGanchoDeSucursalDeStock(reglas)],
        // Desactivar una sucursal (decisión 178): no con la jornada en auditoría; abierta sin movimiento se cierra sola; con movimiento
        // se pide el cierre del día. Pregunta a los mismos aportes que el cierre (hoy, caja; ventas lo suma E4).
        ganchosAlDesactivarSucursal: [
          crearGanchoDeCierreAlDesactivar({ reglas, aportes: APORTES_AL_CIERRE }),
        ],
      }),
    ),
    casosDeUsoDeGrupos: perezoso(() =>
      crearCasosDeUsoDeGrupos({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    consultasDeGrupos: perezoso(() =>
      crearConsultasDeGrupos({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    configuracionDeLaEmpresa: perezoso(() =>
      crearConfiguracionDeLaEmpresa({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    consultasDeEmpresas: perezoso(() =>
      crearConsultasDeEmpresas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
