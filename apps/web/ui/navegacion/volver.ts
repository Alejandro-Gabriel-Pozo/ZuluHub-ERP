/**
 * ADÓNDE LLEVA «VOLVER» EN CADA PANTALLA (DEC-PAN-132; dueño: «SI VOLVER EN TODAS, se lo dije a la sesion»). Un solo lugar: cada página de `(operacion)` queda clasificada acá, o por estar en el menú.
 * Las rutas se escriben como las carpetas (`[id]`); un `[dato]` del destino se toma del mismo `[dato]` de la pantalla donde se está. Pura: sin Next ni servidor.
 * Previene: una pantalla sin salida hacia atrás. Chequeo: `test/arquitectura/volver-en-todas.test.ts` (toda página clasificada y todo destino existente) y `volver.test.ts`.
 */

/** Pantalla → pantalla a la que vuelve. Manda sobre el menú: varias de «Cuenta» también están en él. */
export const VUELVE_A: Readonly<Record<string, string>> = {
  "/reservas/consultas/consulta": "/reservas/consultas",
  "/reservas/consultas/nueva": "/reservas/consultas",
  // Caja
  "/caja/caja-fuerte/[cajaFuerteId]": "/caja/caja-fuerte",
  "/caja/cajas": "/cuenta",
  "/caja/cajas/[id]": "/caja/cajas",
  "/caja/cajas/nuevo": "/caja/cajas",
  "/caja/cuenta-corriente/[parteId]": "/caja/cuenta-corriente",
  "/caja/cobrar-deuda/[clienteId]": "/caja/cobrar-deuda",
  "/caja/cobrar-deuda/[clienteId]/saldo-a-favor": "/caja/cobrar-deuda/[clienteId]",
  "/caja/cuenta-corriente/[parteId]/cobrar": "/caja/cuenta-corriente/[parteId]",
  "/caja/cuenta-corriente/[parteId]/cobrar-a-cuenta": "/caja/cuenta-corriente/[parteId]",
  "/caja/cuenta-corriente/[parteId]/condiciones": "/caja/cuenta-corriente/[parteId]",
  "/caja/cuenta-corriente/[parteId]/anular-cobranza/[ingresoId]":
    "/caja/cuenta-corriente/[parteId]",
  "/caja/cuenta-corriente/[parteId]/compensar": "/caja/cuenta-corriente/[parteId]",
  "/caja/cuenta-corriente/[parteId]/saldo-inicial": "/caja/cuenta-corriente/[parteId]",
  "/caja/cuenta-corriente/[parteId]/saldo-a-favor": "/caja/cuenta-corriente/[parteId]",
  "/caja/cuenta-corriente/habilitar": "/caja/cuenta-corriente",
  "/caja/cuentas-de-cobro": "/cuenta",
  "/caja/cuentas-de-cobro/[id]": "/caja/cuentas-de-cobro",
  "/caja/cuentas-de-cobro/nuevo": "/caja/cuentas-de-cobro",
  "/caja/medios-de-pago": "/cuenta",
  "/caja/medios-de-pago/[id]": "/caja/medios-de-pago",
  "/caja/medios-de-pago/nuevo": "/caja/medios-de-pago",
  // Catálogo
  "/catalogo/carta-en-linea/cuentas-de-fotos": "/catalogo/carta-en-linea",
  "/catalogo/familias/[id]": "/catalogo/familias",
  "/catalogo/familias/[id]/nombre": "/catalogo/familias/[id]",
  "/catalogo/familias/nueva": "/catalogo/familias",
  "/catalogo/familias/[id]/agregar": "/catalogo/familias/[id]",
  "/catalogo/produccion/[id]": "/catalogo/produccion",
  "/catalogo/produccion/[id]/cerrar": "/catalogo/produccion/[id]",
  "/catalogo/produccion/nueva": "/catalogo/produccion",
  "/catalogo/productos/[id]": "/catalogo/productos",
  "/catalogo/productos/[id]/compra": "/catalogo/productos/[id]",
  "/catalogo/productos/[id]/compra/[presentacionId]": "/catalogo/productos/[id]/compra",
  "/catalogo/productos/[id]/compra/nueva": "/catalogo/productos/[id]/compra",
  "/catalogo/productos/[id]/opciones": "/catalogo/productos/[id]",
  "/catalogo/productos/[id]/opciones/[grupoId]": "/catalogo/productos/[id]/opciones",
  "/catalogo/productos/[id]/opciones/[grupoId]/consumo":
    "/catalogo/productos/[id]/opciones/[grupoId]",
  "/catalogo/productos/[id]/opciones/nuevo": "/catalogo/productos/[id]/opciones",
  "/catalogo/productos/[id]/opciones/variante": "/catalogo/productos/[id]/opciones",
  "/catalogo/productos/[id]/precios": "/catalogo/productos/[id]",
  "/catalogo/productos/[id]/precios/medidas": "/catalogo/productos/[id]/precios",
  "/catalogo/productos/carga-rapida": "/catalogo/productos",
  "/catalogo/productos/codigos": "/catalogo/productos",
  "/catalogo/productos/nuevo": "/catalogo/productos",
  "/catalogo/promociones/[id]": "/catalogo/promociones",
  "/catalogo/promociones/nueva": "/catalogo/promociones",
  "/catalogo/recetas/[productoId]": "/catalogo/recetas",
  "/catalogo/recetas/[productoId]/cocina": "/catalogo/recetas/[productoId]",
  "/catalogo/recetas/[productoId]/editar": "/catalogo/recetas/[productoId]",
  "/catalogo/recetas/[productoId]/versiones": "/catalogo/recetas/[productoId]",
  "/catalogo/recetas/[productoId]/versiones/comparar": "/catalogo/recetas/[productoId]/versiones",
  "/catalogo/recetas/nueva": "/catalogo/recetas",
  "/catalogo/secciones/[id]": "/catalogo/secciones",
  "/catalogo/secciones/[id]/agregar": "/catalogo/secciones/[id]",
  "/catalogo/secciones/[id]/nombre": "/catalogo/secciones/[id]",
  "/catalogo/secciones/nueva": "/catalogo/secciones",
  // Compras
  "/compras/[id]/cambiar-comprobante": "/compras/[id]",
  "/compras/[id]/cargar-factura": "/compras/[id]",
  "/compras/[id]/corregir/[linea]": "/compras/[id]",
  "/compras/[id]/pago": "/compras/[id]",
  "/compras/devoluciones/nueva": "/compras/devoluciones",
  "/compras/facturas/[id]/conciliar": "/compras/facturas/[id]",
  "/compras/facturas/[id]/notas": "/compras/facturas/[id]",
  "/compras/facturas/[id]/notas/nueva": "/compras/facturas/[id]/notas",
  "/compras/facturas/[id]/reemplazar": "/compras/facturas/[id]",
  "/compras/facturas/nueva": "/compras/facturas",
  "/compras/facturas/sin-confirmar": "/compras/facturas",
  "/compras/gastos/[id]/ajustar": "/compras/gastos/[id]",
  "/compras/gastos/nuevo": "/compras/gastos",
  "/compras/nueva": "/compras",
  "/compras/ordenes/nueva": "/compras/ordenes",
  "/compras/proveedores/[id]/pedir-pago": "/compras/proveedores/[id]",
  "/compras/recepciones/recibir": "/compras/recepciones",
  // Cuenta, facturación y configuración
  "/configuracion": "/cuenta",
  "/configuracion-fiscal": "/cuenta",
  "/cuenta/contacto-de-la-sucursal": "/cuenta",
  "/cuenta/roles": "/cuenta",
  "/cuenta/roles/[rolId]": "/cuenta/roles",
  "/cuenta/roles/nuevo": "/cuenta/roles",
  "/cuenta/sucursales": "/cuenta",
  "/cuenta/sucursales/nueva": "/cuenta/sucursales",
  "/cuenta/usuarios": "/cuenta",
  "/cuenta/usuarios/[personaId]": "/cuenta/usuarios",
  "/cuenta/usuarios/invitaciones/[id]": "/cuenta/usuarios",
  "/cuenta/usuarios/invitar": "/cuenta/usuarios",
  "/facturacion/comprobantes/[id]": "/facturacion/comprobantes",
  "/facturacion/comprobantes/[id]/imprimir": "/facturacion/comprobantes/[id]",
  "/facturacion/comprobantes/pendientes": "/facturacion/comprobantes",
  "/facturacion/comprobantes/pendientes/sena": "/facturacion/comprobantes/pendientes",
  // El cliente viaja en la consulta (`?cliente=`), no en la ruta.
  "/facturacion/comprobantes/por-cliente": "/clientes/[cliente]",
  // Salón, stock, ventas cargadas, presupuestos y reservas
  "/salon/plano": "/salon/mesas",
  "/stock/carga-inicial": "/stock/existencias",
  "/stock/conteo/revisar": "/stock/conteo",
  "/stock/depositos/[id]/editar": "/stock/depositos",
  "/stock/depositos/nuevo": "/stock/depositos",
  "/stock/lotes/corregir": "/stock/lotes",
  "/stock/lotes/reasignar": "/stock/lotes",
  "/stock/movimientos/[id]/anular": "/stock/movimientos",
  "/stock/movimientos/ajustar": "/stock/movimientos",
  "/stock/movimientos/entrada": "/stock/movimientos",
  "/stock/movimientos/salida": "/stock/movimientos",
  "/stock/movimientos/transferir": "/stock/movimientos",
  "/ventas-cargadas/[id]": "/ventas-cargadas",
  "/ventas-cargadas/[id]/anular": "/ventas-cargadas/[id]",
  "/ventas-cargadas/[id]/corregir": "/ventas-cargadas/[id]",
  "/ventas-cargadas/cargar": "/ventas-cargadas",
  "/ventas-cargadas/conceptos": "/ventas-cargadas",
  "/ventas-cargadas/importar": "/ventas-cargadas",
  "/ventas-cargadas/puntos-de-venta": "/ventas-cargadas",
  "/presupuestos/[id]": "/presupuestos",
  "/presupuestos/[id]/editar": "/presupuestos/[id]",
  "/presupuestos/[id]/reemplazar": "/presupuestos/[id]",
  "/presupuestos/nuevo": "/presupuestos",
  "/presupuestos/plantilla": "/presupuestos",
  "/reservas/reserva": "/reservas/calendario",
};

