import type { ModeloDeImpresionParaLaPantalla } from "../servidor/facturacion";
import type { ComprobanteParaLaHoja } from "../ui/plantillas/facturacion/impresion/modelo-de-la-hoja";

type Modelo = ModeloDeImpresionParaLaPantalla["modelo"];

/**
 * El logo que la hoja acepta: un `data:` URI de WebP, PNG o JPEG en base64, de a lo sumo `LARGO_MAXIMO_DEL_LOGO_COMO_TEXTO` caracteres (el logo de la carta pesa
 * hasta 100 kB: 133.336 en base64). Lista de permitidos: lo que no es exactamente eso se OMITE y la hoja sale sin logo (nunca una dirección de red, que la CSP no deja).
 */
const LARGO_MAXIMO_DEL_LOGO_COMO_TEXTO = 140_000;
const LOGO_PERMITIDO = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
const esLogoImprimible = (logo: string | null | undefined): logo is string =>
  typeof logo === "string" &&
  logo.length <= LARGO_MAXIMO_DEL_LOGO_COMO_TEXTO &&
  LOGO_PERMITIDO.test(logo);

/**
 * Del modelo de impresión de fiscal (lo que devuelve el servidor) a lo que dibuja la hoja. Lista blanca a propósito: copia solo lo que
 * la hoja dibuja, así `referencias`, `descuento`, el logo y el color, la versión de representación y el QR (que viaja aparte, ya
 * dibujado) no llegan al navegador. La UI no importa `src/modulos`: el mapeo vive acá, donde sí se puede. La lista blanca es PROFUNDA:
 * los objetos anidados (`documento`, `transparenciaFiscal`, `contacto`, `asociado`, `totales`) se copian campo por campo, así que un
 * campo nuevo del dominio no viaja al navegador hasta que se lo agregue acá. Chequeo: `test/web/impresion-mapeo.test.ts`.
 *
 * SUPUESTO (DEC-0051): la primera entrega NO imprime nombre de fantasía (`marca.nombreDeFantasia` siempre `null`, aunque el modelo traiga uno).
 * Previene: imprimir un dato de marca que el dueño no aprobó. Chequeo: `test/web/impresion-mapeo.test.ts`.
 */
export function comprobanteParaLaHoja(m: Modelo, logo?: string | null): ComprobanteParaLaHoja {
  const t = m.totales;
  const tf = m.transparenciaFiscal;
  return {
    marca: { nombreDeFantasia: null, ...(esLogoImprimible(logo) ? { logo } : {}) },
    fiscal: {
      rotulo: m.fiscal.rotulo,
      letra: m.fiscal.letra,
      codigoDelTipo: m.fiscal.codigoDelTipo,
      numero: m.fiscal.numero,
      fecha: m.fiscal.fecha,
      cae: m.fiscal.cae,
      caeVence: m.fiscal.caeVence,
      emisor: {
        cuit: m.fiscal.emisor.cuit,
        razonSocial: m.fiscal.emisor.razonSocial,
        condicionIva: m.fiscal.emisor.condicionIva,
        domicilioFiscal: m.fiscal.emisor.domicilioFiscal,
        domicilioDelPuntoDeVenta: m.fiscal.emisor.domicilioDelPuntoDeVenta,
        iibbNumero: m.fiscal.emisor.iibbNumero,
        inicioDeActividades: m.fiscal.emisor.inicioDeActividades,
      },
    },
    receptor: {
      nombre: m.receptor.nombre,
      documento:
        m.receptor.documento.tipo === "SIN_IDENTIFICAR"
          ? { tipo: "SIN_IDENTIFICAR" }
          : { tipo: m.receptor.documento.tipo, numero: m.receptor.documento.numero },
      condicionIva: m.receptor.condicionIva,
      domicilio: m.receptor.domicilio,
      ...(m.receptor.leyenda === undefined ? {} : { leyenda: m.receptor.leyenda }),
      ...(m.receptor.leyendaDeCondicion === undefined
        ? {}
        : { leyendaDeCondicion: m.receptor.leyendaDeCondicion }),
      ...(m.receptor.condicionDeVenta === undefined
        ? {}
        : { condicionDeVenta: m.receptor.condicionDeVenta }),
    },
    ...(m.modoDePrecio === undefined ? {} : { modoDePrecio: m.modoDePrecio }),
    ...(m.precioUnitarioSinIva === true ? { precioUnitarioSinIva: true as const } : {}),
    renglones: m.renglones.map((r) => ({
      descripcion: r.descripcion,
      cantidad: r.cantidad,
      precioUnitario: r.precioUnitario,
      alicuota: r.alicuota,
      importe: r.importe,
    })),
    totales:
      t.letra === "A"
        ? {
            letra: "A",
            netoPorAlicuota: t.netoPorAlicuota.map((n) => ({
              alicuota: n.alicuota,
              neto: n.neto,
              iva: n.iva,
            })),
            exento: t.exento,
            noGravado: t.noGravado,
            total: t.total,
          }
        : { letra: t.letra, total: t.total },
    ...(tf === undefined
      ? {}
      : {
          transparenciaFiscal: {
            titulo: { a4: tf.titulo.a4, rollo80mm: tf.titulo.rollo80mm },
            ivaContenido: {
              rotulo: tf.ivaContenido.rotulo,
              porAlicuota: tf.ivaContenido.porAlicuota.map((p) => ({
                alicuota: p.alicuota,
                iva: p.iva,
              })),
            },
            otrosImpuestosNacionalesIndirectos: {
              rotulo: tf.otrosImpuestosNacionalesIndirectos.rotulo,
              valor: tf.otrosImpuestosNacionalesIndirectos.valor,
            },
          },
        }),
    ...(m.contacto === undefined
      ? {}
      : {
          contacto: {
            telefono: m.contacto.telefono,
            correo: m.contacto.correo,
            web:
              m.contacto.web === null
                ? null
                : { texto: m.contacto.web.texto, enlace: m.contacto.web.enlace },
          },
        }),
    asociado:
      m.asociado === null
        ? null
        : {
            rotulo: m.asociado.rotulo,
            letra: m.asociado.letra,
            numero: m.asociado.numero,
            fecha: m.asociado.fecha,
          },
    leyendas: [...m.leyendas],
    ...(m.sucursal === undefined ? {} : { sucursal: { nombre: m.sucursal.nombre } }),
    ...(m.leyendasLegales === undefined ? {} : { leyendasLegales: [...m.leyendasLegales] }),
    ...(m.servicio === undefined
      ? {}
      : {
          servicio: {
            desde: m.servicio.desde,
            hasta: m.servicio.hasta,
            vencimientoDePago: m.servicio.vencimientoDePago,
          },
        }),
  };
}
