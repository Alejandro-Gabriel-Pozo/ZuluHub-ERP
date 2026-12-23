import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de las pantallas de Presupuestos (ver `registro.ts`). Los largos viven en `textos-de-presupuesto.ts`; las reglas de fechas y porcentajes, en sus primitivas. La descripción, la
 * cantidad, el precio y el IVA de cada renglón son los de «Emitir factura» (mismo componente).
 */
const FORMULARIO = "apps/web/ui/plantillas/presupuestos/FormularioDePresupuesto.cliente.tsx";
const RENGLONES = "apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx";
const LISTA = "apps/web/ui/plantillas/presupuestos/FiltroDeEstado.cliente.tsx";
const ACCIONES = "apps/web/ui/plantillas/presupuestos/AccionesDelPresupuesto.cliente.tsx";
const TEXTOS = "src/primitivas/texto/textos-de-presupuesto.ts";
const PLANTILLA = "apps/web/ui/plantillas/presupuestos/FormularioDeLaPlantilla.cliente.tsx";
const CONFIGURAR = ["presupuestos.configurar_documento"] as const;
const FECHA_CIVIL = "src/primitivas/tiempo/fecha-civil.ts";
const REQUIERE = { modulo: "presupuestos", estadoDeEmpresa: ["ACTIVE"] } as const;
const PREPARAR = ["presupuestos.preparar"] as const;

const DE = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-11.md (fila 174: el orquestador acepta las pantallas por delegación) y arquitectura/decisiones/registro/DEC-VEN-119.json; el alcance, DEC-VEN-115 (dueño)",
});

const deTexto = (para: string, consumidor: string = FORMULARIO): DefinicionDeDato => ({
  ficha: TEXTOS,
  propositos: [DE(para)],
  consumidores: [consumidor],
  ponerPor: PREPARAR,
  requiere: REQUIERE,
});
const deFecha = (para: string, consumidor: string = FORMULARIO): DefinicionDeDato => ({
  ficha: FECHA_CIVIL,
  propositos: [DE(para)],
  consumidores: [consumidor],
  ponerPor: PREPARAR,
  requiere: REQUIERE,
});

const deLaPlantilla = (ficha: string, para: string): DefinicionDeDato => ({
  ficha,
  propositos: [DE(para)],
  consumidores: [PLANTILLA],
  ponerPor: CONFIGURAR,
  requiere: REQUIERE,
});

export const DATOS_DE_PRESUPUESTOS = {
  "cliente-del-presupuesto": {
    ficha: "src/modulos/clientes/dominio/roles.ts",
    propositos: [DE("A qué cliente se le hace el presupuesto.")],
    consumidores: [FORMULARIO],
    ponerPor: PREPARAR,
    requiere: REQUIERE,
  },
  "titulo-del-presupuesto": deTexto("El título, el subtítulo y el destinatario de la hoja."),
  "seccion-del-presupuesto": deTexto("El título de cada sección y su descripción."),
  "motivo-del-presupuesto": {
    ...deTexto("Por qué se anula, se rechaza o se reemplaza un presupuesto.", ACCIONES),
    consumidores: [ACCIONES, FORMULARIO],
  },
  "servicio-del-presupuesto": deFecha("Desde y hasta cuándo es el servicio."),
  "validez-del-presupuesto": deFecha("El último día que vale."),
  "fecha-del-renglon-del-presupuesto": deFecha("El día del servicio de un renglón.", RENGLONES),
  "descuento-del-renglon-del-presupuesto": {
    ficha: "src/primitivas/cantidad/porcentaje.ts",
    propositos: [DE("El descuento en porcentaje de un renglón.")],
    consumidores: [RENGLONES],
    ponerPor: PREPARAR,
    requiere: REQUIERE,
  },
  "estado-del-presupuesto": {
    ficha: "src/modulos/presupuestos/dominio/estados.ts",
    propositos: [DE("Filtrar la lista por estado.")],
    consumidores: [LISTA],
    ponerPor: ["presupuestos.ver"],
    requiere: REQUIERE,
  },
  "texto-de-la-plantilla": deLaPlantilla(
    TEXTOS,
    "Banco, tipo de cuenta, dirección, firmante y cargo que se imprimen.",
  ),
  "razon-social-de-la-plantilla": deLaPlantilla(
    "src/primitivas/texto/nombre-o-razon-social.ts",
    "A nombre de quién sale el documento.",
  ),
  "cuit-de-la-plantilla": deLaPlantilla(
    "src/primitivas/identificacion-fiscal/cuit.ts",
    "El CUIT que se imprime.",
  ),
  "cuenta-de-la-plantilla": deLaPlantilla(
    "src/primitivas/banco/cbu.ts",
    "El CBU y el alias para transferir.",
  ),
  "telefono-de-la-plantilla": deLaPlantilla(
    "src/primitivas/contacto/telefono.ts",
    "El teléfono del pie.",
  ),
  "correo-de-la-plantilla": deLaPlantilla("src/primitivas/contacto/email.ts", "El correo del pie."),
  "web-de-la-plantilla": deLaPlantilla("src/primitivas/contacto/web.ts", "La web del pie."),
  "imagen-de-la-plantilla": deLaPlantilla(
    "src/modulos/presupuestos/dominio/imagen-de-plantilla.ts",
    "La imagen de la cabecera y la de la firma.",
  ),
} as const satisfies Record<string, DefinicionDeDato>;
