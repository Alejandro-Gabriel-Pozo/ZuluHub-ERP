import { describe, expect, it } from "vitest";
import { comprobanteParaLaHoja } from "../../apps/web/pantallas/modelo-de-impresion";
import { armarLaHoja } from "../../apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja";
import type { ModeloDeImpresionParaLaPantalla } from "../../src/composicion/modelo-de-impresion-web";
import { webDesdeTexto, type SitioWeb } from "../../src/primitivas/contacto/web";
import { modeloDeImpresion } from "../../src/modulos/fiscal/dominio/modelo-de-impresion";
import {
  consumidorFinal,
  contextoDeEmision,
  emisorInstantaneo,
  facturaArmada,
  fecha,
  imprimibleDe,
  receptorInscripto,
  renglon,
  SIN_CONTACTO,
} from "../utilidades/facturacion";

/**
 * El mapeo del modelo de impresión de fiscal a lo que dibuja la hoja, con el modelo REAL (no a mano): qué pasa a la hoja, qué NO pasa
 * (referencias, descuento, logo, color, nombre de fantasía) y que lo armado con el mapeo muestra los textos del modelo.
 */

const MARCA = {
  nombreDeFantasia: "La Panadería de Zulu",
  logoUrl: "https://x.test/l.png",
  colorPrincipal: "#ff0000",
};

function modelo(
  c: Parameters<typeof modeloDeImpresion>[0],
): ModeloDeImpresionParaLaPantalla["modelo"] {
  const r = modeloDeImpresion(c, MARCA);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
}

const facturaB = facturaArmada(consumidorFinal, [renglon("1210.00", "1", "21", null, "Torta")]);
const facturaA = (modoDePrecio: "IVA_INCLUIDO" | "IVA_DISCRIMINADO") =>
  facturaArmada(receptorInscripto, [renglon("1000.00", "2", "21", null, "Torta")], {
    modoDePrecio,
  });
const facturaC = facturaArmada(
  consumidorFinal,
  [renglon("1000.00", "1", null, null, "Café")],
  {},
  contextoDeEmision({ emisor: emisorInstantaneo({ condicionIva: "MONOTRIBUTO" }) }),
);

const hoja = (m: ReturnType<typeof modelo>) => armarLaHoja({}, comprobanteParaLaHoja(m), "A4");
const precio = (m: ReturnType<typeof modelo>) =>
  hoja(m).columnas.find((c) => c.clave === "precio")?.titulo;

describe("comprobanteParaLaHoja: lista blanca", () => {
  const m = modelo(imprimibleDe(facturaB, { contacto: SIN_CONTACTO }));
  const c = comprobanteParaLaHoja(m);

  it("no imprime nombre de fantasía aunque el modelo lo traiga (SUPUESTO (DEC-0051) de la primera entrega)", () => {
    expect(m.marca.nombreDeFantasia).toBe("La Panadería de Zulu");
    expect(c.marca).toEqual({ nombreDeFantasia: null });
    expect(hoja(m).nombreDeFantasia).toBeNull();
    expect(JSON.stringify(c)).not.toMatch(/La Panader|l\.png|ff0000/);
  });

  it("no llegan referencias, descuento, QR ni versión de representación", () => {
    const texto = JSON.stringify(c);
    for (const clave of ["referencias", "descuento", "qr", "versionDeRepresentacion", "logoUrl"]) {
      expect(texto).not.toContain(`"${clave}"`);
    }
    expect(Object.keys(c.renglones[0] ?? {}).sort()).toEqual(
      ["alicuota", "cantidad", "descripcion", "importe", "precioUnitario"].sort(),
    );
  });
});

const sitio = (texto: string): SitioWeb => {
  const r = webDesdeTexto(texto);
  if (!r.ok) throw new Error(texto);
  return r.valor;
};
const CONTACTO = { telefono: "011 4444-5555", correo: "hola@zulu.test", web: sitio("zulu.test") };

