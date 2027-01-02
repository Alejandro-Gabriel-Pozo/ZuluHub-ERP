import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * La migración de los renglones pactados y su reversión, buscadas por el NOMBRE y no por el número: el número definitivo se asigna al mergear en orden de llegada y las pruebas no lo repiten.
 */
function archivoDe(carpeta: string, sufijo: string): string {
  const hallados = readdirSync(join(CARPETA_DE_MIGRACIONES, carpeta)).filter((a) =>
    a.endsWith(sufijo),
  );
  if (hallados.length !== 1) throw new Error(`se esperaba un solo archivo *${sufijo}`);
  return join(carpeta, hallados[0] as string);
}

const MIGRACION_DE_RENGLONES = archivoDe(".", "_renglones_pactados.sql");
const REVERSION_DE_RENGLONES = archivoDe("reversiones", "_revertir_renglones_pactados.sql");

const MIGRACION_DE_LA_CUENTA = archivoDe(".", "_cuenta_de_la_estadia.sql");
const REVERSION_DE_LA_CUENTA = archivoDe("reversiones", "_revertir_cuenta_de_la_estadia.sql");
const MIGRACION_DE_LOS_CONSUMOS = archivoDe(".", "_consumos_a_la_habitacion.sql");
const MIGRACION_DEL_DOCUMENTO = archivoDe(".", "_responsable_con_documento.sql");
const MIGRACION_DE_LA_CUENTA_SIN_DOCUMENTO = archivoDe(".", "_cuenta_de_estadia_sin_documento.sql");
const REVERSION_DE_LOS_CONSUMOS = archivoDe(
  "reversiones",
  "_revertir_consumos_a_la_habitacion.sql",
);

const MIGRACION_DE_LAS_FACTURADAS = archivoDe(".", "_factura_de_estadia.sql");
const REVERSION_DE_LAS_FACTURADAS = archivoDe("reversiones", "_revertir_factura_de_estadia.sql");

const MIGRACION_DE_LA_FACTURA_T = archivoDe(".", "_factura_t_a_la_estadia.sql");
const REVERSION_DE_LA_FACTURA_T = archivoDe("reversiones", "_revertir_factura_t_a_la_estadia.sql");
const MIGRACION_DE_LA_SENA = archivoDe(".", "_sena_en_la_factura.sql");
const REVERSION_DE_LA_SENA = archivoDe("reversiones", "_revertir_sena_en_la_factura.sql");

// Con el número: `_cobro_de_reserva.sql` es también el final de la anulación (0288).
const MIGRACION_DEL_COBRO = archivoDe(".", "0259_cobro_de_reserva.sql");
const MIGRACION_DEL_TIPO_VENDIDO = archivoDe(".", "_tipo_vendido_en_la_noche.sql");
const REVERSION_DEL_COBRO = archivoDe("reversiones", "_revertir_cobro_de_reserva.sql");
const MIGRACION_DE_LA_ANULACION = archivoDe(".", "_anulacion_de_cobro_de_reserva.sql");
const REVERSION_DE_LA_ANULACION = archivoDe(
  "reversiones",
  "_revertir_anulacion_de_cobro_de_reserva.sql",
);

const MIGRACION_DE_LA_DEVOLUCION = archivoDe(".", "_devolucion_de_cobro_de_reserva.sql");
const REVERSION_DE_LA_DEVOLUCION = archivoDe(
  "reversiones",
  "_revertir_devolucion_de_cobro_de_reserva.sql",
);

const MIGRACION_DEL_PAGO = archivoDe(".", "_pago_de_la_estadia.sql");
const REVERSION_DEL_PAGO = archivoDe("reversiones", "_revertir_pago_de_la_estadia.sql");

const leer = (archivo: string): Promise<string> =>
  readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");

const MIGRACION_DE_CONCEPTOS = archivoDe(".", "_conceptos_de_tarifa_y_precio_por_armado.sql");
const REVERSION_DE_CONCEPTOS = archivoDe(
  "reversiones",
  "_revertir_conceptos_de_tarifa_y_precio_por_armado.sql",
);

