import { describe, expect, it } from "vitest";
import {
  armarElPortal,
  type PortalDeLaPantalla,
} from "../../apps/web/ui/plantillas/portal/modelo-de-portal";
import {
  armarElEnvioDeSucursales,
  armarLaVistaPrevia,
  armarLasFilas,
} from "../../apps/web/ui/plantillas/portal/modelo-de-sucursales-del-portal";

/**
 * El modelo de vista de «Portal» (maqueta aprobada `portal-de-la-empresa.html`): solo textos del catálogo, todo apagado sin permiso (lo que no sea exactamente `true` cierra), sin portal arranca con la A y
 * lo de la empresa, y cada color y la imagen muestran lo guardado.
 */
const PORTAL: PortalDeLaPantalla = {
  id: "p-1",
  version: 4,
  variante: "B",
  lineaSuperior: "Nuestros locales",
  titulo: "Elegí dónde ir",
  colorEncabezado: "#1f4e79",
  colorPagina: null,
  colorDetras: "#abc123",
  logoVisible: false,
  imagen: "https://res.cloudinary.com/demo/image/upload/v1700000000/portal/fondo.jpg",
  rutaDeLaImagen: "/catalogo/portal/imagen/1700000000.webp",
  logo: null,
  direccion: "https://marca.test/portal/CODIGO",
  qrSvg: "<svg></svg>",
  sucursales: [],
  tarjetas: [],
  zonas: [],
};

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const S3 = "33333333-3333-4333-8333-333333333333";
const S4 = "44444444-4444-4444-8444-444444444444";
const CON_SUCURSALES: PortalDeLaPantalla = {
  ...PORTAL,
  sucursales: [
    { id: S1, nombre: "Centro", cartaEnLinea: true },
    { id: S2, nombre: "Costa", cartaEnLinea: true },
    { id: S3, nombre: "Sin carta", cartaEnLinea: false },
  ],
  tarjetas: [
    {
      sucursalId: S2,
      orden: 0,
      visible: false,
      nombre: "La Costa",
      telefono: "299123",
      foto: null,
    },
    { sucursalId: S1, orden: 1, visible: true, nombre: null, telefono: null, foto: null },
    // De una sucursal fuera de línea y de otra fuera de tu alcance: no se editan, se conservan.
    { sucursalId: S3, orden: 2, visible: true, nombre: "Vieja", telefono: null, foto: null },
    { sucursalId: S4, orden: 3, visible: true, nombre: "Ajena", telefono: null, foto: null },
  ],
  zonas: [
    {
      id: "z-1",
      sucursalId: S1,
      x: "10.50",
      y: "20.00",
      ancho: "30.25",
      alto: "40.00",
      visible: true,
    },
    { id: "z-4", sucursalId: S4, x: "0.00", y: "0.00", ancho: "5.00", alto: "5.00", visible: true },
  ],
};

