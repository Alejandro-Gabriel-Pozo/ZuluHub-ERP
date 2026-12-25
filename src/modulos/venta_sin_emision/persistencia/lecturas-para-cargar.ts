import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

/**
 * Las lecturas que alimentan el formulario de CARGA MANUAL de un comprobante (CVC-3c-1): solo leen, nunca escriben. Todas filtran por la empresa del contexto (y por la sucursal que ya resolvió el servidor, en las facturas).
 * Los importes salen como texto decimal (`numeric(18,2)`), nunca como `number`. Nada de lo que sale lleva la clave de idempotencia ni la huella.
 *  - Medios de pago ACTIVOS de la empresa (para elegir cómo se cobró).
 *  - El mayor número VIGENTE (no anulado) por tipo de un punto: de ahí sale el siguiente sugerido (el anulado libera su número: no cuenta).
 *  - Facturas candidatas para una nota: vigentes (no anuladas), de la sucursal activa, con su SALDO ACREDITABLE (el total menos las notas de crédito vigentes que ya las nombran), buscadas por número o por el nombre del cliente,
 *    con un tope fijo de resultados.
 */

export type MedioParaElegir = Readonly<{ id: string; tipo: string; nombre: string | null }>;

export type MayorNumeroVigente = Readonly<{ tipo: string; numero: number }>;

export type FacturaCandidata = Readonly<{
  id: string;
  tipo: string;
  puntoId: string;
  puntoNumero: number;
  numero: number;
  fecha: string;
  total: string;
  /** Lo que todavía se puede acreditar: total menos las notas de crédito vigentes de esa factura (decimal exacto). */
  saldo: string;
  clienteId: string | null;
  receptorNombre: string | null;
  receptorDocumento: string | null;
}>;

/** Cómo se busca una factura: por su número (entero) o por un texto del nombre del receptor; sin nada, las más nuevas. */
export type BusquedaDeFactura = Readonly<{
  numero?: number | undefined;
  texto?: string | undefined;
}>;

/** El tope de resultados de la búsqueda de facturas: la persona no recorre una lista larga. */
export const MAXIMO_DE_FACTURAS_CANDIDATAS = 20;

/** Un cliente con su cuenta habilitada, como lo necesita el campo «Cliente»: nombre y documento, nada de saldos. */
export type ClienteConCuenta = Readonly<{ id: string; nombre: string; documento: string | null }>;

/** El tope de resultados de la búsqueda de clientes. */
export const MAXIMO_DE_CLIENTES_CON_CUENTA = 20;

export type LecturasParaCargar = Readonly<{
  /** Los clientes activos de la empresa con la cuenta HABILITADA cuyo nombre o documento contiene el texto (sin texto, ninguno: no se lista la cartera). */
  clientesConCuenta(empresa: EmpresaId, texto: string): Promise<readonly ClienteConCuenta[]>;
  clienteConCuenta(empresa: EmpresaId, parteId: string): Promise<ClienteConCuenta | null>;
  mediosDePagoActivos(empresa: EmpresaId): Promise<readonly MedioParaElegir[]>;
  mayorNumeroVigente(
    empresa: EmpresaId,
    puntoId: string,
    tipos: readonly string[],
  ): Promise<readonly MayorNumeroVigente[]>;
  facturasCandidatas(
    empresa: EmpresaId,
    sucursalId: string,
    busqueda: BusquedaDeFactura,
  ): Promise<readonly FacturaCandidata[]>;
}>;