const MIGRACION_DE_INCLUIDOS = archivoDe(".", "_incluidos_copiados_sin_motivo.sql");
const REVERSION_DE_INCLUIDOS = archivoDe(
  "reversiones",
  "_revertir_incluidos_copiados_sin_motivo.sql",
);

const MIGRACION_DE_LA_NOCHE_SIN_CARGO = archivoDe(".", "_noche_sin_cargo_con_motivo.sql");
const REVERSION_DE_LA_NOCHE_SIN_CARGO = archivoDe(
  "reversiones",
  "_revertir_noche_sin_cargo_con_motivo.sql",
);

const MIGRACION_DE_LA_RESOLUCION = archivoDe(".", "_resolucion_de_sena.sql");
const MIGRACION_DE_LA_PENALIDAD = archivoDe(".", "_factura_de_retencion.sql");
const REVERSION_DE_LA_RESOLUCION = archivoDe("reversiones", "_revertir_resolucion_de_sena.sql");
const REVERSION_DE_LA_PENALIDAD = archivoDe("reversiones", "_revertir_factura_de_retencion.sql");

/** La seña en la factura (0303) cuelga del cobro (0259), de su anulación (0288) y de la factura de estadía (0301): se quita antes que ellos y se vuelve a poner después. */
// 0364 renombró la columna del ticket y el origen del comprobante: se revierte ANTES que lo que la usa y se vuelve a aplicar al final.
const MIGRACION_DE_LOS_NOMBRES = archivoDe(".", "_renombrar_estadia_a_reserva.sql");
const REVERSION_DE_LOS_NOMBRES = archivoDe(
  "reversiones",
  "_revertir_renombrar_estadia_a_reserva.sql",
);

// 0366 redefine dos funciones de 0303: se revierte antes que ella y se vuelve a aplicar al final.
const MIGRACION_DE_LA_NOTA_DE_SENA = archivoDe(".", "_nota_total_de_sena_que_cubre_todo.sql");
const REVERSION_DE_LA_NOTA_DE_SENA = archivoDe(
  "reversiones",
  "_revertir_nota_total_de_sena_que_cubre_todo.sql",
);

const revertirLaSena = () => leer(REVERSION_DE_LA_SENA);
const aplicarLaSena = () => leer(MIGRACION_DE_LA_SENA);

/** 0259, 0288, 0303 y 0323 apuntan a la estadía, al ingreso de Caja y al libro: las pruebas que revierten algo de eso las quitan primero. */
export const revertirElCobro = async () =>
  `${await leer(REVERSION_DE_LA_NOTA_DE_SENA)}\n${await leer(REVERSION_DE_LOS_NOMBRES)}\n${await leer(REVERSION_DE_LA_PENALIDAD)}\n${await leer(REVERSION_DE_LA_RESOLUCION)}\n${await leer(REVERSION_DEL_PAGO)}\n${await leer(REVERSION_DE_LA_DEVOLUCION)}\n${await revertirLaSena()}\n${await leer(REVERSION_DE_LA_ANULACION)}\n${await leer(REVERSION_DEL_COBRO)}`;

export const revertirLaNocheSinCargo = () => leer(REVERSION_DE_LA_NOCHE_SIN_CARGO);
export const aplicarLaNocheSinCargo = () => leer(MIGRACION_DE_LA_NOCHE_SIN_CARGO);

export const revertirLosIncluidosCopiados = () => leer(REVERSION_DE_INCLUIDOS);
export const aplicarLosIncluidosCopiados = () => leer(MIGRACION_DE_INCLUIDOS);

/** Las agencias (0510 a 0512) cuelgan de la estadía y de sus renglones: son lo primero que se quita y lo último que se vuelve a poner. */
const revertirLasAgencias = async () =>
  `${await leer("reversiones/0512_revertir_liquidaciones_de_agencia.sql")}\n${await leer("reversiones/0511_revertir_agencia_en_reservas.sql")}\n${await leer("reversiones/0510_revertir_agencias.sql")}`;
const aplicarLasAgencias = async () =>
  `${await leer("0510_agencias.sql")}\n${await leer("0511_agencia_en_reservas.sql")}\n${await leer("0512_liquidaciones_de_agencia.sql")}`;