describe("comprobanteParaLaHoja: la lista blanca es profunda", () => {
  const INTRUSA = "claveNuevaDelDominio";
  const conIntrusa = <T extends object>(o: T): T => ({ ...o, [INTRUSA]: "x" });

  it("una clave nueva en los objetos anidados del modelo no llega al resultado", () => {
    const m = modelo(imprimibleDe(facturaB, { contacto: CONTACTO }));
    const asociado = {
      tipo: "FACTURA_B" as const,
      puntoDeVenta: 1,
      numero: 7n,
      cuit: facturaB.emisor.cuit,
      fecha: facturaB.asociado?.fecha ?? imprimibleDe(facturaB).fechaEmision,
    };
    const nota = modelo(imprimibleDe({ ...facturaB, tipo: "NOTA_CREDITO_B" as const, asociado }));
    const a = modelo(imprimibleDe(facturaA("IVA_INCLUIDO")));
    const sucio = (x: typeof m): typeof m => ({
      ...x,
      fiscal: { ...x.fiscal, emisor: conIntrusa(x.fiscal.emisor) },
      receptor: { ...x.receptor, documento: conIntrusa(x.receptor.documento) },
      totales:
        x.totales.letra === "A"
          ? {
              ...x.totales,
              netoPorAlicuota: x.totales.netoPorAlicuota.map((n) => conIntrusa(n)),
            }
          : x.totales,
      ...(x.transparenciaFiscal === undefined
        ? {}
        : {
            transparenciaFiscal: {
              ...conIntrusa(x.transparenciaFiscal),
              titulo: conIntrusa(x.transparenciaFiscal.titulo),
              ivaContenido: {
                ...conIntrusa(x.transparenciaFiscal.ivaContenido),
                porAlicuota: x.transparenciaFiscal.ivaContenido.porAlicuota.map((p) =>
                  conIntrusa(p),
                ),
              },
              otrosImpuestosNacionalesIndirectos: conIntrusa(
                x.transparenciaFiscal.otrosImpuestosNacionalesIndirectos,
              ),
            },
          }),
      ...(x.contacto === undefined
        ? {}
        : {
            contacto: {
              ...conIntrusa(x.contacto),
              web: x.contacto.web === null ? null : conIntrusa(x.contacto.web),
            },
          }),
      asociado: x.asociado === null ? null : conIntrusa(x.asociado),
    });
    for (const original of [m, nota, a]) {
      const limpio = JSON.stringify(comprobanteParaLaHoja(original));
      const conClave = JSON.stringify(comprobanteParaLaHoja(sucio(original)));
      expect(conClave).not.toContain(INTRUSA);
      expect(conClave).toBe(limpio);
    }
    // Que la prueba no sea vacía: el modelo sucio sí trae la clave, y se ejercitaron los anidados.
    expect(JSON.stringify(sucio(m))).toContain(INTRUSA);
    expect(m.transparenciaFiscal).toBeDefined();
    expect(m.contacto).toBeDefined();
    expect(nota.asociado).not.toBeNull();
    expect(a.totales.letra).toBe("A");
  });
});