/** Pantallas que ya traen su propia forma de volver: la pieza común no agrega otra. */
export const YA_VUELVEN: readonly string[] = [
  // Sin la flecha común (dictamen de Diseño, 24/12/2026): Emitir tiene «Volver» entre pasos (la flecha perdería la factura cargada) y la diferencia ya vuelve con su filtro.
  "/compras/diferencias/[id]",
  "/facturacion/comprobantes/emitir",
  "/facturacion/comprobantes/emitir/venta/[ticketId]",
  "/clientes/[id]",
  "/clientes/nuevo",
  // La cuenta de la estadía trae su «Volver» a la reserva desde la que se abrió (la dirección pide el id de la reserva, que no está en la ruta).
  "/reservas/cuenta",
  // Igual que la cuenta: trae su «Volver» a la reserva desde la que se abrió.
  "/reservas/cobro",
  // Facturar la estadía trae su «Volver» a la cuenta, con la misma dirección (la flecha común no puede saber de qué estadía venía).
  "/reservas/cuenta/facturar",
  "/compras/[id]",
  "/compras/devoluciones/[id]",
  "/compras/diferencias/tolerancias",
  "/compras/facturas/[id]",
  "/compras/gastos/[id]",
  "/compras/ordenes/[id]",
  "/compras/pedidos-de-pago/[id]",
  "/compras/proveedores/[id]",
  "/compras/proveedores/[id]/facturas",
  "/compras/recepciones/[id]",
  "/configuracion-fiscal/certificado-de-arca",
  "/configuracion-fiscal/certificado-de-arca/[ambiente]",
  "/configuracion-fiscal/datos-fiscales",
  "/configuracion-fiscal/puntos-de-venta",
  "/configuracion-fiscal/puntos-de-venta/[id]",
  "/configuracion-fiscal/puntos-de-venta/[id]/activar",
  "/configuracion-fiscal/puntos-de-venta/nuevo",
  "/configuracion-fiscal/puntos-de-venta/traer-desde-arca",
  "/facturacion/comprobantes/[id]/anular",
  "/reservas/tarifas/tarifa",
  "/reservas/vincular-cliente",
  "/salon/cuenta/[mesaId]",
  "/salon/cuenta/[mesaId]/cobrar",
  "/salon/impresoras/[id]",
  "/salon/impresoras/nueva",
  "/salon/mesas/[id]",
  "/salon/mesas/nueva",
  "/ventas/servicios/[servicioId]",
  "/ventas/tickets-del-dia/[ticketId]",
];

