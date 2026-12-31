import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ManejadorDeTrabajo } from "../../../puertos/cola-de-trabajos";
import type { Correo } from "../../../puertos/correo";
import type { Transacciones } from "../../../puertos/transacciones";
import { armarAvisoDeCambio } from "../dominio/aviso-de-cambio";
import { esUuid } from "../dominio/identificadores";
import { etiquetaDelPedido } from "../dominio/mensaje-del-pedido";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { claveDelAviso, TRABAJO_AVISAR_CAMBIO_DE_FACTURA } from "./detectar-cambios-de-pedidos";
import type { TxConTrabajos } from "./enviar-pedido-de-pago";
import type { ErrorDeCompras } from "./errores";

/**
 * Manda el aviso de factura cambiada: a la dirección a la que salió el pedido, con SU mismo asunto y su misma dirección de respuesta (así la contestación cae en el pedido). La clave ante el proveedor de correo es
 * la del aviso: repetir el trabajo o reintentar no lo manda dos veces. El correo sale fuera de toda transacción.
 */
export type DependenciasDelAvisoDeCambio = Readonly<{
  transacciones: Transacciones<TxDeCompras>;
  correo: Correo;
  dominioDeRespuestas: string;
  maximoDeIntentos: number;
}>;

const numeroDeFactura = (puntoDeVenta: number | null, numero: number | null): string | null =>
  puntoDeVenta === null || numero === null
    ? null
    : `${String(puntoDeVenta).padStart(4, "0")}-${String(numero).padStart(8, "0")}`;

export function crearManejadorDeAvisarCambio(d: DependenciasDelAvisoDeCambio): ManejadorDeTrabajo {
  return async (trabajo, ahora) => {
    const { avisoId } = trabajo.datos;
    if (typeof avisoId !== "string" || !esUuid(avisoId) || trabajo.empresaId === null) {
      return { tipo: "ERROR", error: "los datos del trabajo no sirven", definitivo: true };
    }
    const empresaId: EmpresaId = trabajo.empresaId;
    const contexto: ContextoOperativo = {
      tipo: "OPERATIVO",
      empresaId,
      personaId: null,
      marcaDeEntrada: null,
      ahora,
    };
    const preparado = await d.transacciones.ejecutar({ contexto }, async (tx) => {
      const aviso = await tx.avisosDeCambio.porId(empresaId, avisoId);
      if (aviso === null || aviso.envios.includes("ENVIADO")) return ok(null);
      const pedido = await tx.pedidosDePago.porId(empresaId, aviso.pedidoId);
      if (
        pedido === null ||
        pedido.numero === null ||
        pedido.tokenDeRespuesta === null ||
        (await tx.pedidosDePago.espejoDe(empresaId, pedido.id)) !== null
      ) {
        return ok(null);
      }
      const envios = await tx.pedidosDePago.enviosDe(empresaId, pedido.id);
      const salio = envios.findLast((e) => e.resultado === "ENVIADO");
      if (salio === undefined) return ok(null);
      const comprobante = await tx.comprobantesDeProveedor.obtener(empresaId, aviso.comprobanteId);
      if (comprobante === null) return ok(null);
      const reenvios = await tx.pedidosDePago.reenviosDe(empresaId, pedido.id);
      const mensaje = armarAvisoDeCambio({
        tipo: aviso.tipo,
        numeroDeFactura: numeroDeFactura(comprobante.puntoDeVenta, comprobante.numero),
        importe: aviso.importe,
        nuevo: aviso.nuevo,
        etiquetaDelPedido: etiquetaDelPedido(pedido.numero),
        total: aviso.total,
        quedaAlgo: /[1-9]/.test(aviso.total),
      });
      const para =
        reenvios.find((r) => r.numeroDeEnvio === salio.numeroDeEnvio)?.destinatario ??
        pedido.destinatario;
      // Solo se avisa de lo que salió por correo, así que hay a quién.
      if (para === null) return ok(null);
      return ok({
        para,
        asunto: salio.asunto ?? `Pedido de pago · ${comprobante.proveedorRazonSocial}`,
        respondeA: `p-${pedido.tokenDeRespuesta}@${d.dominioDeRespuestas}`,
        ...mensaje,
      });
    });
    if (!preparado.ok) {
      return { tipo: "ERROR", error: "no se pudo leer el aviso", definitivo: false };
    }
    if (preparado.valor === null) return { tipo: "HECHO", nota: "OMITIDO" };
    const envio = await d.correo.enviar(preparado.valor, `aviso-de-cambio:${avisoId}`);
    const definitivo =
      envio.tipo === "FALLO" && (envio.definitivo || trabajo.intentos >= d.maximoDeIntentos);
    const constancia = await d.transacciones.ejecutar({ contexto }, async (tx) => {
      await tx.avisosDeCambio.anotarEnvio(
        empresaId,
        avisoId,
        envio.tipo === "ENVIADO"
          ? "ENVIADO"
          : definitivo
            ? "FALLO_DEFINITIVO"
            : "FALLO_REINTENTABLE",
      );
      return ok(null);
    });
    if (envio.tipo === "FALLO") {
      return { tipo: "ERROR", error: `correo: ${envio.motivo}`, definitivo };
    }
    return constancia.ok
      ? { tipo: "HECHO" }
      : { tipo: "ERROR", error: "el aviso salió pero no quedó constancia", definitivo: false };
  };
}

export type EntradaDeReintentarAviso = Readonly<{ avisoId: string }>;
export type SalidaDeReintentarAviso = Readonly<{ yaExistia: boolean }>;

/** REINTENTAR un aviso que falló. Guard `pedidos_de_pago.enviar`. Doble clic: un solo trabajo (la clave lleva cuántas veces falló). */
export function armarReintentarAvisoDeCambio(dependencias: DependenciasDeCompras) {
  return async function reintentarAvisoDeCambio(
    contexto: ContextoOperativo,
    entrada: EntradaDeReintentarAviso,
  ): Promise<Resultado<SalidaDeReintentarAviso, ErrorDeCompras>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.avisoId)) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (transaccion): Promise<Resultado<SalidaDeReintentarAviso, ErrorDeCompras>> => {
          const tx: TxConTrabajos = transaccion;
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.reintentarAvisoDeCambio),
          );
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const aviso = await tx.avisosDeCambio.porId(empresaId, entrada.avisoId);
          if (aviso === null) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          if (tx.trabajos === undefined) return err("PEDIDO_DE_PAGO_INVALIDO");
          if (aviso.envios.includes("ENVIADO")) return ok({ yaExistia: true });
          const fallos = aviso.envios.filter((e) => e === "FALLO_DEFINITIVO").length;
          if (fallos === 0) return ok({ yaExistia: true });
          const encolado = await tx.trabajos.encolar({
            empresaId,
            tipo: TRABAJO_AVISAR_CAMBIO_DE_FACTURA,
            datos: { avisoId: aviso.id },
            claveDeIdempotencia: claveDelAviso(aviso.id, fallos + 1),
          });
          if (encolado !== "ENCOLADO") return ok({ yaExistia: true });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "AVISO_DE_CAMBIO_REINTENTADO",
            entidad: "pedido_de_pago",
            entidadId: aviso.pedidoId,
            despues: { avisoId: aviso.id },
          });
          return ok({ yaExistia: false });
        },
      ),
    );
  };
}
