/**
 * Textos de la pantalla «Plan de una empresa». Puro: sin Next ni React. Nada lanza: lo que no se conoce
 * vuelve tal cual (clave) o como raya, y las pruebas exigen rótulo propio para cada perilla y módulo reales.
 */

/** Las claves con rótulo propio: una prueba exige que todas existan en los catálogos reales. */
export const ROTULO_DE_PERILLA: Readonly<Record<string, string>> = {
  empresas_por_tenant: "Empresas por cliente",
  composiciones_con_perdida: "Composiciones con pérdida",
  subcomposiciones: "Subcomposiciones",
  conjuntos: "Conjuntos",
  composiciones_por_tamano: "Composiciones por tamaño",
  // Decisión 175 (09/11/2026, textos delegados: lo más corto) + clave de la perilla (decisión 124).
  cajas_por_sucursal: "Cajas por sucursal",
  // E6: decisión 175 (textos delegados: lo más corto) + clave de la perilla (`lotes` y `calidad_de_lote`, e6-recetas-produccion-especificacion §3.7).
  lotes: "Lotes",
  calidad_de_lote: "Calidad de lote",
  // Decisión 175 (lo más corto) + clave de la perilla; el módulo se llama «Producción» en el prototipo aprobado produccion.html.
  produccion: "Producción",
  // `salon`: el nombre del módulo extra de pago (DEC-0201), el mismo rótulo que el módulo.
  salon: "Salón",
  // `vidriera_por_qr`: «Carta en línea» es el nombre de la pantalla de la carta real (carta-real-especificacion §1 E4 y §11 Q4, 12/11/2026); decisión 175 (textos
  // delegados: lo más corto). Texto de la consola de plataforma, pendiente del OK del dueño.
  vidriera_por_qr: "Carta en línea",
  // `vidriera_modelo_libro`: la carta pública como libro (DEC-CAT-003). Texto de la consola de plataforma, lo más corto; pendiente del OK del dueño.
  vidriera_modelo_libro: "Carta como libro",
  // `venta_por_fracciones_y_peso` (A7): «Fracciones» y «Peso» son los rótulos de «Cómo se vende» aprobados por el dueño el 14/11/2026 (`decisiones-del-dueno-2026-11.md`);
  // decisión 175 (textos delegados: lo más corto). Texto de la consola de plataforma, pendiente del OK del dueño (DEC-0372).
  venta_por_fracciones_y_peso: "Fracciones y peso",
  // `recepcion_separada` y `conciliacion_de_tres_vias` (compras N3 y N4): «Recepción separada» y «Tres vías» son los nombres de los niveles que el dueño ve en
  // `01-vision/escaleras-resumen-para-el-dueno.md` (filas N3 y N4, repositorio de documentación); decisión 175 (textos delegados: lo más corto). Texto de la consola
  // de plataforma, pendiente del OK del dueño (DEC-0702).
  recepcion_separada: "Recepción separada",
  conciliacion_de_tres_vias: "Tres vías",
  // `roles_propios_por_empresa` (H4b T4): «Roles propios» es el nombre de la función en el diseño de permisos configurables (`h4b-permisos-configurables.md`, repositorio de
  // documentación); decisión 175 (textos delegados: lo más corto). Texto de la consola de plataforma, pendiente del OK del dueño (DEC-1205).
  roles_propios_por_empresa: "Roles propios",
  // «Facturar antes de cobrar» (FAC-1): aprobado por el dueño el 26/11/2026 («Sí», Excel de decisiones pendientes del PR final, DEC-1242).
  facturar_antes_de_cobrar: "Facturar antes de cobrar",
  // A (DEC-CCL-021): «Cargar facturas a la cuenta» y su corte son textos de la consola de plataforma, lo más corto (decisión 175: textos delegados); pendientes del OK de Padre.
  cargar_facturas_a_cuenta: "Cargar facturas a la cuenta",
  cargar_facturas_cargadas_a_cuenta: "Cargar facturas a mano a la cuenta",
  corte_de_cargo_de_facturas: "Corte del cargo de facturas",
  // `cobro_de_senas`: aprobado por delegación del dueño de los textos de la seña (acta A-97). Texto de la consola de plataforma.
  cobro_de_senas: "Cobro de señas",
};