/** Un texto de búsqueda como patrón `ILIKE`: los comodines del texto (`%`, `_`, `\`) no valen como comodines. */
const comoPatron = (texto: string): string => `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function crearLecturasParaCargar(db: Kysely<VentaSinEmisionDb>): LecturasParaCargar {
  const deLosClientes = (empresa: EmpresaId) => sql`
    SELECT p.id, p.nombre, p.documento_numero AS documento
      FROM cuenta_del_cliente c
      JOIN parte p ON p.empresa_id = c.empresa_id AND p.id = c.parte_id
      JOIN parte_rol r ON r.empresa_id = p.empresa_id AND r.parte_id = p.id AND r.rol = 'CUSTOMER' AND r.activo
     WHERE c.empresa_id = ${empresa} AND c.estado = 'HABILITADA'`;
  return {
    async clientesConCuenta(empresa, texto) {
      const buscado = texto.trim();
      if (buscado === "") return [];
      const { rows } = await sql<ClienteConCuenta>`
        ${deLosClientes(empresa)}
          AND (p.nombre ILIKE ${comoPatron(buscado)} ESCAPE '\\' OR p.documento_numero ILIKE ${comoPatron(buscado)} ESCAPE '\\')
         ORDER BY p.nombre, p.id
         LIMIT ${MAXIMO_DE_CLIENTES_CON_CUENTA}`.execute(db);
      return rows.map((r) => ({ id: r.id, nombre: r.nombre, documento: r.documento }));
    },

    async clienteConCuenta(empresa, parteId) {
      const { rows } = await sql<ClienteConCuenta>`
        ${deLosClientes(empresa)} AND p.id = ${parteId}::uuid`.execute(db);
      const r = rows[0];
      return r === undefined ? null : { id: r.id, nombre: r.nombre, documento: r.documento };
    },

    async mediosDePagoActivos(empresa) {
      const { rows } = await sql<{ id: string; tipo: string; nombre: string | null }>`
        SELECT m.id, m.tipo, m.nombre FROM medio_de_pago m
         WHERE m.empresa_id = ${empresa} AND m.activo
         ORDER BY m.tipo, m.nombre NULLS FIRST, m.id`.execute(db);
      return rows.map((r) => ({ id: r.id, tipo: r.tipo, nombre: r.nombre }));
    },

    async mayorNumeroVigente(empresa, puntoId, tipos) {
      if (tipos.length === 0) return [];
      const { rows } = await sql<{ tipo: string; numero: number }>`
        SELECT c.tipo, max(c.numero)::int AS numero FROM comprobante_de_venta_cargado c
         WHERE c.empresa_id = ${empresa} AND c.punto_de_venta_externo_id = ${puntoId}::uuid
           AND c.estado <> 'ANULADO' AND c.tipo IN (${sql.join(tipos)})
         GROUP BY c.tipo`.execute(db);
      return rows.map((r) => ({ tipo: r.tipo, numero: r.numero }));
    },

    async facturasCandidatas(empresa, sucursalId, busqueda) {
      const { rows } = await sql<{
        id: string;
        tipo: string;
        punto_id: string;
        punto_numero: number;
        numero: number;
        fecha: string;
        total: string;
        saldo: string;
        cliente_id: string | null;
        receptor_nombre: string | null;
        receptor_documento: string | null;
      }>`
        SELECT f.id, f.tipo, f.punto_de_venta_externo_id AS punto_id, p.numero AS punto_numero, f.numero,
               f.fecha_del_comprobante::text AS fecha, f.total::text AS total,
               (f.total - COALESCE((SELECT sum(n.total) FROM comprobante_de_venta_cargado n
                                     WHERE n.empresa_id = f.empresa_id AND n.factura_asociada_id = f.id
                                       AND n.clase = 'NOTA_DE_CREDITO' AND n.estado <> 'ANULADO'), 0))::text AS saldo,
               f.cliente_id, f.receptor_nombre, f.receptor_documento
          FROM comprobante_de_venta_cargado f
          JOIN punto_de_venta_externo p ON p.empresa_id = f.empresa_id AND p.id = f.punto_de_venta_externo_id
         WHERE f.empresa_id = ${empresa} AND f.sucursal_id = ${sucursalId}::uuid
           AND f.clase = 'FACTURA' AND f.tipo IN ('FACTURA_A', 'FACTURA_B', 'FACTURA_C') AND f.estado <> 'ANULADO'
           ${busqueda.numero === undefined ? sql`` : sql`AND f.numero = ${busqueda.numero}`}
           ${busqueda.texto === undefined ? sql`` : sql`AND f.receptor_nombre ILIKE ${comoPatron(busqueda.texto)} ESCAPE '\\'`}
         ORDER BY f.fecha_del_comprobante DESC, f.numero DESC, f.id
         LIMIT ${MAXIMO_DE_FACTURAS_CANDIDATAS}`.execute(db);
      return rows.map((r) => ({
        id: r.id,
        tipo: r.tipo,
        puntoId: r.punto_id,
        puntoNumero: r.punto_numero,
        numero: r.numero,
        fecha: r.fecha,
        total: r.total,
        saldo: r.saldo,
        clienteId: r.cliente_id,
        receptorNombre: r.receptor_nombre,
        receptorDocumento: r.receptor_documento,
      }));
    },
  };
}