describe("comprobanteParaLaHoja: cada comprobante", () => {
  it("B a consumidor final: leyenda, transparencia fiscal, «Precio con IVA»", () => {
    const m = modelo(imprimibleDe(facturaB, { contacto: SIN_CONTACTO }));
    const c = comprobanteParaLaHoja(m);
    expect(c.receptor.leyenda).toBe("A CONSUMIDOR FINAL");
    expect(c.transparenciaFiscal).toEqual(m.transparenciaFiscal);
    expect(hoja(m).transparencia).not.toBeNull();
    expect(precio(m)).toBe("Precio con IVA");
  });

  it("A a responsable inscripto: la leyenda de la condición pasa tal cual y la hoja la dibuja sin rótulo, bajo la condición", () => {
    const m = modelo(imprimibleDe(facturaA("IVA_DISCRIMINADO")));
    expect(m.receptor.leyendaDeCondicion).toBe("IVA RESPONSABLE INSCRITO");
    expect(comprobanteParaLaHoja(m).receptor.leyendaDeCondicion).toBe("IVA RESPONSABLE INSCRITO");
    const filas = hoja(m).receptor;
    const i = filas.findIndex((f) => f.valor === "IVA RESPONSABLE INSCRITO");
    expect(filas[i]?.rotulo).toBeNull();
    expect(filas[i - 1]?.valor).toBe("IVA Responsable Inscripto");
  });

  it("consumidor final sin nombre (DEC-FIS-048): el cliente es «Consumidor Final» y «A CONSUMIDOR FINAL» sale una sola vez, aparte y sin rótulo; con nombre, el cliente es el nombre", () => {
    const sinNombre = hoja(modelo(imprimibleDe(facturaB, { contacto: SIN_CONTACTO }))).receptor;
    expect(sinNombre[0]).toEqual({ rotulo: "Cliente", valor: "Consumidor Final" });
    expect(sinNombre.filter((f) => f.valor === "A CONSUMIDOR FINAL")).toEqual([
      { rotulo: null, valor: "A CONSUMIDOR FINAL" },
    ]);
    const conNombre = hoja(
      modelo(
        imprimibleDe(facturaB, {
          contacto: SIN_CONTACTO,
          receptor: { ...consumidorFinal, nombre: "Juan Gómez" },
        }),
      ),
    ).receptor;
    expect(conNombre.filter((f) => f.valor === "A CONSUMIDOR FINAL")).toHaveLength(1);
    expect(conNombre[0]).toEqual({ rotulo: "Cliente", valor: "Juan Gómez" });
  });

  it("consumidor final sin nombre en un comprobante ya emitido: la versión 2 dibuja su leyenda aparte y la 1, sin leyenda, no cambia (DEC-FIS-048)", () => {
    const v2 = hoja(modelo(imprimibleDe(facturaB, { versionDeRepresentacion: 2 }))).receptor;
    expect(v2[0]).toEqual({ rotulo: "Cliente", valor: "Consumidor Final" });
    expect(v2.filter((f) => f.valor === "A CONSUMIDOR FINAL")).toEqual([
      { rotulo: null, valor: "A CONSUMIDOR FINAL" },
    ]);
    const v1 = hoja(modelo(imprimibleDe(facturaB, { versionDeRepresentacion: 1 }))).receptor;
    expect(v1[0]).toEqual({ rotulo: "Cliente", valor: "Consumidor final" });
    expect(v1.some((f) => f.valor === "A CONSUMIDOR FINAL")).toBe(false);
  });

  it("v2: no trae leyenda de condición y la hoja no la dibuja (lo sellado con la 2 reimprime igual)", () => {
    const m = modelo({ ...imprimibleDe(facturaA("IVA_DISCRIMINADO")), versionDeRepresentacion: 2 });
    expect("leyendaDeCondicion" in m.receptor).toBe(false);
    expect(hoja(m).receptor.some((f) => f.valor === "IVA RESPONSABLE INSCRITO")).toBe(false);
  });

  it("v7 (DEC-FIS-045): la condición de venta pasa tal cual y la hoja la dibuja después de la condición frente al IVA, con los textos de RCEL", () => {
    const m = modelo(
      imprimibleDe(
        facturaArmada(consumidorFinal, [renglon("1210.00", "1", "21", null, "Torta")], {
          condicionDeVenta: ["TARJETA_CREDITO", "CONTADO"],
        }),
      ),
    );
    expect(comprobanteParaLaHoja(m).receptor.condicionDeVenta).toEqual([
      "CONTADO",
      "TARJETA_CREDITO",
    ]);
    for (const formato of ["A4", "TICKET"] as const) {
      const filas = armarLaHoja({}, comprobanteParaLaHoja(m), formato).receptor;
      const i = filas.findIndex((f) => f.rotulo === "Condición frente al IVA");
      // Después de la condición frente al IVA y de la leyenda aparte del consumidor final (DEC-FIS-048).
      expect(filas[i + 1]).toEqual({ rotulo: null, valor: "A CONSUMIDOR FINAL" });
      expect(filas[i + 2]).toEqual({
        rotulo: "Condiciones de venta",
        valor: "Contado, Tarjeta de Crédito",
      });
    }
  });

  it("v7 con leyenda de condición y domicilio: la condición de venta va después de la leyenda y antes del domicilio", () => {
    const filas = hoja(modelo(imprimibleDe(facturaA("IVA_DISCRIMINADO")))).receptor;
    const rotulos = filas.map((f) => f.rotulo ?? f.valor);
    const venta = rotulos.indexOf("Condiciones de venta");
    expect(rotulos[venta - 1]).toBe("IVA RESPONSABLE INSCRITO");
    expect(rotulos.slice(venta + 1)).toEqual(["Domicilio"]);
  });

  it("v6 o un comprobante sin condición (anterior a 0188): no pasa y la hoja no dibuja la fila", () => {
    for (const cambios of [{ versionDeRepresentacion: 6 }, { condicionDeVenta: null }]) {
      const m = modelo(imprimibleDe(facturaB, cambios));
      expect(Object.keys(m.receptor)).not.toContain("condicionDeVenta");
      expect(Object.keys(comprobanteParaLaHoja(m).receptor)).not.toContain("condicionDeVenta");
      expect(hoja(m).receptor.some((f) => f.rotulo === "Condiciones de venta")).toBe(false);
    }
  });

  it("A: el encabezado del precio sigue al modo de precio, en las dos variantes", () => {
    const incluido = modelo(imprimibleDe(facturaA("IVA_INCLUIDO")));
    const discriminado = modelo(imprimibleDe(facturaA("IVA_DISCRIMINADO")));
    expect(comprobanteParaLaHoja(incluido).modoDePrecio).toBe("IVA_INCLUIDO");
    expect(comprobanteParaLaHoja(discriminado).modoDePrecio).toBe("IVA_DISCRIMINADO");
    expect(precio(incluido)).toBe("Precio");
    expect(precio(discriminado)).toBe("Precio");
  });

  it("A con precio final: la marca de neto pasa tal cual (versión 6) y no existe en la 5 ni en la B", () => {
    const v6 = modelo(imprimibleDe(facturaA("IVA_INCLUIDO")));
    expect(comprobanteParaLaHoja(v6).precioUnitarioSinIva).toBe(true);
    expect(hoja(v6).renglones[0]?.precio).toBe("$ 826,4463");
    const v5 = modelo({ ...imprimibleDe(facturaA("IVA_INCLUIDO")), versionDeRepresentacion: 5 });
    expect(Object.hasOwn(comprobanteParaLaHoja(v5), "precioUnitarioSinIva")).toBe(false);
    expect(precio(v5)).toBe("Precio con IVA");
    expect(hoja(v5).renglones[0]?.precio).toBe("$ 1.000,00");
    const b = modelo(imprimibleDe(facturaB, { contacto: SIN_CONTACTO }));
    expect(Object.hasOwn(comprobanteParaLaHoja(b), "precioUnitarioSinIva")).toBe(false);
  });

  it("C: sin bloque de transparencia, sin columna de IVA y «Precio»", () => {
    const m = modelo(imprimibleDe(facturaC, { contacto: SIN_CONTACTO }));
    const c = comprobanteParaLaHoja(m);
    expect(c.transparenciaFiscal).toBeUndefined();
    expect(c.totales.letra).toBe("C");
    expect(hoja(m).transparencia).toBeNull();
    expect(hoja(m).columnas.map((x) => x.clave)).not.toContain("iva");
    expect(precio(m)).toBe("Precio");
  });

  it("nota de crédito: rótulo, comprobante asociado y mismos totales", () => {
    const nota = { ...facturaB, tipo: "NOTA_CREDITO_B" as const };
    const asociado = {
      tipo: "FACTURA_B" as const,
      puntoDeVenta: 1,
      numero: 7n,
      cuit: facturaB.emisor.cuit,
      fecha: facturaB.asociado?.fecha ?? imprimibleDe(facturaB).fechaEmision,
    };
    const m = modelo(imprimibleDe({ ...nota, asociado }, { contacto: SIN_CONTACTO }));
    const c = comprobanteParaLaHoja(m);
    expect(c.fiscal.rotulo).toBe("NOTA DE CRÉDITO");
    expect(c.asociado).toEqual(m.asociado);
    expect(hoja(m).corresponde).not.toBeNull();
  });

  it("las leyendas del modelo (homologación) pasan tal cual", () => {
    const m = modelo(imprimibleDe(facturaB, { contacto: SIN_CONTACTO }));
    expect(comprobanteParaLaHoja({ ...m, leyendas: ["UNA", "OTRA"] }).leyendas).toEqual([
      "UNA",
      "OTRA",
    ]);
    expect(comprobanteParaLaHoja(m).leyendas).toEqual(m.leyendas);
  });

  it("las leyendas legales: sin la clave si el modelo no la trae; con ella, copia profunda y tal cual", () => {
    const m = modelo(imprimibleDe(facturaB, { contacto: SIN_CONTACTO }));
    expect("leyendasLegales" in comprobanteParaLaHoja(m)).toBe(false);
    expect(hoja(m).leyendasLegales).toEqual([]);
    const legales = ["  Texto legal de prueba, tal cual.  "];
    const conLegales = { ...m, leyendasLegales: legales, claveAjena: "x" };
    const c = comprobanteParaLaHoja(conLegales);
    expect(c.leyendasLegales).toEqual(legales);
    expect(c.leyendasLegales).not.toBe(legales);
    expect(JSON.stringify(c)).not.toContain("claveAjena");
    expect(hoja(conLegales).leyendasLegales).toEqual(legales);
    expect(hoja(conLegales).leyendas).toEqual(m.leyendas);
  });

  it("el contacto congelado llega y se dibuja", () => {
    const contacto = { telefono: "341 555 1234", correo: null, web: null };
    const m = modelo(imprimibleDe(facturaB, { contacto }));
    expect(comprobanteParaLaHoja(m).contacto).toEqual(m.contacto);
    expect(hoja(m).contacto).toContain("341 555 1234");
  });

  it("la sucursal congelada: sin la clave si el modelo no la trae; con ella, copia campo por campo, tal cual y sin claves ajenas", () => {
    const m = modelo(imprimibleDe(facturaB));
    expect("sucursal" in comprobanteParaLaHoja(m)).toBe(false);
    expect(hoja(m).nombreDeLaSucursal).toBeNull();
    const nombre = "  Sucursal  Ñandú   Centro ".padEnd(100, "é");
    expect(nombre).toHaveLength(100);
    const sucursal = { nombre, claveAjena: "x" };
    const conSucursal = { ...m, sucursal };
    const c = comprobanteParaLaHoja(conSucursal);
    expect(c.sucursal).toEqual({ nombre });
    expect(c.sucursal).not.toBe(sucursal);
    expect(Object.keys(c.sucursal ?? {})).toEqual(["nombre"]);
    expect(JSON.stringify(c)).not.toContain("claveAjena");
    expect(hoja(conSucursal).nombreDeLaSucursal).toBe(nombre);
  });

  it("con el modelo real, el nombre que congeló el comprobante llega a la hoja", () => {
    const m = modelo(imprimibleDe(facturaB, { sucursalNombre: "Sucursal Centro" }));
    expect(m.sucursal).toEqual({ nombre: "Sucursal Centro" });
    expect(hoja(m).nombreDeLaSucursal).toBe("Sucursal Centro");
  });

  it("el servicio: sin la clave si el modelo no la trae; con ella, copia campo por campo y llega a la hoja con los rótulos aprobados", () => {
    const m = modelo(imprimibleDe(facturaB));
    expect("servicio" in comprobanteParaLaHoja(m)).toBe(false);
    expect(hoja(m).servicio).toEqual([]);
    const periodo = {
      desde: fecha("2026-12-10"),
      hasta: fecha("2026-12-13"),
      vencimientoDePago: fecha("2026-12-14"),
    };
    const servicio = { ...periodo, claveAjena: "x" };
    const conServicio = { ...m, servicio };
    const c = comprobanteParaLaHoja(conServicio);
    expect(c.servicio).toEqual(periodo);
    expect(Object.keys(c.servicio ?? {})).toEqual(["desde", "hasta", "vencimientoDePago"]);
    expect(JSON.stringify(c)).not.toContain("claveAjena");
    expect(hoja(conServicio).servicio).toEqual([
      { rotulo: "Período Facturado Desde", valor: "10/12/2026" },
      { rotulo: "Hasta", valor: "13/12/2026" },
      { rotulo: "Fecha de Vto. para el pago", valor: "14/12/2026" },
    ]);
  });

  it("con el modelo real, el período que guardó el comprobante llega a la hoja; un comprobante de productos no lleva bloque", () => {
    const factura = facturaArmada(
      consumidorFinal,
      [renglon("1210.00", "1", "21", null, "Alojamiento")],
      {
        concepto: "SERVICIOS",
        servicio: {
          desde: fecha("2026-12-10"),
          hasta: fecha("2026-12-13"),
          vencimientoDePago: fecha("2026-12-13"),
        },
      },
    );
    const m = modelo(imprimibleDe(factura));
    expect(hoja(m).servicio.map((f) => f.valor)).toEqual([
      "10/12/2026",
      "13/12/2026",
      "13/12/2026",
    ]);
    expect(hoja(modelo(imprimibleDe(facturaB))).servicio).toEqual([]);
  });
});