/** Con formulario largo: sin flecha hasta que avisen de los datos sin guardar (`AvisoDeCambiosSinGuardar`). Solo baja. */
export const ESPERAN_EL_AVISO: readonly string[] = [
  "/presupuestos/nuevo",
  "/presupuestos/[id]/editar",
  "/presupuestos/[id]/reemplazar",
  "/presupuestos/plantilla",
  "/ventas-cargadas/cargar",
  "/ventas-cargadas/[id]/corregir",
  "/stock/carga-inicial",
  "/stock/conteo/revisar",
];

/** Sin «Volver» y sin estar en el menú, cada una con su motivo. Las del menú no se listan: salen del menú. */
export const SIN_VOLVER: Readonly<Record<string, string>> = {
  "/": "es el Inicio",
  "/cuenta": "es un destino fijo de la navegación",
  "/sucursal": "se llega al entrar, para elegir sucursal: no hay pantalla anterior",
  "/stock/conteo": "es una pestaña de Stock",
  "/stock/depositos": "es una pestaña de Stock",
  "/stock/diferencias": "es una pestaña de Stock",
  "/stock/excepciones": "es una pestaña de Stock",
  "/stock/lotes": "es una pestaña de Stock",
  "/stock/movimientos": "es una pestaña de Stock",
  "/stock/sin-descontar": "es una pestaña de Stock",
  "/stock/valorizado": "es una pestaña de Stock",
};

