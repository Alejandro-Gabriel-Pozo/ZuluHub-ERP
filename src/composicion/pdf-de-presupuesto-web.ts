import {
  generarPdfDelPresupuesto,
  type HojaDePresupuesto,
  type ParDelPdf,
} from "../adaptadores/pdf/pdf-del-presupuesto";
import type { ClaveDeTexto } from "../capacidades/vocabulario/catalogo";
import { texto } from "../capacidades/vocabulario/vocabulario";
import type { DocumentoDePresupuesto } from "../modulos/presupuestos/publico";
import { importeATexto, importeCero, importeDesdeTexto, sumar } from "../primitivas/dinero/importe";
import { importeParaMostrar } from "../primitivas/dinero/importe-para-mostrar";
import { ARS } from "../primitivas/dinero/moneda";
import { cuitConGuiones, type Cuit } from "../primitivas/identificacion-fiscal/cuit";
import type { FechaCivil } from "../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import { fechaParaMostrar } from "../primitivas/tiempo/fecha-para-mostrar";

/**
 * Del documento de un presupuesto a la hoja del PDF: rótulos del catálogo, importes y fechas como se muestran en pantalla. No hay ningún texto ni aviso sobre la firma (dueño). Un importe o una
 * fecha que no se puedan mostrar cortan la generación: no sale un PDF con un dato mal.
 */
const t = (clave: ClaveDeTexto, datos?: Readonly<Record<string, string>>) =>
  texto({}, clave, datos);

const par = (clave: ClaveDeTexto, valor: string | null): ParDelPdf[] =>
  valor === null ? [] : [{ rotulo: t(clave), valor }];

function importe(decimal: string): string {
  const leido = importeParaMostrar(decimal);
  if (!leido.ok) throw new RangeError("un importe del presupuesto no se puede mostrar");
  return leido.valor;
}

/** El precio unitario admite hasta seis decimales: con más de dos se escribe como está, con coma (igual que la pantalla). */
function precio(decimal: string): string {
  const leido = importeParaMostrar(decimal);
  return leido.ok ? leido.valor : decimal.replace(".", ",");
}

/** `2.500` → `2,5`; `3.000` → `3`. */
const numero = (decimal: string): string =>
  (decimal.includes(".") ? decimal.replace(/0+$/, "").replace(/\.$/, "") : decimal).replace(
    ".",
    ",",
  );

const fecha = (aaaaMmDd: string): string => fechaParaMostrar(aaaaMmDd as FechaCivil);

function diaDeArgentina(instante: Date): string {
  const dia = hoyEnArgentina(instante);
  if (!dia.ok) throw new RangeError("no se puede saber qué día es en Argentina");
  return fechaParaMostrar(dia.valor);
}

function iva(alicuota: string | null): string {
  if (alicuota === null) return "";
  if (alicuota === "EXENTO") return t("fiscal.pantalla.anular_alicuota_exento");
  if (alicuota === "NO_GRAVADO") return t("fiscal.pantalla.anular_alicuota_no_gravado");
  return t("fiscal.pantalla.renglon_iva", { alicuota: numero(alicuota) });
}

export function hojaDelPresupuesto(d: DocumentoDePresupuesto): HojaDePresupuesto {
  const p = d.plantilla;
  const m = d.membrete;
  const cuenta = [
    ...par("presupuestos.plantilla.banco", p.banco),
    ...par("presupuestos.plantilla.tipo_de_cuenta", p.tipoDeCuenta),
    ...par("presupuestos.plantilla.cbu", p.cbu),
    ...par("presupuestos.plantilla.alias", p.alias),
  ];
  // El titular es de la cuenta: sin ningún dato de la cuenta no se imprime solo.
  const bancarios =
    cuenta.length === 0 ? [] : [...cuenta, ...par("presupuestos.plantilla.titular", p.titular)];
  const pie = [
    ...par("presupuestos.plantilla.telefono", m.telefono),
    ...par("presupuestos.plantilla.mail", m.correo),
    ...par("presupuestos.plantilla.web", m.web),
    ...par("presupuestos.plantilla.direccion", m.domicilio),
  ];
  return {
    titulo: `${t("presupuestos.pdf.titulo")} · ${t("presupuestos.campo.numero")} ${d.numero}`,
    marca: d.emitidoEn === null ? t("presupuestos.pdf.borrador") : null,
    logo: d.logo,
    emisor: [
      ...par("presupuestos.plantilla.razon_social", m.razonSocial),
      ...par("presupuestos.plantilla.cuit", cuitConGuiones(m.cuit as Cuit)),
    ],
    datos: [
      ...par("presupuestos.campo.titulo", d.titulo),
      ...par("presupuestos.campo.subtitulo", d.subtitulo),
      ...par("presupuestos.campo.cliente", d.cliente),
      ...par("presupuestos.campo.destinatario", d.destinatario),
      ...par("presupuestos.campo.servicio_desde", d.servicioDesde && fecha(d.servicioDesde)),
      ...par("presupuestos.campo.servicio_hasta", d.servicioHasta && fecha(d.servicioHasta)),
      ...par("presupuestos.campo.vale_hasta", fecha(d.validezHasta)),
    ],
    columnas: [
      t("fiscal.pantalla.rotulo_fecha"),
      t("fiscal.pantalla.emitir_descripcion"),
      t("fiscal.pantalla.emitir_cantidad"),
      t("fiscal.pantalla.emitir_precio_con_iva"),
      t("presupuestos.campo.descuento"),
      t("fiscal.pantalla.emitir_iva"),
      t("fiscal.pantalla.imprimir_rotulo_importe"),
    ],
    secciones: d.secciones.map((s) => ({
      titulo: s.titulo,
      descripcion: s.descripcion,
      renglones: s.renglones.map((r) => [
        r.fecha === null ? "" : fecha(r.fecha),
        r.descripcion,
        numero(r.cantidad),
        precio(r.precioUnitario),
        r.descuento === null ? "" : numero(r.descuento),
        iva(r.alicuota),
        importe(r.importe),
      ]),
      subtotal: {
        rotulo: t("presupuestos.campo.subtotal"),
        valor: importe(subtotal(s.renglones)),
      },
    })),
    total: { rotulo: t("presupuestos.campo.total"), valor: importe(d.total) },
    bancarios:
      bancarios.length === 0
        ? null
        : { titulo: t("presupuestos.pdf.datos_bancarios"), filas: bancarios },
    firma:
      d.firma === null || d.emitidoEn === null
        ? null
        : {
            imagen: d.firma,
            nombre: p.firmante,
            cargo: p.cargo,
            emitido: t("presupuestos.pdf.emitido", { fecha: diaDeArgentina(d.emitidoEn) }),
          },
    pie: pie.map((x) => `${x.rotulo}: ${x.valor}`),
    creadoEn: d.creadoEn,
  };
}

/** La suma exacta de los importes (texto decimal) de una sección. */
function subtotal(renglones: readonly Readonly<{ importe: string }>[]): string {
  return importeATexto(
    renglones.reduce((s, r) => sumar(s, importeDesdeTexto(ARS, r.importe)), importeCero(ARS)),
  );
}

export const armarPdfDePresupuesto = (documento: DocumentoDePresupuesto): Promise<Uint8Array> =>
  generarPdfDelPresupuesto(hojaDelPresupuesto(documento));
