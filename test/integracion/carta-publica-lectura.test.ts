import { randomUUID } from "node:crypto";
import { deLaMarca } from "../utilidades/alcance-del-host";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { BaseDePruebas } from "./global";
import { montarCatalogo, productoDeBase, valorDe, cotizarEnTx } from "./catalogo-apoyo";
import { codigoAlAzar, comoPublico } from "./carta-publica-apoyo";
import {
  AHORA_DE_LA_VISITA,
  MARCA_DEL_HOST,
  OTRA_MARCA,
  adaptadorReal,
  montarEnsayo,
  precioDeBase,
  type Catalogo,
  type Ensayo,
} from "./carta-publica-lectura-apoyo";
import type { VidrieraPublicada } from "../../src/puertos/vidriera-publica";

/**
 * T3 contra una base real y el rol `pedernal_publico` VERDADERO: qué sale (y qué no), el orden, la respuesta única «no disponible», el cierre sin código y la
 * PARIDAD con la caja (lo que ve el comensal es lo que cotiza la caja, con valores exactos).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("lectura pública de la carta (0044) con el rol real", () => {
  let c: Catalogo;
  let en: Ensayo;
  let vidriera: ReturnType<typeof adaptadorReal>["vidriera"];
  let publicas: ReturnType<typeof adaptadorReal>["publicas"];
  let carta: VidrieraPublicada;
  beforeAll(async () => {
    c = await montarCatalogo(base as BaseDePruebas);
    en = await montarEnsayo(c);
    ({ vidriera, publicas } = adaptadorReal(c));
    carta = (await vidriera.porCodigo(
      deLaMarca(MARCA_DEL_HOST),
      en.carta1.codigo,
    )) as VidrieraPublicada;
  });
  afterAll(async () => {
    await publicas.cerrar();
    await c.cerrar();
  });

  /** Aritmética exacta a 6 decimales: el texto decimal a enteros de millonésimos. */
  const micro = (t: string): bigint => {
    const [e, f = ""] = t.split(".");
    return BigInt(e as string) * 1_000_000n + BigInt(f.padEnd(6, "0").slice(0, 6));
  };
  const productosDe = (v: VidrieraPublicada) =>
    v.secciones.map((s) => s.productos.map((p) => p.nombre));

  it("H3: dos secciones con el mismo `orden` salen siempre por nombre y luego id, igual que la lista de gestión (la carta no varía entre lecturas)", async () => {
    const otro = await montarEnsayo(c);
    // El id menor va a «Zeta»: si el desempate fuera el id, «Zeta» saldría antes que «Alfa».
    const [idZeta, idAlfa] = [randomUUID(), randomUUID()].sort() as [string, string];
    for (const [id, nombre, producto] of [
      [idZeta, "Zeta", "Pan de zeta"],
      [idAlfa, "Alfa", "Pan de alfa"],
    ] as const) {
      await c.dueno.query(
        "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden, activa) values ($1, $2, $3, $4, 9, true)",
        [id, otro.e.empresa, nombre, nombre.toLowerCase()],
      );
      const idDeProducto = await productoDeBase(c.dueno, otro.e.empresa, { nombre: producto });
      await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        idDeProducto,
        id,
      ]);
      await precioDeBase(c.dueno, {
        empresa: otro.e.empresa,
        producto: idDeProducto,
        precio: "100",
        desde: "2026-10-01T00:00:00Z",
      });
    }
    const leida = (await vidriera.porCodigo(
      deLaMarca(MARCA_DEL_HOST),
      otro.carta1.codigo,
    )) as VidrieraPublicada;
    const nombres = leida.secciones.map((x) => x.nombre);
    expect(nombres.indexOf("Alfa")).toBeGreaterThan(-1);
    expect(nombres.indexOf("Alfa")).toBeLessThan(nombres.indexOf("Zeta"));
    // Y la lista de gestión (misma empresa) dice lo mismo.
    const gestion = await c.dueno.query<{ nombre: string }>(
      "select nombre from seccion_de_vidriera where empresa_id = $1 and orden = 9 order by orden, nombre_clave, id",
      [otro.e.empresa],
    );
    expect(gestion.rows.map((r) => r.nombre)).toEqual(["Alfa", "Zeta"]);
  });

  it("L-1: sale lo que corresponde, con las secciones en su orden y los productos por nombre", () => {
    expect(carta.secciones.map((s) => s.nombre)).toEqual([
      "Entradas",
      "Platos",
      "Postres",
      "Cafetería",
    ]);
    // Sin sección (Sopa), inactivo (Tarta), sin precio (Helado) y la sección inactiva (Budín) no salen.
    expect(productosDe(carta)).toEqual([
      ["Empanada de carne"],
      ["Milanesa napolitana"],
      ["Flan"],
      ["Café"],
    ]);
    expect(carta.nombre).toBe("Parador El Ensayo");
    expect(carta.letraBase).toBe("NORMAL");
  });

  it("L-2: rubro y lugar nulos viajan como null; el mensaje de portada viaja sin filtrar", async () => {
    expect(carta.rubro).toBeNull();
    expect(carta.lugar).toBeNull();
    expect(carta.mensajeDePortada).toBeNull();
    const r = await c.dueno.query<{ id: string }>(
      "select id from vidriera_publica where codigo = $1",
      [en.carta2.codigo],
    );
    await c.dueno.query(
      "update vidriera_publica set rubro = 'Cafetería', lugar = 'Av. Belgrano 412', mensaje_de_portada = 'Hoy: ¡2x1 en flan!' where id = $1",
      [r.rows[0]?.id],
    );
    const otra = (await vidriera.porCodigo(
      deLaMarca(MARCA_DEL_HOST),
      en.carta2.codigo,
    )) as VidrieraPublicada;
    expect([otra.rubro, otra.lugar, otra.mensajeDePortada]).toEqual([
      "Cafetería",
      "Av. Belgrano 412",
      "Hoy: ¡2x1 en flan!",
    ]);
  });

  it("L-3: descripción y precios exactos del ensayo", () => {
    const [empanada] = carta.secciones[0]?.productos ?? [];
    expect(empanada?.descripcion).toBe("Frita o al horno");
    expect(micro(empanada?.precioBase ?? "")).toBe(micro("1500"));
  });

  it("L-4: los grupos «que se muestran en la carta» salen; el que no se muestra, no", () => {
    const milanesa = carta.secciones[1]?.productos[0];
    const titulos = [...(milanesa?.obligatorios ?? []), ...(milanesa?.adicionales ?? [])].map(
      (g) => g.titulo,
    );
    expect(milanesa?.obligatorios.map((g) => g.opciones.map((o) => o.nombre))).toEqual([
      ["Puré", "Ensalada", "Papas fritas"],
    ]);
    expect(titulos).toContain("Guarnición");
    expect(titulos).toContain("Extras");
    expect(titulos).not.toContain("Proteína");
  });

  it("A-1: misma respuesta (null) para código inventado, de otra marca, malformado y carta retirada", async () => {
    expect(await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), codigoAlAzar())).toBeNull();
    expect(await vidriera.porCodigo(deLaMarca(OTRA_MARCA), en.carta1.codigo)).toBeNull();
    expect(await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), "no-es-un-codigo")).toBeNull();
    await c.dueno.query("update vidriera_publica set estado = 'FUERA_DE_LINEA' where id = $1", [
      en.carta2.id,
    ]);
    expect(await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), en.carta2.codigo)).toBeNull();
    await c.dueno.query("update vidriera_publica set estado = 'EN_LINEA' where id = $1", [
      en.carta2.id,
    ]);
  });

  it("A-2: sucursal inactiva = misma respuesta que un código inventado", async () => {
    await c.dueno.query("update sucursal set activa = false where id = $1", [en.e.otraSucursal]);
    expect(await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), en.carta2.codigo)).toBeNull();
    await c.dueno.query("update sucursal set activa = true where id = $1", [en.e.otraSucursal]);
    expect(await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), en.carta2.codigo)).not.toBeNull();
  });

  it("A-3: ocultar un producto lo saca de la carta de esa sucursal y no de la otra", async () => {
    await c.dueno.query(
      `insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, actualizado_en) values ($1, $2, $3, true, now())`,
      [en.e.empresa, en.p.flan, en.e.sucursal],
    );
    const a = (await vidriera.porCodigo(
      deLaMarca(MARCA_DEL_HOST),
      en.carta1.codigo,
    )) as VidrieraPublicada;
    const b = (await vidriera.porCodigo(
      deLaMarca(MARCA_DEL_HOST),
      en.carta2.codigo,
    )) as VidrieraPublicada;
    expect(productosDe(a).flat()).not.toContain("Flan");
    expect(productosDe(b).flat()).toContain("Flan");
  });

  it("A-3b: «No ofrecer hoy» (fuera de la carta) saca el producto de la carta de esa sucursal y no de la otra, igual que ocultarlo; al volver a ofrecer, vuelve", async () => {
    const leer = async (codigo: string) =>
      productosDe(
        (await vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), codigo)) as VidrieraPublicada,
      ).flat();
    await c.dueno.query(
      `insert into disponibilidad_de_producto (empresa_id, producto_id, sucursal_id, oculto, fuera_de_vidriera, actualizado_en) values ($1, $2, $3, false, true, now())`,
      [en.e.empresa, en.p.milanesa, en.e.sucursal],
    );
    expect(await leer(en.carta1.codigo)).not.toContain("Milanesa napolitana");
    expect(await leer(en.carta2.codigo)).toContain("Milanesa napolitana");
    await c.dueno.query(
      `update disponibilidad_de_producto set fuera_de_vidriera = false where empresa_id = $1 and producto_id = $2`,
      [en.e.empresa, en.p.milanesa],
    );
    expect(await leer(en.carta1.codigo)).toContain("Milanesa napolitana");
  });

  describe("el rol público real", () => {
    const publico = () => c.propia.base.publico;
    const tablas = [
      "empresa",
      "tenant",
      "sucursal",
      "seccion_de_vidriera",
      "producto",
      "grupo_de_elecciones",
      "opcion",
      "version_de_opcion",
      "precio_de_venta",
    ];
    it("C-1: sin código fijado ninguna tabla devuelve filas", async () => {
      for (const t of tablas) {
        const filas = await comoPublico<{ n: string }>(
          publico(),
          null,
          `select count(*)::text as n from ${t}`,
        );
        expect(filas[0]?.n, t).toBe("0");
      }
    });
    it("C-2: con un código inventado ninguna tabla devuelve filas", async () => {
      for (const t of tablas) {
        const filas = await comoPublico<{ n: string }>(
          publico(),
          codigoAlAzar(),
          `select count(*)::text as n from ${t}`,
        );
        expect(filas[0]?.n, t).toBe("0");
      }
    });
    it("C-3: con un código real solo se ve la empresa de ese código", async () => {
      const filas = await comoPublico<{ n: string }>(
        publico(),
        en.carta1.codigo,
        "select count(*)::text as n from empresa",
      );
      expect(filas[0]?.n).toBe("1");
    });
    it("C-4: no puede leer columnas fuera de la enumeración (p. ej. producto.costo, empresa.razon_social)", async () => {
      await expect(
        comoPublico(publico(), en.carta1.codigo, "select razon_social from empresa"),
      ).rejects.toMatchObject({ code: "42501" });
    });
    it("C-6: lo que el rol público puede leer es EXACTAMENTE esto (columna por columna); cualquier ampliación falla", async () => {
      const filas = await c.dueno.query<{ tabla: string; columnas: string }>(
        `select table_name as tabla, string_agg(column_name, ',' order by column_name) as columnas
           from information_schema.column_privileges
          where grantee = 'pedernal_publico' and privilege_type = 'SELECT' and table_schema = 'public'
          group by table_name order by table_name`,
      );
      const otorgado = Object.fromEntries(filas.rows.map((f) => [f.tabla, f.columnas.split(",")]));
      const ordenadas = (...columnas: string[]) => [...columnas].sort();
      expect(otorgado).toEqual({
        // La puerta del aviso de rebote (0281): solo la fila del identificador que la lectura fija.
        envio_de_pedido: ordenadas(
          "empresa_id",
          "id_del_proveedor",
          "numero_de_envio",
          "pedido_id",
        ),
        // La puerta de marcas (resolución de host y aspecto): no es la carta.
        dominio: ordenadas(
          "duenio_empresa_id",
          "duenio_marca_id",
          "es_canonico",
          "estado",
          "host",
          "marca_id",
          "superficie",
        ),
        marca: ordenadas("codigo", "es_principal", "id", "marca_padre_id", "nivel"),
        resolucion_de_host: ordenadas(
          "duenio_empresa_id",
          "duenio_marca_id",
          "host",
          "marca_id",
          "superficie",
        ),
        version_de_marca: ordenadas(
          "aspecto",
          "logo",
          "marca_id",
          "nombre_visible",
          "numero",
          "tema",
          "vigente_desde",
          "vocabulario",
        ),
        // El sitio de la empresa (0482): solo su contenido.
        sitio_de_empresa: ordenadas(
          "empresa_id",
          "mostrar_alojamiento",
          "texto",
          "titulo",
          "titulo_de_sucursales",
        ),
        // Los tipos de habitación del sitio (0483).
        categoria_de_recurso: ordenadas(
          "activa",
          "empresa_id",
          "encuadre",
          "id",
          "nombre",
          "sucursal_id",
        ),
        capacidad_de_categoria: ordenadas("categoria_id", "empresa_id", "plazas", "vigente_desde"),
        recurso: ordenadas("activo_desde", "empresa_id", "id", "inactivo_desde"),
        categoria_del_recurso: ordenadas(
          "categoria_id",
          "empresa_id",
          "recurso_id",
          "vigente_desde",
        ),
        // La carta (0043 y 0044).
        vidriera_publica: ordenadas(
          "cara",
          "codigo",
          "color_propio",
          "empresa_id",
          "estado",
          "id",
          "logo_cuenta",
          "logo_extension",
          "logo_id_publico",
          "logo_proveedor",
          "logo_version",
          "lugar",
          "mensaje_de_portada",
          "modelo",
          "nombre",
          "nombre_de_direccion",
          "portada_cuenta",
          "portada_extension",
          "portada_id_publico",
          "portada_proveedor",
          "portada_version",
          "red_facebook",
          "red_instagram",
          "red_ubicacion",
          "red_whatsapp",
          "rubro",
          "sucursal_id",
        ),
        // Las cuentas de imagen declaradas (0102): qué cuenta, de qué proveedor y si sigue activa; ni quién la declaró, ni la clave, ni el motivo del retiro.
        cuenta_de_imagen_declarada: ordenadas("cuenta", "empresa_id", "estado", "proveedor"),
        // La identidad de la carta (0077): solo el color y la empresa; ni quién la creó, ni cuándo, ni la versión.
        identidad_de_vidriera_de_empresa: ordenadas("color_principal", "empresa_id"),
        // Las promociones en la carta (0212, E3; aprobado por el dueño el 19/12/2026): el interruptor (sin quién ni cuándo) y del contenido del combo solo ids y cantidades, para decidir la regla (d).
        conjunto_en_la_vidriera: ordenadas(
          "empresa_id",
          "producto_id",
          "sale",
          "seccion_de_vidriera_id",
          "sucursal_id",
        ),
        version_de_conjunto: ordenadas("empresa_id", "id", "numero", "producto_id"),
        componente_de_conjunto: ordenadas(
          "candidatos",
          "empresa_id",
          "posicion",
          "producto_id",
          "seccion_de_vidriera_id",
          "tipo",
          "version_id",
        ),
        candidato_de_componente: ordenadas("empresa_id", "posicion", "producto_id", "version_id"),
        disponibilidad_de_producto: ordenadas(
          "empresa_id",
          "fuera_de_vidriera",
          "oculto",
          "producto_id",
          "sucursal_id",
        ),
        empresa: ordenadas("estado", "id", "tenant_id"),
        tenant: ordenadas("estado", "id", "marca_id"),
        sucursal: ordenadas("activa", "empresa_id", "id"),
        seccion_de_vidriera: ordenadas(
          "activa",
          "empresa_id",
          "id",
          "nombre",
          "orden",
          "orden_de_renglones",
        ),
        familia_de_producto: ordenadas(
          "activa",
          "agrupar_en_vidriera",
          "destacada",
          "empresa_id",
          "forma_en_la_vidriera",
          "id",
          "mayor_precio_primero",
          "nombre",
          "orden",
        ),
        miembro_de_familia: ordenadas(
          "empresa_id",
          "familia_id",
          "nombre_en_familia",
          "posicion",
          "producto_id",
          "quitado_en",
        ),
        lugar_en_vidriera_de_producto: ordenadas("destacado", "empresa_id", "orden", "producto_id"),
        producto: ordenadas(
          "activo",
          "clase_de_uso",
          "descripcion_en_vidriera",
          "empresa_id",
          "foto_cuenta", // DEC-CAT-044
          "foto_extension",
          "foto_id_publico",
          "foto_proveedor",
          "foto_version",
          "foto_visible",
          "id",
          "nombre",
          "nombre_clave",
          "seccion_de_vidriera_id",
        ),
        grupo_de_elecciones: ordenadas(
          "activo",
          "aparece_en_la_guia", // 0127
          "clase",
          "empresa_id",
          "es_obligatorio",
          "id",
          "nombre",
          "orden",
          "producto_id",
          "se_muestra_en_vidriera",
        ),
        opcion: ordenadas("activa", "empresa_id", "ficha_id", "grupo_id", "id", "orden"),
        // La descripción de una opción (0126): solo el texto y si está activa; ni quién la escribió, ni cuándo, ni la versión.
        ficha_de_opcion: ordenadas("activa", "descripcion", "empresa_id", "id", "nombre"),
        version_de_opcion: ordenadas("empresa_id", "nombre", "numero", "opcion_id", "recargo"),
        // El plan de la empresa de la carta (0050, T6; decisión del dueño del 13/11/2026): módulos, asignaciones, versiones (solo módulos y perillas, sin nombre
        // comercial) y ajustes (sin motivo ni autor). Si esto cambia, que sea a propósito.
        modulo_de_empresa: ordenadas("activo", "empresa_id", "modulo"),
        // La puerta de las respuestas por correo a un pedido de pago (0206): busca el pedido por el token de su dirección de respuesta, sin contexto de empresa; lee solo por ese valor exacto y solo estas cuatro columnas.
        pedido_de_pago: ordenadas("anula_a", "empresa_id", "id", "token_de_respuesta"),
        plan_de_tenant: ordenadas("numero", "tenant_id", "version_de_plan_id", "vigente_desde"),
        version_de_plan: ordenadas("id", "modulos", "numero", "perillas", "plan_id"),
        ajuste_de_perilla: ordenadas(
          "empresa_id",
          "numero",
          "perilla",
          "tenant_id",
          "valor",
          "vigente_desde",
        ),
        // El portal de la vidriera (0078, C8; decisión del dueño del 16/11/2026): lo mínimo para dibujarlo; sin autor ni fechas. Si esto cambia, que sea a propósito.
        portal_de_empresa: ordenadas(
          "codigo",
          "color_detras",
          "color_encabezado",
          "color_pagina",
          "empresa_id",
          "id",
          "imagen_cuenta",
          "imagen_extension",
          "imagen_id_publico",
          "imagen_proveedor",
          "imagen_version",
          "linea_superior",
          "logo_cuenta",
          "logo_extension",
          "logo_id_publico",
          "logo_proveedor",
          "logo_version",
          "logo_visible",
          "titulo",
          "variante",
        ),
        portal_tarjeta: ordenadas(
          "empresa_id",
          "foto_cuenta",
          "foto_extension",
          "foto_id_publico",
          "foto_proveedor",
          "foto_version",
          "nombre",
          "orden",
          "portal_id",
          "sucursal_id",
          "telefono",
          "visible",
        ),
        portal_zona: ordenadas(
          "alto",
          "ancho",
          "empresa_id",
          "id",
          "portal_id",
          "sucursal_id",
          "visible",
          "x",
          "y",
        ),
        // DECISIÓN ACEPTADA (DEC-0341): las 13 columnas, incluida `cargado_por`, porque `precio_vigente` lee la fila entera. Si esto cambia, que sea a propósito.
        precio_de_venta: ordenadas(
          "cargado_por",
          "creado_en",
          "empresa_id",
          "id",
          "iva_incluido",
          "moneda",
          "opcion_id",
          "paso_minimo",
          "precio",
          "producto_id",
          "sucursal_id",
          "unidad_id",
          "vigente_desde",
        ),
      });
    });
    it("C-5: no puede escribir", async () => {
      await expect(
        comoPublico(publico(), en.carta1.codigo, "update producto set activo = false"),
      ).rejects.toMatchObject({ code: "25006" });
    });
  });

  describe("paridad con la caja", () => {
    const enCaja = async (producto: string, opciones: string[]) => {
      const cotizado = valorDe(
        await cotizarEnTx(c, en.e.gerente, {
          sucursalId: en.e.sucursal,
          productoId: producto,
          opcionIds: opciones,
          ahora: AHORA_DE_LA_VISITA,
        }),
      );
      if (cotizado.precioUnitario === null) throw new Error("la caja no cotizó un precio");
      return micro(cotizado.precioUnitario);
    };

    it("P-1: producto simple: la carta muestra lo que cotiza la caja", async () => {
      const p = carta.secciones[0]?.productos[0];
      expect(micro(p?.precioBase ?? "0")).toBe(await enCaja(en.p.empanada, []));
    });
    it("P-2: café: precio por tamaño = caja con ese tamaño", async () => {
      const cafe = carta.secciones[3]?.productos[0];
      expect(cafe?.tamanos.map((t) => t.nombre)).toEqual(["Chico", "Mediano", "Grande"]);
      // Con tamaños el precio base es 0 y cada tamaño trae su precio final como recargo: base + recargo = lo que cotiza la caja.
      const desdeCarta = cafe?.tamanos.map((t) => micro(cafe.precioBase) + micro(t.recargo));
      expect(desdeCarta).toEqual([micro("2000"), micro("2500"), micro("3000")]);
      for (const [id, esperado] of [
        [en.o.chico, "2000"],
        [en.o.mediano, "2500"],
        [en.o.grande, "3000"],
      ] as const) {
        expect(await enCaja(en.p.cafe, [id])).toBe(micro(esperado));
      }
    });
    it("P-3: milanesa con cada adicional y guarnición: base + recargo de la carta = caja", async () => {
      const m = carta.secciones[1]?.productos[0];
      const base0 = micro(m?.precioBase ?? "0");
      for (const guar of [en.o.pure, en.o.ensalada, en.o.papas]) {
        expect(await enCaja(en.p.milanesa, [guar])).toBe(base0);
        expect(await enCaja(en.p.milanesa, [guar, en.o.huevo])).toBe(base0 + micro("400"));
      }
    });
    it("P-4: un precio vigente futuro no sale hoy; uno de sucursal pisa al de la empresa", async () => {
      await precioDeBase(c.dueno, {
        empresa: en.e.empresa,
        producto: en.p.empanada,
        precio: "1800",
        sucursal: en.e.sucursal,
        desde: "2026-10-15T00:00:00Z",
      });
      await precioDeBase(c.dueno, {
        empresa: en.e.empresa,
        producto: en.p.empanada,
        precio: "9999",
        desde: "2027-01-01T00:00:00Z",
      });
      const a = (await vidriera.porCodigo(
        deLaMarca(MARCA_DEL_HOST),
        en.carta1.codigo,
      )) as VidrieraPublicada;
      const b = (await vidriera.porCodigo(
        deLaMarca(MARCA_DEL_HOST),
        en.carta2.codigo,
      )) as VidrieraPublicada;
      expect(micro(a.secciones[0]?.productos[0]?.precioBase ?? "0")).toBe(micro("1800"));
      expect(micro(b.secciones[0]?.productos[0]?.precioBase ?? "0")).toBe(micro("1500"));
      expect(micro(a.secciones[0]?.productos[0]?.precioBase ?? "0")).toBe(
        await enCaja(en.p.empanada, []),
      );
    });
  });

  it("L-9: un fallo de la base no se disfraza de «no disponible»", async () => {
    const roto = adaptadorReal({
      ...c,
      propia: {
        ...c.propia,
        base: { ...c.propia.base, publico: "postgres://nadie:nada@127.0.0.1:1/x" },
      },
    });
    await expect(
      roto.vidriera.porCodigo(deLaMarca(MARCA_DEL_HOST), en.carta1.codigo),
    ).rejects.toThrow();
    await roto.publicas.cerrar();
  });
});
