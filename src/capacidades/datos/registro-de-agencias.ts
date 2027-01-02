import type { ClaveAccion } from "../modulos/catalogo";
import type { DefinicionDeDato } from "./tipos-de-datos";

/** Los datos de las pantallas de «Agencias y comisiones» (DEC-RES-221) del registro de datos (ver `registro.ts`). La regla de cada dato vive en su primitiva; el servidor decide. */
const DIRECTORIO = "apps/web/ui/plantillas/agencias/";
const FUENTE =
  "arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-127 punto 1 (agencias y comisiones, extra aparte; DEC-RES-221) y DEC-PAN-240";

const dato = (
  ficha: string,
  para: string,
  consumidor: string,
  ponerPor: ClaveAccion,
): DefinicionDeDato => ({
  ficha,
  propositos: [{ para, fuente: FUENTE }],
  consumidores: [`${DIRECTORIO}${consumidor}`],
  ponerPor: [ponerPor],
  requiere: { modulo: "agencias", estadoDeEmpresa: ["ACTIVE"] },
});

export const DATOS_DE_AGENCIAS = {
  "cliente-de-la-agencia": dato(
    "src/primitivas/identificadores/marca.ts",
    "Qué cliente del directorio es la agencia externa.",
    "FormularioDeAgencia.cliente.tsx",
    "agencias.gestionar",
  ),
  "porcentaje-de-comision-de-la-agencia": dato(
    "src/primitivas/cantidad/porcentaje-de-comision.ts",
    "Qué porcentaje del alojamiento se le reconoce a la agencia: de 0 a 100 con hasta dos decimales.",
    "FormularioDeAgencia.cliente.tsx",
    "agencias.gestionar",
  ),
  "agencia-de-la-reserva": dato(
    "src/primitivas/identificadores/marca.ts",
    "Qué agencia trajo la reserva.",
    "BloqueDeAgencia.cliente.tsx",
    "agencias.asignar",
  ),
  "habitacion-de-la-agencia": dato(
    "src/primitivas/identificadores/marca.ts",
    "A qué habitación de la reserva (o a toda) se le pone la agencia.",
    "BloqueDeAgencia.cliente.tsx",
    "agencias.asignar",
  ),
  "salida-desde-para-liquidar": dato(
    "src/primitivas/tiempo/fecha-civil.ts",
    "Mostrar las habitaciones que salieron desde esa fecha.",
    "Liquidar.cliente.tsx",
    "agencias.liquidar",
  ),
  "salida-hasta-para-liquidar": dato(
    "src/primitivas/tiempo/fecha-civil.ts",
    "Mostrar las habitaciones que salieron hasta esa fecha.",
    "Liquidar.cliente.tsx",
    "agencias.liquidar",
  ),
  "habitacion-a-liquidar": dato(
    "src/primitivas/identificadores/marca.ts",
    "Qué habitaciones entran en la liquidación.",
    "Liquidar.cliente.tsx",
    "agencias.liquidar",
  ),
  "comision-acordada-con-la-agencia": dato(
    "src/primitivas/dinero/importe.ts",
    "Cuánto se acordó reconocerle a la agencia, en pesos: puede no ser lo calculado.",
    "Liquidar.cliente.tsx",
    "agencias.liquidar",
  ),
  "motivo-de-la-comision-acordada": dato(
    "src/primitivas/texto/motivo-de-precio.ts",
    "Por qué lo acordado no es lo calculado: obligatorio si difieren.",
    "Liquidar.cliente.tsx",
    "agencias.liquidar",
  ),
  "motivo-de-la-anulacion-de-la-liquidacion": dato(
    "src/primitivas/texto/motivo-de-precio.ts",
    "Por qué se anula una liquidación.",
    "Historial.cliente.tsx",
    "agencias.anular_liquidacion",
  ),
} as const;