describe("armarElPortal", () => {
  it("con permiso: los textos del catálogo y lo guardado en cada campo", () => {
    const m = armarElPortal(PORTAL, { guardar: true });
    expect(m.existe).toBe(true);
    const f = m.formulario;
    expect(f.apagado).toBe(false);
    expect(f.puedeGuardar).toBe(true);
    expect(f.variante).toMatchObject({
      etiqueta: "Portal",
      valorInicial: "B",
      opciones: [
        { valor: "A", etiqueta: "A · Listado de tarjetas" },
        { valor: "B", etiqueta: "B · Imagen con tarjetas" },
      ],
    });
    expect(f.aspecto).toBe("Aspecto");
    expect(f.linea).toEqual({
      etiqueta: "Nombre de la empresa",
      valorInicial: "Nuestros locales",
    });
    expect(f.titulo).toEqual({
      etiqueta: "Texto debajo del nombre",
      valorInicial: "Elegí dónde ir",
    });
    expect(f.guardar).toBe("Guardar");
    expect(f.logo).toEqual({
      etiqueta: "Logo",
      visibleInicial: false,
      quitar: "Quitar",
      volverAMostrar: "Volver a mostrar",
      direccion: {
        etiqueta: "Dirección del logo",
        valorInicial: "",
        direccionNoSirve: "La dirección no sirve",
      },
    });
    expect(f.imagen.valorInicial).toBe(PORTAL.imagen);
    expect(f.imagen.rutaDeLaImagen).toBe("/catalogo/portal/imagen/1700000000.webp");
    // Sin portal (o sin imagen guardada) la vista previa no tiene de dónde pedirla.
    expect(armarElPortal(null, { guardar: true }).formulario.imagen.rutaDeLaImagen).toBeNull();
    expect(f.imagen.etiqueta).toBe("Dirección de la imagen");
  });

  it("los tres colores: rótulos aprobados; una paleta, «Usar lo de la empresa» y «Otro color» con su valor", () => {
    const { colores } = armarElPortal(PORTAL, { guardar: true }).formulario;
    expect(colores.etiqueta).toBe("Colores");
    expect(colores.campos.map((c) => [c.nombre, c.etiqueta])).toEqual([
      ["colorEncabezado", "Encabezado"],
      ["colorPagina", "Página"],
      ["colorDetras", "Detrás de la imagen"],
    ]);
    const [enc, pag, detras] = colores.campos;
    expect(pag?.valorInicial).toBe("");
    expect(detras?.valorInicial).toBe("otro");
    expect(detras?.otro.valorInicial).toBe("#abc123");
    expect(enc?.opciones[0]).toEqual({ valor: "", etiqueta: "Usar lo de la empresa" });
    expect(enc?.opciones.at(-1)).toEqual({ valor: "otro", etiqueta: "Otro color" });
    expect(enc?.opciones).toHaveLength(8);
  });

  it("sin permiso (o con algo que no es exactamente true): todo apagado y «Guardar» no se ofrece", () => {
    for (const oferta of [{ guardar: false }, {} as { guardar: boolean }]) {
      const f = armarElPortal(PORTAL, oferta).formulario;
      expect(f.apagado).toBe(true);
      expect(f.puedeGuardar).toBe(false);
    }
  });

  it("sin portal: la A, sin textos, el logo a la vista y lo de la empresa en los tres colores", () => {
    const m = armarElPortal(null, { guardar: true });
    expect(m.existe).toBe(false);
    const f = m.formulario;
    expect(f.variante.valorInicial).toBe("A");
    expect([f.linea.valorInicial, f.titulo.valorInicial, f.imagen.valorInicial]).toEqual([
      "",
      "",
      "",
    ]);
    expect(f.logo.visibleInicial).toBe(true);
    expect(f.colores.campos.map((c) => c.valorInicial)).toEqual(["", "", ""]);
  });

  it("una variante guardada que no es A ni B vuelve a la A (falla cerrado)", () => {
    expect(
      armarElPortal({ ...PORTAL, variante: "Z" }, { guardar: true }).formulario.variante
        .valorInicial,
    ).toBe("A");
  });
});

