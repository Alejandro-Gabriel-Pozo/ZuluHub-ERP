import { ok } from "../primitivas/resultado/resultado";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { TRABAJO_CARGAR_FACTURA_A_CUENTA } from "./barrido-de-facturas-a-cuenta";
import type { Conexiones } from "./conexiones";
import { TRABAJO_APLICAR_NOTA_DE_CREDITO } from "./notas-de-credito-a-cuenta";

const TIPOS_DE_CUENTA = [TRABAJO_CARGAR_FACTURA_A_CUENTA, TRABAJO_APLICAR_NOTA_DE_CREDITO] as const;

/**
 * Qué empresas entran en los barridos de la cuenta del cliente: las que facturan (las da quien llama) más las que tuvieron un trabajo de carga o de nota desde `desde`. Mientras algo siga sin cargarse, el reintento
 * diario deja un trabajo nuevo y la empresa no sale de la ventana, aunque ya no facture. Solo se leen identificadores de la cola (consulta de siempre, con la más atrasada primero); después cada empresa corre en su
 * propia transacción y contexto.
 * Previene: que una carga pendiente deje de reintentarse porque la empresa estuvo 30 días sin facturar. Chequeo: `test/integracion/cuenta-corriente-reintento-diario-casos.ts`.
 */
export async function empresasDeLosBarridosDeCuenta(
  conexiones: Conexiones,
  conActividadFiscal: readonly EmpresaId[],
  ventana: Readonly<{ ahora: Date; desde: Date; maximoPorTipo: number }>,
): Promise<readonly EmpresaId[]> {
  const leidas = await conexiones.transaccionesDeTrabajos().ejecutar(
    {
      contexto: { tipo: "TRABAJOS", ahora: ventana.ahora },
      aislamiento: "read committed",
      soloLectura: true,
    },
    async ({ cola }) => {
      const empresas = new Set<EmpresaId>(conActividadFiscal);
      for (const tipo of TIPOS_DE_CUENTA) {
        const conTrabajos = await cola.empresasConTrabajosDe(
          tipo,
          ventana.desde,
          ventana.maximoPorTipo,
          tipo,
        );
        for (const empresa of conTrabajos) empresas.add(empresa);
      }
      return ok([...empresas]);
    },
  );
  if (!leidas.ok) throw new Error(`la cola de trabajos falló: ${leidas.error.tipo}`);
  return leidas.valor;
}