export const ROTULO_DE_MODULO: Readonly<Record<string, string>> = {
  administracion: "Administración",
  facturacion: "Facturación",
  catalogo: "Catálogo",
  stock: "Stock",
  produccion: "Producción",
  vidriera: "Vidriera",
  // Fuente de los tres rótulos: decisión 175 del dueño (09/11/2026, textos delegados: reutilizar lo aprobado, lo más corto).
  // `caja`: nombre del módulo en los prototipos aprobados caja.html y medios.html. `ventas`: palabra del módulo y de las
  // pantallas de venta aprobadas. `cierre`: nombre aprobado en las decisiones 158 y 163 y en la pantalla «Cierre del día».
  caja: "Caja",
  cierre: "Cierre del día",
  ventas: "Ventas",
  // `salon` y `comandas`: el nombre del módulo en E7 (mesas del salón y comandas a cocina; la maqueta `salon.html`) y en la decisión DEC-0014
  // del registro de decisiones («Salón extra de pago y comandas en todos los planes»); pendiente del OK del dueño (DEC-0203).
  salon: "Salón",
  comandas: "Comandas",
  // Fuente de los dos rótulos (DEC-0314): los nombres de los módulos en `e9-compras-especificacion.md` §3.0 y en `clientes-y-proveedores.md` («Clientes y
  // proveedores», el directorio) y `compras.md` («Compras»); decisión 175 (textos delegados: lo más corto).
  clientes: "Clientes y proveedores",
  compras: "Compras",
  // SUPUESTO (DEC-1224): el nombre del módulo de cuenta corriente de clientes, en las palabras del dueño («cuentas corrientes de clientes», 25/11/2026) y lo más corto.
  cuenta_corriente: "Cuenta corriente",
  // «Comprobantes de venta cargados» (CVC-2a): el nombre aprobado por el dueño el 08/12/2026 (DEC-CVC-012); el brief propone «Venta sin emisión» para el catálogo de planes y queda como pregunta al dueño.
  venta_sin_emision: "Comprobantes de venta cargados",
  // SUPUESTO (DEC-RES-015): «Reservas», la palabra del dueño para el módulo (PR-1 de Reservas).
  reservas: "Reservas",
  // El nombre del módulo de presupuestos (DEC-VEN-117), el mismo que en la pantalla de roles.
  presupuestos: "Presupuestos",
  // SUPUESTO (DEC-RES-193): «Abonos», la palabra del brief para el módulo.
  abonos: "Abonos",
  // SUPUESTO (DEC-IDE-030): el nombre del módulo de agencias, el mismo que en la pantalla de roles.
  agencias: "Agencias y comisiones",
  // SUPUESTO (DEC-IDE-022): el nombre del módulo de turnos, el mismo que en la pantalla de roles.
  turnos: "Turnos",
};

const buscar = (tabla: Readonly<Record<string, string>>, clave: string): string =>
  Object.hasOwn(tabla, clave) ? (tabla[clave] ?? clave) : clave;

/** Nombre en castellano de una perilla; una clave desconocida vuelve igual. */
export function rotuloDePerilla(clave: string): string {
  return buscar(ROTULO_DE_PERILLA, clave);
}

/** Nombre en castellano de un módulo; una clave desconocida vuelve igual. */
export function rotuloDeModulo(clave: string): string {
  return buscar(ROTULO_DE_MODULO, clave);
}

const SIN_DATO = "—";

/** Lo que se dice cuando un dato no se pudo leer (no se omite la línea ni se inventa un valor). */
const DATO_NO_DISPONIBLE = "dato no disponible";

/** «Sí»/«No» para un interruptor; el límite con punto de miles, o «Sin límite». */
export function textoDeValor(
  valor:
    { tipo: "INTERRUPTOR"; encendida: boolean } | { tipo: "LIMITE"; limite: number | "ILIMITADO" },
): string {
  const v = valor as unknown;
  if (typeof v !== "object" || v === null) return SIN_DATO;
  const { tipo, encendida, limite } = v as Record<string, unknown>;
  if (tipo === "INTERRUPTOR" && typeof encendida === "boolean") return encendida ? "Sí" : "No";
  if (tipo === "LIMITE") {
    if (limite === "ILIMITADO") return "Sin límite";
    if (typeof limite === "number" && Number.isInteger(limite) && limite >= 0) {
      return String(limite).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    }
  }
  return SIN_DATO;
}

const ROTULO_DE_ORIGEN: Readonly<Record<string, string>> = {
  BASE: "Valor base",
  PLAN: "Del plan",
  AJUSTE: "Ajuste manual",
};

export function rotuloDeOrigen(origen: string): string {
  return Object.hasOwn(ROTULO_DE_ORIGEN, origen)
    ? (ROTULO_DE_ORIGEN[origen] ?? SIN_DATO)
    : SIN_DATO;
}

type EstadoRotulado = { texto: string; tono: "exito" | "aviso" | "info" };

const ROTULO_DE_ESTADO: Readonly<Record<string, EstadoRotulado>> = {
  ACTIVO: { texto: "Activo", tono: "exito" },
  SOLO_LECTURA: { texto: "Solo lectura", tono: "aviso" },
  NO_ACTIVO: { texto: "No activo", tono: "info" },
};

export function rotuloDeEstadoDeModulo(estado: string): EstadoRotulado {
  if (!Object.hasOwn(ROTULO_DE_ESTADO, estado)) return { texto: SIN_DATO, tono: "info" };
  const r = ROTULO_DE_ESTADO[estado];
  return r === undefined ? { texto: SIN_DATO, tono: "info" } : { ...r };
}

/** «Empresas del cliente: 2 de 3.»; lo que no se pudo leer se dice, no se omite. */
export function textoDeEmpresasDelCliente(
  datos: { enUso: number; limite: number | "ILIMITADO" | null } | null,
): string {
  if (datos === null) return `Empresas del cliente: ${DATO_NO_DISPONIBLE}.`;
  if (datos.limite === null) {
    return `Empresas del cliente: ${String(datos.enUso)} en uso; el tope es ${DATO_NO_DISPONIBLE}.`;
  }
  const tope = datos.limite === "ILIMITADO" ? "sin límite" : String(datos.limite);
  return `Empresas del cliente: ${String(datos.enUso)} en uso, tope ${tope}.`;
}