describe("encabezado de la hoja (DEC-FIS-052): domicilio una sola vez y logo", () => {
  const m = modelo(imprimibleDe(facturaB, { contacto: SIN_CONTACTO }));
  const conDomicilios = (fiscal: string, puntoDeVenta: string, formato: "A4" | "TICKET" = "A4") => {
    const c = comprobanteParaLaHoja(m);
    return armarLaHoja(
      {},
      {
        ...c,
        fiscal: {
          ...c.fiscal,
          emisor: {
            ...c.fiscal.emisor,
            domicilioFiscal: fiscal,
            domicilioDelPuntoDeVenta: puntoDeVenta,
          },
        },
      },
      formato,
    ).emisor;
  };
  const rotulos = (filas: readonly { rotulo: string | null }[]) => filas.map((f) => f.rotulo);

  it("el punto de venta en el mismo domicilio: una sola fila «Domicilio comercial»", () => {
    const filas = conDomicilios("Río Negro 849, Neuquén (8300)", "Río Negro 849, Neuquén (8300)");
    expect(rotulos(filas)).toEqual([
      "Razón social",
      "Domicilio comercial",
      "Condición frente al IVA",
    ]);
    expect(filas[1]?.valor).toBe("Río Negro 849, Neuquén (8300)");
  });

  it("espacios de más o sangrías no los hacen distintos; cualquier otra diferencia deja los dos", () => {
    expect(rotulos(conDomicilios("  Río  Negro 849 ", "Río Negro 849"))).not.toContain(
      "Domicilio del punto de venta",
    );
    const filas = conDomicilios("Río Negro 849", "Ruta 13 km 5");
    expect(rotulos(filas)).toEqual([
      "Razón social",
      "Domicilio comercial",
      "Domicilio del punto de venta",
      "Condición frente al IVA",
    ]);
    expect(filas[2]?.valor).toBe("Ruta 13 km 5");
    expect(rotulos(conDomicilios("Río Negro 849", "río negro 849"))).toContain(
      "Domicilio del punto de venta",
    );
  });

  it("el ticket también imprime el domicilio una sola vez; el domicilio del receptor sigue siendo «Domicilio»", () => {
    expect(rotulos(conDomicilios("Calle 1", "Calle 1", "TICKET"))).not.toContain(
      "Domicilio del punto de venta",
    );
    const conReceptor = armarLaHoja(
      {},
      comprobanteParaLaHoja(
        modelo(imprimibleDe(facturaA("IVA_DISCRIMINADO"), { contacto: SIN_CONTACTO })),
      ),
      "A4",
    );
    expect(rotulos(conReceptor.receptor)).toContain("Domicilio");
    expect(rotulos(conReceptor.receptor)).not.toContain("Domicilio comercial");
  });

  const LOGO = "data:image/webp;base64,UklGRg==";

  it("el logo llega a la hoja A4 y no al ticket; sin logo, no hay", () => {
    const con = comprobanteParaLaHoja(m, LOGO);
    expect(con.marca.logo).toBe(LOGO);
    expect(armarLaHoja({}, con, "A4").logo).toBe(LOGO);
    expect(armarLaHoja({}, con, "TICKET").logo).toBeNull();
    expect(armarLaHoja({}, comprobanteParaLaHoja(m), "A4").logo).toBeNull();
    expect(armarLaHoja({}, comprobanteParaLaHoja(m, null), "A4").logo).toBeNull();
    expect(Object.keys(comprobanteParaLaHoja(m).marca)).toEqual(["nombreDeFantasia"]);
  });

  it("lo que no es un data: URI de imagen permitida se omite: la hoja sale sin logo y sin hueco", () => {
    const malos = [
      "https://res.cloudinary.com/x/logo.webp",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:text/html;base64,PGI+",
      "data:image/webp;base64,",
      'data:image/webp;base64,AA=="><script>',
      `data:image/webp;base64,${"A".repeat(140_001)}`,
      "",
    ];
    for (const logo of malos) {
      expect(
        armarLaHoja({}, comprobanteParaLaHoja(m, logo), "A4").logo,
        logo.slice(0, 40),
      ).toBeNull();
    }
  });
});
