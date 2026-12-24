import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  DatosParaCargar,
  EstadoDelTope,
  FacturaCandidata,
} from "../modulos/venta_sin_emision/publico";
import {
  entradaDeBuscarClientes,
  entradaDeLasFacturasParaUnaNota,
  entradaDeLosTickets,
  entradaDeLosDatosParaCargar,
  entradaDelTopeDelComprobante,
} from "./entradas-de-venta-sin-emision";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { accionDeVentaSinEmision } from "./errores-de-venta-sin-emision";
import type { Web } from "./web";

/**
 * Las LECTURAS del formulario de carga manual de un comprobante para las pantallas (CVC-3c-1). Solo leen: no escriben ni auditan. La empresa y quién mira salen de la sesión; el permiso (`ventas_cargadas.cargar`),
 * la sucursal (la elegida, verificada contra el alcance; nunca «todas») y el alcance del operador los decide la consulta del módulo. Todo sale campo por campo (lista de permitidos): los importes como texto decimal
 * exacto, las fechas como `AAAA-MM-DD`; no salen la clave de idempotencia, la versión ni quién creó un concepto. El monto del tope de consumidor final NO sale: solo si el total lo alcanza.
 * Todo rechazo de negocio sale como el genérico, salvo la sucursal sin elegir (su texto ya existe). Chequeo: `test/integracion/datos-para-cargar-web.test.ts`.
 */

export type DependenciasDeDatosParaCargarWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeVentaSinEmision"]>,
    | "datosParaCargarUnComprobante"
    | "facturasParaUnaNota"
    | "topeDelComprobante"
    | "clientesParaCargar"
    | "ticketsParaIncluir"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type DatosParaCargarParaLaPantalla = Readonly<{
  sucursal: Readonly<{ id: string; nombre: string; activa: boolean }>;
  sucursalesParaElegir: readonly Readonly<{ id: string; nombre: string; activa: boolean }>[];
  fecha: string;
  puntos: readonly Readonly<{
    id: string;
    numero: number;
    letrasPermitidas: readonly ("A" | "B" | "C")[];
    letrasVerificables: boolean;
    siguientes: readonly Readonly<{ tipo: string; numero: number | null }>[];
  }>[];
  conceptos: readonly Readonly<{ id: string; nombre: string; alicuotaPorDefecto: string }>[];
  medios: readonly Readonly<{ id: string; tipo: string; nombre: string | null }>[];
}>;

export type FacturaParaLaPantalla = Readonly<{
  id: string;
  tipo: string;
  puntoId: string;
  puntoNumero: number;
  numero: number;
  fecha: string;
  total: string;
  saldo: string;
  clienteId: string | null;
  receptorNombre: string | null;
  receptorDocumento: string | null;
}>;

const aLosDatos = (d: DatosParaCargar): DatosParaCargarParaLaPantalla => ({
  sucursal: { id: d.sucursal.id, nombre: d.sucursal.nombre, activa: d.sucursal.activa },
  sucursalesParaElegir: d.sucursalesParaElegir.map((s) => ({
    id: s.id,
    nombre: s.nombre,
    activa: s.activa,
  })),
  fecha: d.fecha,
  puntos: d.puntos.map((p) => ({
    id: p.id,
    numero: p.numero,
    letrasPermitidas: [...p.letrasPermitidas],
    letrasVerificables: p.letrasVerificables,
    siguientes: p.siguientes.map((x) => ({ tipo: x.tipo, numero: x.numero })),
  })),
  conceptos: d.conceptos.map((c) => ({
    id: c.id,
    nombre: c.nombre,
    alicuotaPorDefecto: c.alicuotaPorDefecto,
  })),
  medios: d.medios.map((m) => ({ id: m.id, tipo: m.tipo, nombre: m.nombre })),
});

const aLaFactura = (f: FacturaCandidata): FacturaParaLaPantalla => ({
  id: f.id,
  tipo: f.tipo,
  puntoId: f.puntoId,
  puntoNumero: f.puntoNumero,
  numero: f.numero,
  fecha: f.fecha,
  total: f.total,
  saldo: f.saldo,
  clienteId: f.clienteId,
  receptorNombre: f.receptorNombre,
  receptorDocumento: f.receptorDocumento,
});

/** Lo que ofrece el formulario en la sucursal de la persona: puntos activos con sus letras y el siguiente número sugerido por tipo, conceptos y medios. */
export function leerLosDatosParaCargar(
  d: DependenciasDeDatosParaCargarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<DatosParaCargarParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeLosDatosParaCargar,
    (entrada) =>
      d.consultas().datosParaCargarUnComprobante(contexto, {
        sucursalElegida: entrada.sucursalElegida ?? null,
        fecha: entrada.fecha,
      }),
    aLosDatos,
  );
}

/** Las facturas vigentes de la sucursal con su saldo acreditable, por número o por nombre (con tope). */
export function leerLasFacturasParaUnaNota(
  d: DependenciasDeDatosParaCargarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<readonly FacturaParaLaPantalla[]>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeLasFacturasParaUnaNota,
    (entrada) =>
      d.consultas().facturasParaUnaNota(contexto, {
        sucursalElegida: entrada.sucursalElegida ?? null,
        numero: entrada.numero,
        texto: entrada.texto,
      }),
    (facturas) => facturas.map(aLaFactura),
  );
}

/** Si un total en una fecha llega al tope del consumidor final. Solo informa; el servidor rechaza al guardar si corresponde. */
export function leerElTopeDelComprobante(
  d: DependenciasDeDatosParaCargarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ estado: EstadoDelTope }>>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDelTopeDelComprobante,
    (entrada) =>
      d.consultas().topeDelComprobante(contexto, { fecha: entrada.fecha, total: entrada.total }),
    (r) => ({ estado: r.estado }),
  );
}

export type ClienteParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  documento: string | null;
}>;
export type TicketParaLaPantalla = Readonly<{
  id: string;
  numero: number;
  fecha: string;
  importe: string;
}>;

/** Los clientes con cuenta habilitada para el campo «Cliente»: nombre y documento, sin saldos. */
export function leerLosClientesParaCargar(
  d: DependenciasDeDatosParaCargarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<readonly ClienteParaLaPantalla[]>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeBuscarClientes,
    (entrada) => d.consultas().clientesParaCargar(contexto, entrada),
    (clientes) => clientes.map((c) => ({ id: c.id, nombre: c.nombre, documento: c.documento })),
  );
}

/** Los tickets sin facturar de ese cliente que la factura puede incluir (vacío: no hay qué preguntar). */
export function leerLosTicketsParaIncluir(
  d: DependenciasDeDatosParaCargarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<readonly TicketParaLaPantalla[]>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeLosTickets,
    (entrada) => d.consultas().ticketsParaIncluir(contexto, entrada),
    (tickets) =>
      tickets.map((t) => ({ id: t.id, numero: t.numero, fecha: t.fecha, importe: t.importe })),
  );
}
