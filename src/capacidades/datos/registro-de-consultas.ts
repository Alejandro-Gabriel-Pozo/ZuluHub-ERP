import type { ClaveAccion } from "../modulos/catalogo";
import type { DefinicionDeDato } from "./tipos-de-datos";

/** Los datos de las pantallas de «Consultas» de alojamiento (DEC-RES-228) del registro de datos (ver `registro.ts`). El servidor decide. */
const DIRECTORIO = "apps/web/ui/plantillas/consultas/";
const FUENTE = "arquitectura/operaciones/consultas-de-alojamiento.md (DEC-RES-228 y 229)";

const dato = (ficha: string, para: string, consumidor: string): DefinicionDeDato => ({
  ficha,
  propositos: [{ para, fuente: FUENTE }],
  consumidores: [`${DIRECTORIO}${consumidor}`],
  ponerPor: ["consultas.atender" satisfies ClaveAccion],
  requiere: { modulo: "consultas_de_alojamiento", estadoDeEmpresa: ["ACTIVE"] },
});

const DEL_ALTA = "FormularioDeConsulta.cliente.tsx";
const DE_LA_FICHA = "AccionesDeLaConsulta.cliente.tsx";
const DEL_DOMINIO = "src/modulos/reservas/dominio/consulta-de-alojamiento.ts";

export const DATOS_DE_CONSULTAS = {
  "nombre-de-quien-consulta": dato(DEL_DOMINIO, "Quién preguntó por lugar.", DEL_ALTA),
  "telefono-de-quien-consulta": dato(DEL_DOMINIO, "Dónde llamarlo.", DEL_ALTA),
  "email-de-quien-consulta": dato(DEL_DOMINIO, "Dónde escribirle.", DEL_ALTA),
  "entrada-consultada": dato(
    "src/primitivas/tiempo/fecha-civil.ts",
    "Desde qué noche pregunta.",
    DEL_ALTA,
  ),
  "salida-consultada": dato("src/primitivas/tiempo/fecha-civil.ts", "Qué día se iría.", DEL_ALTA),
  "adultos-consultados": dato(DEL_DOMINIO, "Cuántos adultos serían.", DEL_ALTA),
  "menores-consultados": dato(DEL_DOMINIO, "Cuántos menores serían.", DEL_ALTA),
  "mensaje-de-la-consulta": dato(
    "src/primitivas/texto/mensaje-de-consulta.ts",
    "Lo que pidió además.",
    DEL_ALTA,
  ),
  "motivo-del-descarte-de-la-consulta": dato(
    "src/primitivas/texto/motivo-de-cancelacion-de-estadia.ts",
    "Por qué se descarta (opcional).",
    DE_LA_FICHA,
  ),
  "ficha-de-cliente-para-la-consulta": dato(
    "src/primitivas/identificadores/marca.ts",
    "Cuál de las fichas parecidas es, o si es una nueva.",
    DE_LA_FICHA,
  ),
} as const;
