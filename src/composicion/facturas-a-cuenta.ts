import { REGLAS_DE_EMPRESA } from "../capacidades/permisos/empresa";
import {
  cargarFacturaEnTx,
  repetirSiLaFacturaYaSeCargo,
} from "../modulos/cuenta_corriente/publico";
import { contextoDeSistema } from "../modulos/fiscal/publico";
import { empresaId as aEmpresaId, type EmpresaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { ManejadorDeTrabajo } from "../puertos/cola-de-trabajos";
import { barrerLasFacturasDeUnaEmpresa } from "./barrido-de-facturas-a-cuenta";
import type { Conexiones } from "./conexiones";
import { marcaDeLaEmpresaEnTx } from "./marca-de-la-empresa";
import { aplicarNotasDeLaFacturaEnTx } from "./notas-de-credito-a-cuenta";
import { aplicarLoCobradoEnTx, tomarLaEstadiaDeLaFactura } from "./senas-de-la-factura-a-cuenta";
import { contextoDeTrabajoDeUnaPersona } from "./contextos";
import { tipoDeFalla } from "./tipo-de-falla";

/** Encola la carga de las facturas AUTORIZADAS sin marca de esas empresas. Falla (al final) si alguna empresa falló, sin datos de ninguna. */
export async function encolarFacturasACuenta(
  conexiones: Conexiones,
  empresas: readonly EmpresaId[],
  ahora: Date,
): Promise<Readonly<{ encoladas: number }>> {
  let encoladas = 0;
  const fallas: string[] = [];
  for (const empresa of empresas) {
    try {
      const contexto = contextoDeSistema(empresa, ahora);
      const r = await conexiones
        .transaccionesDeApp()
        .ejecutar({ contexto }, async (tx) =>
          ok(await barrerLasFacturasDeUnaEmpresa(tx, contexto, empresa)),
        );
      if (r.ok) encoladas += r.valor.encoladas;
      else fallas.push(r.error.tipo);
    } catch (error) {
      fallas.push(tipoDeFalla(error));
    }
  }
  if (fallas.length > 0) {
    throw new Error(
      `no se pudo encolar la carga de facturas a cuenta de ${fallas.length} de ${empresas.length} empresas (${[...new Set(fallas)].sort().join(", ")})`,
    );
  }
  return { encoladas };
}

const PENDIENTES = new Set(["PENDIENTE", "EN_VALIDACION", "INCIERTO", "CONFLICTO"]);

/**
 * El efecto del trabajo `cuenta_corriente.cargar_factura` (idempotente: repetirlo o encolarlo dos veces no duplica nada). Lee la factura con el contexto de sistema y la carga con el de quien la emitió, que tiene que seguir
 * siendo miembro ACTIVO (si no, `ACTOR_SIN_ACCESO` definitivo: queda FALLIDO y se cuenta aparte). Todavía no autorizada, se reintenta; rechazada/descartada, o de otro origen, sin cliente o sin la condición «cuenta corriente», termina sin efecto.
 * Sin cuenta habilitada o con la cuenta suspendida no se marca y se reintenta (puede habilitarse después).
 * Si el trabajo queda FALLIDO, el barrido lo vuelve a encolar una vez por día.
 */
export function crearManejadorDeCargarFacturaACuenta(conexiones: Conexiones): ManejadorDeTrabajo {
  return async (trabajo, ahora) => {
    const empresa = trabajo.empresaId;
    const comprobante = trabajo.datos["comprobanteId"];
    if (empresa === null || typeof comprobante !== "string") {
      return { tipo: "ERROR", error: "TRABAJO_MAL_FORMADO", definitivo: true };
    }
    const empresaDelTrabajo = aEmpresaId(empresa);
    const lectura = await conexiones
      .transaccionesDeApp()
      .ejecutar({ contexto: contextoDeSistema(empresaDelTrabajo, ahora) }, async (tx) =>
        ok({
          factura: await tx.lecturasDeFacturasParaCargar.deLaFactura(
            empresaDelTrabajo,
            comprobante,
          ),
          marca: await marcaDeLaEmpresaEnTx(tx, empresaDelTrabajo),
        }),
      );
    if (!lectura.ok) return { tipo: "ERROR", error: lectura.error.tipo, definitivo: false };
    const { factura, marca } = lectura.valor;
    if (factura === null) return { tipo: "HECHO", nota: "FACTURA_INEXISTENTE" };
    if (factura.estado === "RECHAZADO" || factura.estado === "DESCARTADO") {
      return { tipo: "HECHO", nota: "FACTURA_SIN_EFECTO" };
    }
    if (PENDIENTES.has(factura.estado)) {
      return { tipo: "ERROR", error: "FACTURA_TODAVIA_NO_AUTORIZADA", definitivo: false };
    }
    if (factura.clienteId === null || factura.aCuenta === null) {
      return { tipo: "HECHO", nota: "FACTURA_SIN_EFECTO" };
    }
    if (factura.sucursalId === null) {
      return { tipo: "ERROR", error: "FACTURA_SIN_SUCURSAL", definitivo: true };
    }
    const sucursal = factura.sucursalId;
    const clienteId = factura.clienteId;

    if (marca === null) return { tipo: "ERROR", error: "EMPRESA_SIN_MARCA", definitivo: false };
    const contexto = contextoDeTrabajoDeUnaPersona({
      empresaId: empresaDelTrabajo,
      personaId: factura.emitidaPor,
      marcaDeEntrada: marca,
      ahora,
    });
    const cargada = await repetirSiLaFacturaYaSeCargo(() =>
      conexiones.transaccionesDeApp().ejecutar({ contexto }, async (tx) => {
        const miembro = await tx.membresias.obtener(empresaDelTrabajo, factura.emitidaPor);
        if (miembro?.activo !== true) return err("ACTOR_SIN_ACCESO" as const);
        const actual = await tx.lecturasDeFacturasParaCargar.deLaFactura(
          empresaDelTrabajo,
          comprobante,
        );
        if (actual === null || actual.estado !== "AUTORIZADO" || actual.aCuenta === null) {
          return err("FACTURA_CAMBIO" as const);
        }
        // Una factura de estadía toma la cuenta y la estadía antes de cargar, para aplicar lo cobrado en la misma transacción.
        const estadia =
          actual.origenTipo === "RESERVA"
            ? await tomarLaEstadiaDeLaFactura(tx, contexto, actual.origenId)
            : null;
        const r = await cargarFacturaEnTx(tx, contexto, REGLAS_DE_EMPRESA, {
          comprobanteId: comprobante,
          clienteId,
          total: actual.aCuenta,
          sucursalId: sucursal,
          fechaDeEmision: actual.fecha,
          // La de una estadía lleva como vencimiento impreso el día de emisión; en la cuenta corre el plazo del cliente. SUPUESTO (DEC-CCL-055), va al dueño.
          vencimientoDePago: actual.origenTipo === "RESERVA" ? null : actual.vencimientoDePago,
        });
        if (!r.ok) return err(r.error);
        // Con un importe a cuenta declarado lo cobrado ya está contado: no se descuenta dos veces.
        if (estadia !== null && !r.valor.yaExistia && actual.aCuentaEsElTotal) {
          const aplicado = await aplicarLoCobradoEnTx(
            tx,
            contexto,
            {
              comprobanteId: comprobante,
              facturacionId: actual.origenId,
              clienteId,
              creadoEn: actual.creadoEn,
            },
            estadia,
            r.valor.asientoId,
          );
          if (!aplicado.ok) return err(aplicado.error);
        }
        if (!r.valor.yaExistia) {
          const notas = await aplicarNotasDeLaFacturaEnTx(
            tx,
            contexto,
            empresaDelTrabajo,
            comprobante,
          );
          if (!notas.ok) return err(notas.error);
        }
        return ok(r.valor);
      }),
    );
    if (cargada.ok) {
      return { tipo: "HECHO", nota: cargada.valor.yaExistia ? "YA_CARGADA" : "CARGADA" };
    }
    const motivo = typeof cargada.error === "string" ? cargada.error : cargada.error.tipo;
    return {
      tipo: "ERROR",
      error: motivo,
      definitivo:
        motivo === "ACTOR_SIN_ACCESO" ||
        motivo === "SUCURSAL_FUERA_DE_ALCANCE" ||
        motivo === "DATOS_INVALIDOS" ||
        motivo === "SIN_PERMISO",
    };
  };
}
