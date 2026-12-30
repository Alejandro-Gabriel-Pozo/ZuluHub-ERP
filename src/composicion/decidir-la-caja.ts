/** Las cajas de la sucursal con su sesión y la jornada de hoy, como las entrega `cajasParaCobrar` (la forma, sin importar de dónde venga). */
export type EstadoDeLasCajas = Readonly<{
  cajas: readonly Readonly<{
    cajaId: string;
    estado: "SIN_SESION" | "ABIERTA" | "EN_CIERRE";
    jornadaVencida: boolean;
  }>[];
  jornadaActual: Readonly<{ estado: "ABIERTA" | "EN_AUDITORIA" | "CERRADA" }>;
}>;

export type MotivoDeNoCobrar = "DIA_EN_CIERRE" | "DIA_CERRADO" | "CAJA_EN_CIERRE";

export type DecisionDeLaCaja =
  | Readonly<{ tipo: "LISTA"; cajaId: string }>
  | Readonly<{ tipo: "ABRIR_LA_CAJA" }>
  /** La sucursal no tiene ninguna caja creada (con la jornada abierta): la pantalla lo dice con el texto aprobado de «Todavía no hay una caja en esta sucursal». */
  | Readonly<{ tipo: "SIN_CAJA_CREADA" }>
  /** `motivo`, cuando se puede decir cómo salir: con el día cerrado la venta ni arma la cuenta; con el día o la caja en cierre se arma y se cobra al cancelarlo (DEC-VEN-190). */
  | Readonly<{ tipo: "NO_PERMITIDO"; motivo?: MotivoDeNoCobrar }>;

/**
 * En qué caja se cobra, a partir de las cajas de la sucursal y la jornada de hoy. Nace cerrado (DEC-0502): se cobra solo con UNA caja abierta, de la jornada de hoy, con la jornada abierta. Sin ninguna
 * sesión abierta (todas sin sesión) la pantalla pide abrir la caja; con ninguna caja creada (y el día abierto) lo dice con su texto aprobado; con el día en cierre o cerrado, la caja en cierre, una sesión
 * vencida o más de una abierta (no se elige una por la persona) es el genérico. Ante la duda cierra: nunca se asume una caja.
 */
export function decidirLaCaja(estado: EstadoDeLasCajas): DecisionDeLaCaja {
  const jornada = estado.jornadaActual.estado;
  const noPermitido = { tipo: "NO_PERMITIDO" } as const;
  if (jornada !== "ABIERTA") {
    return { ...noPermitido, motivo: jornada === "CERRADA" ? "DIA_CERRADO" : "DIA_EN_CIERRE" };
  }
  const abiertas = estado.cajas.filter((c) => c.estado === "ABIERTA");
  if (abiertas.length > 1) return noPermitido;
  const unica = abiertas[0];
  if (unica !== undefined) {
    return unica.jornadaVencida ? noPermitido : { tipo: "LISTA", cajaId: unica.cajaId };
  }
  if (estado.cajas.length === 0) return { tipo: "SIN_CAJA_CREADA" };
  // Con la jornada abierta y la caja contándose, la venta rápida dice cómo salir: cancelar el cierre.
  if (estado.cajas.some((c) => c.estado === "EN_CIERRE")) {
    return { ...noPermitido, motivo: "CAJA_EN_CIERRE" };
  }
  return { tipo: "ABRIR_LA_CAJA" };
}

export type DecisionParaCobrar =
  | Exclude<DecisionDeLaCaja, { tipo: "LISTA" }>
  | Readonly<{ tipo: "LISTA"; cajaId: string }>
  /** Hay más de una abierta: la elige la persona (dueño, 29/12/2026). */
  | Readonly<{ tipo: "ELEGIR"; cajaIds: readonly string[] }>;

/**
 * En qué caja entra un COBRO (dueño, 29/12/2026, DEC-CAJ-175): con una abierta no se pregunta, con más de una se elige, y la de una jornada anterior sirve (la pantalla avisa antes de cobrar). Solo para
 * cobrar: devolver plata sigue con `decidirLaCaja`. El día de hoy en cierre o cerrado y la falta de caja abierta se resuelven igual que ahí; el caso de uso vuelve a exigir la caja y su jornada al escribir.
 */
export function decidirLaCajaParaCobrar(estado: EstadoDeLasCajas): DecisionParaCobrar {
  const abiertas = estado.cajas.filter((c) => c.estado === "ABIERTA");
  if (estado.jornadaActual.estado !== "ABIERTA" || abiertas.length === 0) {
    return decidirLaCaja(estado);
  }
  const unica = abiertas[0];
  if (abiertas.length === 1 && unica !== undefined) return { tipo: "LISTA", cajaId: unica.cajaId };
  return { tipo: "ELEGIR", cajaIds: abiertas.map((c) => c.cajaId) };
}