const esDato = (segmento: string): boolean => segmento.startsWith("[");
const partes = (ruta: string): readonly string[] => ruta.split("/").filter((s) => s !== "");
/** Lo que puede tener un dato de la ruta: un id o una palabra, nunca algo que arme otra dirección. */
const DATO_PERMITIDO = /^[A-Za-z0-9_-]{1,64}$/;

/** El patrón que corresponde a una ruta real: el fijo gana sobre el que lleva datos (`/compras/nueva` antes que `/compras/[id]`). */
export function patronDe(ruta: string, patrones: readonly string[]): string | null {
  const reales = partes(ruta);
  let mejor: string | null = null;
  let menosDatos = Number.POSITIVE_INFINITY;
  for (const patron of patrones) {
    const propias = partes(patron);
    if (propias.length !== reales.length) continue;
    if (!propias.every((p, i) => esDato(p) || p === reales[i])) continue;
    const datos = propias.filter(esDato).length;
    if (datos < menosDatos) {
      mejor = patron;
      menosDatos = datos;
    }
  }
  return mejor;
}

/** Todas las rutas clasificadas acá: hace falta la lista entera para no confundir `/x/nuevo` con `/x/[id]`. */
const PATRONES_CLASIFICADOS: readonly string[] = [
  ...Object.keys(VUELVE_A),
  ...YA_VUELVEN,
  ...Object.keys(SIN_VOLVER),
];

/**
 * La dirección a la que vuelve la pantalla que se está viendo, o `null` si no lleva «Volver» de la pieza común. `consulta` da el valor de un dato de la dirección que no está en la ruta. Un dato que no
 * tiene la forma permitida no se usa: se vuelve a la lista (el tramo anterior al dato).
 */
export function destinoDeVolver(
  ruta: string,
  consulta: (nombre: string) => string | null,
): string | null {
  const patron = patronDe(ruta, PATRONES_CLASIFICADOS);
  // A la reserva y a la cuenta del cliente se llega también desde una factura: con ese dato, se vuelve a la factura.
  const factura =
    patron === "/reservas/reserva" || patron === "/caja/cuenta-corriente/[parteId]"
      ? consulta("factura")
      : null;
  if (factura !== null && DATO_PERMITIDO.test(factura)) {
    return `/facturacion/comprobantes/${factura}`;
  }
  const padre = patron === null ? undefined : VUELVE_A[patron];
  if (patron === null || padre === undefined || ESPERAN_EL_AVISO.includes(patron)) return null;
  const propias = partes(patron);
  const reales = partes(ruta);
  const armadas: string[] = [];
  for (const segmento of partes(padre)) {
    if (!esDato(segmento)) {
      armadas.push(segmento);
      continue;
    }
    const enLaRuta = propias.indexOf(segmento);
    const valor = enLaRuta === -1 ? consulta(segmento.slice(1, -1)) : reales[enLaRuta];
    if (valor === null || valor === undefined || !DATO_PERMITIDO.test(valor)) break;
    armadas.push(valor);
  }
  return `/${armadas.join("/")}`;
}