describe("las sucursales del portal", () => {
  it("las filas siguen el orden de las tarjetas guardadas y las que no tienen tarjeta van al final; los porcentajes se escriben con coma", () => {
    const filas = armarLasFilas(CON_SUCURSALES);
    expect(filas.map((f) => f.sucursalId)).toEqual([S2, S1, S3]);
    expect(filas[0]).toMatchObject({
      nombre: "Costa",
      enLinea: true,
      tarjetaVisible: false,
      tarjetaNombre: "La Costa",
      tarjetaTelefono: "299123",
      zonaId: null,
      zonaX: "",
    });
    expect(filas[1]).toMatchObject({
      zonaId: "z-1",
      zonaX: "10,50",
      zonaY: "20,00",
      zonaAncho: "30,25",
      zonaAlto: "40,00",
    });
    expect(filas[2]).toMatchObject({ nombre: "Sin carta", enLinea: false });
  });

  it("sin portal no hay filas; con portal, lo de sucursales que no se edita queda como conservado", () => {
    expect(armarElPortal(null, { guardar: true }).formulario.sucursales.filas).toEqual([]);
    const { conservadas } = armarElPortal(CON_SUCURSALES, { guardar: true }).formulario.sucursales;
    expect(conservadas.tarjetas.map((t) => t.sucursalId)).toEqual([S3, S4]);
    expect(conservadas.zonas.map((z) => z.id)).toEqual(["z-4"]);
  });

  it("los textos son los aprobados del catálogo y los de subir y bajar de cada fila llevan la sucursal", () => {
    const t = armarElPortal(CON_SUCURSALES, { guardar: true }).formulario.sucursales;
    expect(t).toMatchObject({
      etiqueta: "Sucursales",
      fueraDeLinea: "Fuera de línea",
      nombre: "Nombre",
      telefono: "Teléfono",
      izquierda: "Izquierda",
      arriba: "Arriba",
      ancho: "Ancho",
      alto: "Alto",
      ocultar: "Ocultar",
      oculto: "Oculto",
      volverAMostrar: "Volver a mostrar",
      vistaPrevia: "Vista previa",
    });
    const costa = t.filas.find((f) => f.nombre === "Costa");
    expect(costa).toMatchObject({ subir: "Subir Costa", bajar: "Bajar Costa" });
  });

  it("el envío: una tarjeta por sucursal con carta en línea (orden de la lista), una zona por sucursal con algún porcentaje, porcentajes con punto, y lo conservado tal cual", () => {
    const m = armarElPortal(CON_SUCURSALES, { guardar: true }).formulario.sucursales;
    const envio = armarElEnvioDeSucursales(m.filas, m.conservadas, (id) => `nueva-${id}`);
    expect(envio.tarjetas.map((t) => [t.sucursalId, t.orden, t.visible])).toEqual([
      [S2, 4, false],
      [S1, 5, true],
      [S3, 2, true],
      [S4, 3, true],
    ]);
    expect(envio.zonas).toEqual([
      {
        id: "z-1",
        sucursalId: S1,
        x: "10.50",
        y: "20.00",
        ancho: "30.25",
        alto: "40.00",
        visible: true,
      },
      {
        id: "z-4",
        sucursalId: S4,
        x: "0.00",
        y: "0.00",
        ancho: "5.00",
        alto: "5.00",
        visible: true,
      },
    ]);
  });

  it("una zona nueva toma la clave que se le da; sin ningún porcentaje escrito no se manda zona", () => {
    const m = armarElPortal(CON_SUCURSALES, { guardar: true }).formulario.sucursales;
    const filas = m.filas.map((f) =>
      f.sucursalId === S2 ? { ...f, zonaX: "1,5", zonaY: "2", zonaAncho: "3", zonaAlto: "4" } : f,
    );
    const envio = armarElEnvioDeSucursales(filas, m.conservadas, (id) => `nueva-${id}`);
    expect(envio.zonas.find((z) => z.sucursalId === S2)).toEqual({
      id: `nueva-${S2}`,
      sucursalId: S2,
      x: "1.5",
      y: "2",
      ancho: "3",
      alto: "4",
      visible: true,
    });
    const sinNada = armarElEnvioDeSucursales(
      filas.map((f) => ({ ...f, zonaX: "", zonaY: "", zonaAncho: "", zonaAlto: "" })),
      { tarjetas: [], zonas: [] },
      () => "x",
    );
    expect(sinNada.zonas).toEqual([]);
  });

  it("la vista previa: solo lo visible con carta en línea; la tarjeta sin nombre usa el de la sucursal; una zona mal escrita no se dibuja", () => {
    const filas = armarLasFilas(CON_SUCURSALES);
    const v = armarLaVistaPrevia(filas);
    // Costa está oculta; Sin carta no tiene carta en línea.
    expect(v.tarjetas).toEqual([{ sucursalId: S1, nombre: "Centro", telefono: "", foto: "" }]);
    expect(v.zonas).toEqual([
      {
        sucursalId: S1,
        nombre: "Centro",
        izquierda: "10.50",
        arriba: "20.00",
        ancho: "30.25",
        alto: "40.00",
        pisada: false,
      },
    ]);
    const rota = filas.map((f) => (f.sucursalId === S1 ? { ...f, zonaAncho: "abc" } : f));
    expect(armarLaVistaPrevia(rota).zonas).toEqual([]);
    const pasada = filas.map((f) => (f.sucursalId === S1 ? { ...f, zonaAlto: "101" } : f));
    expect(armarLaVistaPrevia(pasada).zonas).toEqual([]);
  });

  it("zonas que se pisan: SOLO se marcan (decisión del dueño, 02/12/2026); tocarse por el borde o estar separadas no cuenta, y una oculta no marca a nadie", () => {
    const zona = (
      sucursalId: string,
      x: string,
      y: string,
      ancho: string,
      alto: string,
      visible = true,
    ) => ({
      ...armarLasFilas(CON_SUCURSALES).find((f) => f.sucursalId === S1)!,
      sucursalId,
      nombre: sucursalId,
      zonaVisible: visible,
      zonaX: x,
      zonaY: y,
      zonaAncho: ancho,
      zonaAlto: alto,
    });
    const pisadas = (filas: ReturnType<typeof zona>[]) =>
      armarLaVistaPrevia(filas).zonas.map((z) => [z.sucursalId, z.pisada]);
    // Cuatro zonas con las mismas coordenadas (el caso del hotel): todas marcadas, y ninguna se mueve ni se saca.
    const iguales = [S1, S2, S3, S4].map((s) => zona(s, "0", "0", "100", "40"));
    expect(pisadas(iguales)).toEqual([
      [S1, true],
      [S2, true],
      [S3, true],
      [S4, true],
    ]);
    expect(armarLaVistaPrevia(iguales).zonas.map((z) => z.izquierda)).toEqual(["0", "0", "0", "0"]);
    // Con zona de todas, ninguna tarjeta debajo; la sucursal sin zona dibujable (oculta o sin porcentajes) sigue alcanzable como tarjeta.
    expect(armarLaVistaPrevia(iguales).tarjetasSinZona).toEqual([]);
    const sinZona = armarLaVistaPrevia([
      zona(S1, "0", "0", "10", "10"),
      zona(S2, "", "", "", ""),
      zona(S3, "0", "50", "10", "10", false),
    ]);
    expect(sinZona.tarjetasSinZona.map((t) => t.sucursalId)).toEqual([S2, S3]);
    // Se tocan por el borde (0 a 50 y 50 a 100): no se pisan. Con coma y decimales: 49,99 sí pisa a 50.
    expect(pisadas([zona(S1, "0", "0", "50", "50"), zona(S2, "50", "0", "50", "50")])).toEqual([
      [S1, false],
      [S2, false],
    ]);
    expect(pisadas([zona(S1, "0", "0", "50,01", "50"), zona(S2, "50", "0", "50", "50")])).toEqual([
      [S1, true],
      [S2, true],
    ]);
    // Una oculta no se dibuja ni marca a la que tiene debajo.
    expect(
      pisadas([zona(S1, "0", "0", "100", "100"), zona(S2, "10", "10", "20", "20", false)]),
    ).toEqual([[S1, false]]);
  });

  it("el modelo es solo datos: pasa a un componente de cliente sin funciones (lo que no se puede serializar rompe la página real)", () => {
    const m = armarElPortal(CON_SUCURSALES, { guardar: true });
    expect(JSON.parse(JSON.stringify(m))).toEqual(m);
  });

  it("la dirección pública y el QR: solo con portal creado, con los textos aprobados de la carta en línea", () => {
    expect(armarElPortal(null, { guardar: true }).direccion).toBeNull();
    const d = armarElPortal(PORTAL, { guardar: true }).direccion;
    expect(d).toEqual({
      titulo: "Dirección pública",
      valor: "https://marca.test/portal/CODIGO",
      copiar: "Copiar",
      copiado: "Enlace copiado",
      descargar: "Descargar QR",
      qrSvg: "<svg></svg>",
      noDisponible: null,
    });
  });
});