/**
 * Cuelgan de la estadía y de las tarifas: las pruebas de reversión de lo anterior los quitan primero y los vuelven a poner al final. Los conceptos de tarifa (que amplían restricciones de los
 * renglones y cuelgan de los armados) se quitan antes que ellos y se vuelven a poner después.
 */
export const revertirLosRenglones = async () =>
  `${await revertirLasAgencias()}\n${await revertirElCobro()}\n${await leer(REVERSION_DE_LA_NOCHE_SIN_CARGO)}\n${await revertirLosIncluidosCopiados()}\n${await leer(REVERSION_DE_CONCEPTOS)}\n${await revertirLaCuenta()}\n${await leer(REVERSION_DE_RENGLONES)}`;
export const aplicarLosRenglones = async () =>
  `${await leer(MIGRACION_DE_RENGLONES)}\n${await aplicarLaCuenta()}\n${await leer(MIGRACION_DE_CONCEPTOS)}\n${await aplicarLosIncluidosCopiados()}\n${await leer(MIGRACION_DE_LA_NOCHE_SIN_CARGO)}\n${await leer(MIGRACION_DEL_COBRO)}\n${await leer(MIGRACION_DE_LA_ANULACION)}\n${await aplicarLaSena()}\n${await leer(MIGRACION_DE_LA_DEVOLUCION)}\n${await leer(MIGRACION_DEL_PAGO)}\n${await leer(MIGRACION_DE_LA_RESOLUCION)}\n${await leer(MIGRACION_DE_LA_PENALIDAD)}\n${await leer(MIGRACION_DEL_TIPO_VENDIDO)}\n${await leer(MIGRACION_DE_LOS_NOMBRES)}\n${await leer(MIGRACION_DE_LA_NOTA_DE_SENA)}\n${await aplicarLasAgencias()}`;

/** La cuenta de la estadía cuelga de los renglones: se quita antes y se pone después. */
// Los consumos a la habitación (0254), las noches facturadas (0301) y la factura T (0302) cuelgan de la cuenta: se quitan antes y se vuelven a poner después.
const revertirLaCuenta = async () =>
  `${await leer(REVERSION_DE_LA_FACTURA_T)}\n${await leer(REVERSION_DE_LAS_FACTURADAS)}\n${await leer(REVERSION_DE_LOS_CONSUMOS)}\n${await leer(REVERSION_DE_LA_CUENTA)}`;
const aplicarLaCuenta = async () =>
  `${await leer(MIGRACION_DE_LA_CUENTA)}\n${await leer(MIGRACION_DE_LOS_CONSUMOS)}\n${await leer(MIGRACION_DEL_DOCUMENTO)}\n${await leer(MIGRACION_DE_LA_CUENTA_SIN_DOCUMENTO)}\n${await leer(MIGRACION_DE_LAS_FACTURADAS)}\n${await leer(MIGRACION_DE_LA_FACTURA_T)}`;

/** Los conceptos de tarifa referencian los armados: quien revierte los armados los quita antes y los vuelve a poner al final. */
export const revertirLosConceptos = () => leer(REVERSION_DE_CONCEPTOS);
export const aplicarLosConceptos = () => leer(MIGRACION_DE_CONCEPTOS);

/** Las tarifas compartidas agregan una columna y disparadores sobre las tarifas y sobre la asignación de tipos (0234): quien revierte algo de eso las quita primero y las vuelve a poner al final. */
// La propagación (0239) cuelga de la compartida: se quita antes y se vuelve a poner después.
export const revertirLaCompartida = async () =>
  (await leer(archivoDe("reversiones", "_revertir_precios_en_tarifas_compartidas.sql"))) +
  (await leer(archivoDe("reversiones", "_revertir_propagacion_de_tarifa_compartida.sql"))) +
  (await leer(archivoDe("reversiones", "0237_revertir_tarifa_compartida.sql")));
export const aplicarLaCompartida = async () =>
  (await leer(archivoDe(".", "0237_tarifa_compartida.sql"))) +
  (await leer(archivoDe(".", "_propagacion_de_tarifa_compartida.sql"))) +
  (await leer(archivoDe(".", "_precios_en_tarifas_compartidas.sql")));
