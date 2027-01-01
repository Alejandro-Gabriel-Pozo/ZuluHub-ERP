import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { CuentasAbiertas } from "../../../../../src/capacidades/experiencia/vista-de-cuentas-abiertas";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { civil } from "./fechas-del-calendario";
import { lineasDeLosMotivos, type LineaArmada } from "./modelo-del-folio";
import { RUTA_DE_CUENTAS_ABIERTAS, rutaDeLaCuenta } from "./rutas-de-reservas";

/** Lo que dibuja «Cuentas abiertas»: una fila por estadía con sus motivos. Solo da formato: qué está abierto y qué se puede ver lo decidió el servidor. */
export type CuentasAbiertasArmadas = Readonly<{
  titulo: string;
  columnas: Readonly<{
    habitacion: string;
    titular: string;
    entrada: string;
    salida: string;
    motivo: string;
  }>;
  /** `null` si hay filas o quedan estadías por mirar: no se afirma que no hay nada. En una página que no es la primera dice que no quedan MÁS: las anteriores pudieron tener. */
  vacio: string | null;
  /** La página no encontró ninguna pero quedan estadías por mirar: se dice, para que no quede en blanco. */
  quedanPorRevisar: string | null;
  verCuenta: string;
  siguiente: Readonly<{ href: string; texto: string }> | null;
  filas: readonly Readonly<{
    clave: string;
    href: string;
    habitacion: string;
    titular: string;
    entrada: string;
    salida: string;
    motivos: readonly LineaArmada[];
  }>[];
}>;

export function armarLasCuentasAbiertas(
  datos: CuentasAbiertas,
  /** La dirección no trae cursor: recién ahí «no hay» vale para todas. */
  primeraPagina: boolean,
  d: DiccionarioResuelto = {},
): CuentasAbiertasArmadas {
  const { siguiente } = datos;
  return {
    titulo: texto(d, "reservas.cuentas_abiertas.titulo"),
    columnas: {
      habitacion: texto(d, "reservas.calendario.habitacion"),
      titular: texto(d, "fiscal.pantalla.config_cert_titular"),
      entrada: texto(d, "stock.accion.entrada"),
      salida: texto(d, "stock.accion.salida"),
      motivo: texto(d, "fiscal.pantalla.pendientes_rotulo_motivo"),
    },
    vacio:
      datos.cuentas.length === 0 && siguiente === null
        ? texto(
            d,
            primeraPagina
              ? "reservas.cuentas_abiertas.vacio"
              : "reservas.cuentas_abiertas.no_quedan",
          )
        : null,
    quedanPorRevisar:
      datos.cuentas.length === 0 && siguiente !== null
        ? texto(d, "reservas.cuentas_abiertas.quedan_viejas")
        : null,
    verCuenta: texto(d, "ventas.venta.ver_cuenta"),
    siguiente:
      siguiente === null
        ? null
        : {
            href: `${RUTA_DE_CUENTAS_ABIERTAS}?${new URLSearchParams({
              despuesEntrada: siguiente.entrada,
              despuesEstadia: siguiente.estadiaId,
            }).toString()}`,
            texto: texto(d, "fiscal.pantalla.listado_pagina_siguiente"),
          },
    filas: datos.cuentas.map((c) => ({
      clave: c.estadiaId,
      href: rutaDeLaCuenta(c.estadiaId, c.reservaId ?? ""),
      habitacion: c.habitacion,
      titular: c.titular,
      entrada: fechaParaMostrar(civil(c.entrada)),
      salida: fechaParaMostrar(civil(c.salida)),
      motivos: lineasDeLosMotivos(c.motivos, d),
    })),
  };
}

/** El cursor desde la dirección. Sin los dos datos, la primera página; la consulta valida su forma. */
export function cursorDeLaDireccion(
  params: Readonly<Record<string, string | readonly string[] | undefined>>,
): Readonly<{ entrada: string; estadiaId: string }> | undefined {
  const { despuesEntrada, despuesEstadia } = params;
  return typeof despuesEntrada === "string" && typeof despuesEstadia === "string"
    ? { entrada: despuesEntrada, estadiaId: despuesEstadia }
    : undefined;
}
