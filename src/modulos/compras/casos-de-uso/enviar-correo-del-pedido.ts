import type { ContextoOperativo } from "../../../contexto/contexto";
import { estadoEfectivo } from "../../../contexto/estados";
import { importeDesdeTexto, importeATexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { sucursalId, type EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ManejadorDeTrabajo, ResultadoDeManejador } from "../../../puertos/cola-de-trabajos";
import type { AlmacenDeArchivos } from "../../../puertos/almacen-de-archivos";
import {
  TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES,
  type AdjuntoDeCorreo,
  type Correo,
} from "../../../puertos/correo";
import type { Transacciones } from "../../../puertos/transacciones";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import {
  armarMensajeDelPedido,
  nombreDelTipoDeComprobante,
  type DatosDelMensaje,
  type FacturaDelMensaje,
} from "../dominio/mensaje-del-pedido";
import { puedeSalirEnElMail } from "../dominio/cuenta-bancaria";
import { MOTIVOS_DEL_ENVIO } from "../dominio/motivos-del-envio";
import { REGLA_VIGENTE, type ReglaDeReparto } from "../dominio/reparto-del-gasto";
import { repartoDelPedido, type FacturaDelPedido } from "../dominio/reparto-del-pedido";
import type { TxDeCompras } from "./contrato";
import {
  dejarConstancia,
  descartarSiYaNoCorresponde,
  type Intento,
  type LibroDelEnvioDelPedido,
} from "./descarte-del-envio-del-pedido";

/**
 * Efecto del trabajo `enviar_pedido_de_pago` (ADR-007): lo que encola `enviarPedidoDePago` con datos `{ pedidoId }` y la clave `compras.enviar_pedido_de_pago:<id>`. Corre con el contexto OPERATIVO «de sistema» (sin
 * persona) de la empresa DEL TRABAJO: la base solo deja ver el pedido si es de esa empresa. Tres pasos, porque el correo es un efecto externo y NO va adentro de una transacción:
 *   1. Transacción: lee el pedido y todo lo que lleva el correo y decide. Un pedido ya enviado, o anulado antes de enviarse, no se envía (el anulado deja su constancia de fallo definitivo).
 *   2. Fuera de la transacción: lee los archivos del almacén (hasta 28 MB en total) y envía con la clave de idempotencia `pedido-de-pago:<id>`: repetir el trabajo no duplica el mail.
 *   3. Transacción: deja constancia del intento (`envio_de_pedido`: ENVIADO con su identificador, o el fallo) y audita. Un pedido tiene a lo sumo UN envío exitoso (la base lo exige).
 * Anular el pedido y enviar a la vez no se cruzan: el paso 1 y el 3 toman el bloqueo del pedido que toma la anulación.
 * Si una factura se anuló, se pagó o se debe menos de lo pedido (`descarte-del-envio-del-pedido.ts`), no sale: se mira en el paso 1 y otra vez justo antes de enviar. Límite: un cambio confirmado mientras el
 * proveedor ya está recibiendo el correo no lo frena.
 * El token de respuesta, los archivos y el texto del correo NUNCA se guardan en la cola, ni en la auditoría, ni en los errores del trabajo. El motivo de un fallo es siempre un texto fijo de este archivo.
 */
export type TxDelEnvioDelPedido = TxDeCompras;

export type DependenciasDelEnvioDelPedido = Readonly<{
  transacciones: Transacciones<TxDelEnvioDelPedido>;
  correo: Correo;
  /** Para saber cuánto se debe HOY de cada factura del pedido. */
  libroDeProveedores: LibroDelEnvioDelPedido;
  almacen: Pick<AlmacenDeArchivos, "leer">;
  /**
   * El dominio donde se reciben las respuestas (`p-<token>@<dominio>`, tramo 4). Obligatorio (DEC-COM-199: no se envía sin el tramo de respuestas): el texto pide responder el correo y la respuesta tiene que volver a la app.
   */
  dominioDeRespuestas: string;
  /** Los intentos totales que la cola da a un trabajo: en el último, un fallo pasajero queda como DEFINITIVO (si no, el pedido queda «en cola» para siempre y no se puede anular desde la factura). */
  maximoDeIntentos: number;
}>;

/** Lo que se lee cuando una factura no tiene sucursal (va a la administración central): la palabra ya aprobada, sin textos nuevos. */
const SIN_SUCURSAL = "Administración";

const falloDefinitivo = (error: string): ResultadoDeManejador => ({
  tipo: "ERROR",
  error,
  definitivo: true,
});
const falloReintentable = (error: string): ResultadoDeManejador => ({
  tipo: "ERROR",
  error,
  definitivo: false,
});

type Preparado =
  | Readonly<{ tipo: "OMITIDO"; nota: string }>
  | Readonly<{
      tipo: "ENVIAR";
      cuentaId: string | null;
      pedidoId: string;
      proveedorId: string;
      registradoEn: Date;
      para: string;
      token: string;
      mensaje: Readonly<{ asunto: string; texto: string }>;
      archivos: readonly Readonly<{
        clave: string;
        nombre: string;
        tipo: string;
        tamano: number;
      }>[];
    }>;

/** Un identificador propio y estable del envío (el proveedor no devuelve el `Message-ID` del correo): lo exige el formato de la base. */
const idDelMensaje = (pedidoId: string, numeroDeEnvio: number): string =>
  numeroDeEnvio === 1
    ? `<pedido-de-pago-${pedidoId}@pedernal>`
    : `<pedido-de-pago-${pedidoId}-${String(numeroDeEnvio)}@pedernal>`;

export function crearManejadorDeEnviarPedidoDePago(
  d: DependenciasDelEnvioDelPedido,
): ManejadorDeTrabajo {
  return async (trabajo, ahora) => {
    const idCrudo = trabajo.datos["pedidoId"];
    if (typeof idCrudo !== "string" || !esUuid(idCrudo)) {
      return falloDefinitivo("los datos del trabajo no traen un pedidoId válido");
    }
    if (trabajo.empresaId === null) {
      return falloDefinitivo("el trabajo no tiene empresa: no se sabe con qué contexto ejecutarlo");
    }
    const empresaId: EmpresaId = trabajo.empresaId;
    // 0281: un reenvío trae su número; el primer envío no trae ninguno.
    const numeroCrudo = trabajo.datos["numeroDeEnvio"] ?? 1;
    if (typeof numeroCrudo !== "number" || !Number.isInteger(numeroCrudo) || numeroCrudo < 1) {
      return falloDefinitivo("los datos del trabajo no traen un número de envío válido");
    }
    const numeroDeEnvio = numeroCrudo;
    const contexto: ContextoOperativo = {
      tipo: "OPERATIVO",
      empresaId,
      personaId: null,
      marcaDeEntrada: null,
      ahora,
    };

    // 1. Leer y decidir.
    const preparado = await d.transacciones.ejecutar(
      { contexto },
      async (
        tx,
      ): Promise<
        Resultado<Preparado, "NO_ENCONTRADO" | "NO_OPERA" | "INCOMPLETO" | "SIN_DEUDA_LEGIBLE">
      > => {
        const pedido = await tx.pedidosDePago.porId(empresaId, idCrudo);
        if (pedido === null || pedido.anulaA !== null || pedido.numero === null) {
          return err("NO_ENCONTRADO");
        }
        const empresa = await tx.empresas.obtener(empresaId);
        const tenant = empresa === null ? null : await tx.tenants.obtener(empresa.tenantId);
        if (empresa === null || tenant === null) return err("NO_ENCONTRADO");
        if (estadoEfectivo(tenant.estado, empresa.estado) !== "OPERA") return err("NO_OPERA");

        await tx.pedidosDePago.bloquearElPedido(empresaId, pedido.id);
        const envios = await tx.pedidosDePago.enviosDe(empresaId, pedido.id);
        const deEste = envios.filter((e) => e.numeroDeEnvio === numeroDeEnvio);
        if (deEste.some((e) => e.resultado === "ENVIADO")) {
          return ok({ tipo: "OMITIDO", nota: "OMITIDO: YA_ENVIADO" });
        }
        if ((await tx.pedidosDePago.espejoDe(empresaId, pedido.id)) !== null) {
          if (!deEste.some((e) => e.resultado === "FALLO_DEFINITIVO")) {
            await tx.pedidosDePago.registrarEnvio(empresaId, {
              pedidoId: pedido.id,
              numeroDeEnvio,
              resultado: "FALLO_DEFINITIVO",
              idDelProveedor: null,
              messageId: null,
              motivo: MOTIVOS_DEL_ENVIO.PEDIDO_ANULADO,
            });
          }
          return ok({ tipo: "OMITIDO", nota: "OMITIDO: ANULADO" });
        }
        if (pedido.tokenDeRespuesta === null) return err("INCOMPLETO");
        const reenvio =
          numeroDeEnvio === 1
            ? null
            : ((await tx.pedidosDePago.reenviosDe(empresaId, pedido.id)).find(
                (r) => r.numeroDeEnvio === numeroDeEnvio,
              ) ?? null);
        if (numeroDeEnvio > 1 && reenvio === null) return err("INCOMPLETO");
        // El número sale solo si la cuenta VIGENTE está confirmada y sin problema. Se lee entera de una versión (no cambian): nunca un mail con datos mezclados.
        const vigente = await tx.cuentasBancarias.vigente(empresaId, pedido.proveedorId);
        const cuenta = vigente !== null && puedeSalirEnElMail(vigente) ? vigente : null;

        const lineas = await tx.pedidosDePago.lineasDe(empresaId, pedido.id);
        const descarte = await descartarSiYaNoCorresponde(
          tx,
          contexto,
          d.libroDeProveedores,
          pedido,
          { numeroDeEnvio },
        );
        if (!descarte.ok) return descarte;
        if (descarte.valor !== null) return ok({ tipo: "OMITIDO", nota: descarte.valor });
        const nombres = new Map<string, string>();
        const nombreDe = async (id: string | null): Promise<string> => {
          if (id === null) return SIN_SUCURSAL;
          const conocido = nombres.get(id);
          if (conocido !== undefined) return conocido;
          const fila = await tx.sucursales.obtener(empresaId, sucursalId(id));
          const nombre = fila?.nombre ?? SIN_SUCURSAL;
          nombres.set(id, nombre);
          return nombre;
        };
        const facturasDelReparto: FacturaDelPedido[] = [];
        const facturasDelMensaje: FacturaDelMensaje[] = [];
        let proveedor: DatosDelMensaje["proveedor"] | null = null;
        for (const linea of lineas) {
          const c = await tx.comprobantesDeProveedor.obtener(empresaId, linea.comprobanteId);
          if (c === null) return err("INCOMPLETO");
          proveedor ??= { razonSocial: c.proveedorRazonSocial, cuit: c.proveedorCuit };
          let imputaciones: { sucursalId: string | null; porcentaje: string }[];
          // Solo un gasto reparte entre varias sucursales; el resto va al 100 % y la regla no cambia nada.
          let regla: ReglaDeReparto = REGLA_VIGENTE;
          if ((await tx.gastos.periodoDe(empresaId, c.id)) !== null) {
            const vigente = await tx.gastos.imputacionVigenteDe(empresaId, c.id);
            regla = vigente.regla;
            imputaciones = vigente.filas.map((f) => ({
              sucursalId: f.sucursalId,
              porcentaje: f.porcentaje,
            }));
          } else {
            const recepcionId = await tx.comprobantesDeProveedor.recepcionIdDe(empresaId, c.id);
            const recepcion =
              recepcionId === null ? null : await tx.recepciones.obtener(empresaId, recepcionId);
            imputaciones = [{ sucursalId: recepcion?.sucursalId ?? null, porcentaje: "100" }];
          }
          facturasDelReparto.push({
            comprobanteId: c.id,
            pedido: importeDesdeTexto(ARS, linea.importe),
            imputaciones,
            regla,
          });
          const repartida = imputaciones.length > 1;
          facturasDelMensaje.push({
            nombreDelTipo: nombreDelTipoDeComprobante(c.tipo),
            puntoDeVenta: c.puntoDeVenta,
            numero: c.numero,
            fecha: c.fechaDelComprobante,
            reparto: repartida
              ? await Promise.all(
                  imputaciones.map(async (i) => ({
                    sucursal: await nombreDe(i.sucursalId),
                    porcentaje: i.porcentaje.includes(".") ? i.porcentaje : `${i.porcentaje}.00`,
                  })),
                )
              : null,
            importe: linea.importe,
          });
        }
        if (proveedor === null) return err("INCOMPLETO");
        const reparto = repartoDelPedido(facturasDelReparto);
        if (!reparto.ok) return err("INCOMPLETO");
        const porSucursal = await Promise.all(
          reparto.valor.map(async (p) => ({
            sucursal: await nombreDe(p.sucursalId),
            total: importeATexto(p.total),
          })),
        );
        const archivos: { clave: string; nombre: string; tipo: string; tamano: number }[] = [];
        for (const a of await tx.pedidosDePago.archivosDe(empresaId, pedido.id)) {
          const adjunto = await tx.adjuntosDeCompras.porId(empresaId, a.adjuntoId);
          if (adjunto === null) return err("INCOMPLETO");
          archivos.push({
            clave: adjunto.claveDelObjeto,
            nombre: adjunto.nombre,
            tipo: adjunto.tipo,
            tamano: adjunto.tamanoEnBytes,
          });
        }
        const mensaje = armarMensajeDelPedido({
          numeroDelPedido: pedido.numero,
          proveedor,
          facturas: facturasDelMensaje,
          total: pedido.total,
          porSucursal,
          nota: pedido.nota,
          archivos: archivos.map((a) => a.nombre),
          cuenta:
            cuenta === null
              ? null
              : {
                  titular: cuenta.titular,
                  cuit: cuenta.cuitDelTitular,
                  banco: cuenta.banco,
                  cbu: cuenta.cbu,
                  alias: cuenta.alias,
                },
        });
        return ok({
          tipo: "ENVIAR",
          cuentaId: cuenta?.id ?? null,
          pedidoId: pedido.id,
          proveedorId: pedido.proveedorId,
          registradoEn: pedido.registradoEn,
          para: reenvio?.destinatario ?? pedido.destinatario,
          token: pedido.tokenDeRespuesta,
          mensaje,
          archivos,
        });
      },
    );
    if (!preparado.ok) {
      if (typeof preparado.error !== "string") {
        return falloReintentable(`persistencia: ${preparado.error.tipo}`);
      }
      if (preparado.error === "SIN_DEUDA_LEGIBLE") {
        return falloReintentable("no se pudo leer lo que se debe");
      }
      return preparado.error === "NO_OPERA"
        ? falloReintentable("la empresa no opera todavía")
        : falloDefinitivo("el pedido no existe, está incompleto o no es de la empresa del trabajo");
    }
    const listo = preparado.valor;
    if (listo.tipo === "OMITIDO") return { tipo: "HECHO", nota: listo.nota };

    // 2. Leer los archivos y enviar, fuera de toda transacción.
    const adjuntos: AdjuntoDeCorreo[] = [];
    let bytes = 0;
    for (const a of listo.archivos) {
      const leido = await d.almacen.leer({
        clave: a.clave,
        maximoEnBytes: Math.max(TOPE_DE_ADJUNTOS_DE_CORREO_EN_BYTES - bytes, 0),
      });
      if (leido.tipo !== "LEIDO") {
        const ultimo = trabajo.intentos >= d.maximoDeIntentos;
        await registrar(d, contexto, empresaId, listo.pedidoId, {
          numeroDeEnvio,
          resultado: ultimo ? "FALLO_DEFINITIVO" : "FALLO_REINTENTABLE",
          motivo: MOTIVOS_DEL_ENVIO.ARCHIVOS,
        });
        return ultimo
          ? falloDefinitivo("no se pudo leer un archivo del pedido")
          : falloReintentable("no se pudo leer un archivo del pedido");
      }
      bytes += leido.bytes.length;
      adjuntos.push({ nombre: a.nombre, tipoDeContenido: a.tipo, contenido: leido.bytes });
    }
    // Leer los archivos tarda: las facturas se vuelven a mirar justo antes de enviar.
    const ultimaMirada = await d.transacciones.ejecutar({ contexto }, async (tx) => {
      await tx.pedidosDePago.bloquearElPedido(empresaId, listo.pedidoId);
      return descartarSiYaNoCorresponde(
        tx,
        contexto,
        d.libroDeProveedores,
        {
          id: listo.pedidoId,
          proveedorId: listo.proveedorId,
          registradoEn: listo.registradoEn,
        },
        { numeroDeEnvio },
      );
    });
    if (!ultimaMirada.ok) return falloReintentable("no se pudo revisar las facturas del pedido");
    if (ultimaMirada.valor !== null) return { tipo: "HECHO", nota: ultimaMirada.valor };
    // Justo antes de enviar: si la cuenta que iba dejó de ser la vigente y confirmada (la cambiaron o la marcaron mientras se armaba), no sale así; el reintento arma el mail de nuevo.
    if (listo.cuentaId !== null && !(await sigueValiendo(d, contexto, listo))) {
      const ultimo = trabajo.intentos >= d.maximoDeIntentos;
      await registrar(d, contexto, empresaId, listo.pedidoId, {
        numeroDeEnvio,
        resultado: ultimo ? "FALLO_DEFINITIVO" : "FALLO_REINTENTABLE",
        motivo: MOTIVOS_DEL_ENVIO.SE_REINTENTA,
      });
      return ultimo
        ? falloDefinitivo("la cuenta del proveedor cambió mientras se enviaba")
        : falloReintentable("la cuenta del proveedor cambió mientras se enviaba");
    }
    const envio = await d.correo.enviar(
      {
        para: listo.para,
        asunto: listo.mensaje.asunto,
        texto: listo.mensaje.texto,
        respondeA: `p-${listo.token}@${d.dominioDeRespuestas}`,
        adjuntos,
      },
      numeroDeEnvio === 1
        ? `pedido-de-pago:${listo.pedidoId}`
        : `pedido-de-pago:${listo.pedidoId}:${String(numeroDeEnvio)}`,
    );

    // 3. Dejar constancia.
    if (envio.tipo === "FALLO") {
      const definitivo = envio.definitivo || trabajo.intentos >= d.maximoDeIntentos;
      await registrar(d, contexto, empresaId, listo.pedidoId, {
        numeroDeEnvio,
        resultado: definitivo ? "FALLO_DEFINITIVO" : "FALLO_REINTENTABLE",
        motivo: definitivo ? MOTIVOS_DEL_ENVIO.PROVEEDOR_DE_CORREO : MOTIVOS_DEL_ENVIO.SE_REINTENTA,
      });
      return { tipo: "ERROR", error: `correo: ${envio.motivo}`, definitivo };
    }
    const constancia = await registrar(d, contexto, empresaId, listo.pedidoId, {
      numeroDeEnvio,
      cuentaId: listo.cuentaId,
      resultado: "ENVIADO",
      idDelProveedor:
        envio.idDelProveedor !== null && /^[A-Za-z0-9_-]{1,100}$/.test(envio.idDelProveedor)
          ? envio.idDelProveedor
          : null,
      messageId: idDelMensaje(listo.pedidoId, numeroDeEnvio),
    });
    // El mail ya salió: al reintentar, la clave de idempotencia evita el duplicado y el ENVIADO ya registrado corta el reintento.
    return constancia
      ? { tipo: "HECHO" }
      : falloReintentable("el correo salió pero no se pudo dejar constancia");
  };
}

/** ¿La cuenta con la que se armó el mail sigue siendo la vigente y puede salir? Sin poder leerlo, no (falla cerrado). */
async function sigueValiendo(
  d: DependenciasDelEnvioDelPedido,
  contexto: ContextoOperativo,
  listo: Readonly<{ proveedorId: string; cuentaId: string | null }>,
): Promise<boolean> {
  const r = await d.transacciones.ejecutar({ contexto }, async (tx) => {
    const vigente = await tx.cuentasBancarias.vigente(contexto.empresaId, listo.proveedorId);
    return ok(vigente !== null && vigente.id === listo.cuentaId && puedeSalirEnElMail(vigente));
  });
  return r.ok && r.valor;
}

/** Deja la constancia del intento bajo el bloqueo del pedido, en su propia transacción. `false` si no se pudo guardar. */
async function registrar(
  d: DependenciasDelEnvioDelPedido,
  contexto: ContextoOperativo,
  empresaId: EmpresaId,
  pedidoId: string,
  hecho: Intento & Readonly<{ cuentaId?: string | null }>,
): Promise<boolean> {
  const r = await d.transacciones.ejecutar({ contexto }, async (tx) => {
    await dejarConstancia(tx, empresaId, pedidoId, hecho);
    // Con qué versión de la cuenta salió, en la misma transacción que la constancia.
    if (hecho.cuentaId !== undefined && hecho.cuentaId !== null) {
      await tx.pedidosDePago.anotarCuentaDelEnvio(
        empresaId,
        pedidoId,
        hecho.numeroDeEnvio,
        hecho.cuentaId,
      );
    }
    return ok(null);
  });
  return r.ok;
}
