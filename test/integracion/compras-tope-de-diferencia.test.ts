import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { reaplicarMigraciones } from "./reaplicar-migraciones";
import { MAXIMO_DEL_MOTIVO_DE_ANULACION } from "../../src/modulos/compras/dominio/registrar-compra";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { codigoDe } from "./concurrencia-apoyo";
import { contarFilasDeLaEmpresa, diferenciaDeConteos } from "./conteo-de-empresa-apoyo";
import { crearBaseAparte, cuitUnico } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { numeroUnico } from "./unicos";

/**
 * El tope de la diferencia entre el total del papel y el calculado (COM-02, decisión del dueño del 05/12/2026), contra la base real y por cada camino de carga: compra con factura, factura sola, gasto, nota de crédito y de débito. Hasta $ 1 por
 * alícuota distinta (mínimo $ 1) se carga con el aviso y sin motivo; más que eso exige motivo, no escribe nada si falta y deja quién y cuándo en la fila. Previene: una diferencia grande imputada en silencio, un rechazo que deja algo escrito o consume
 * la clave, un tope que decide la pantalla y un camino de carga olvidado.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const MIGRACION = "0142_motivo_de_diferencia_de_total.sql";
const REVERSION = "reversiones/0142_revertir_motivo_de_diferencia_de_total.sql";

/** La suma de un total y una diferencia en pesos, en texto decimal (solo para armar pedidos de prueba). */
const sumar = (total: string, delta: string): string => (Number(total) + Number(delta)).toFixed(2);

describe.skipIf(base === null)("compras: tope de la diferencia del total", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  /** Una empresa con un proveedor, el punto de venta 5, un rubro, un producto y un depósito; el nivel es el que pide el camino. */
  const armar = async (nivel: "CON_COMPROBANTE" | "TRES_VIAS") => {
    const e: EscenarioDeCompras = await c.escenario();
    valorDe(await c.casos.configurarCompras(e.gerente, { nivel, versionEsperada: 1 }));
    const deposito = await c.deposito(e);
    const { producto } = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Servicios" }),
    ).rubro.id;
    return { e, deposito, producto, proveedor, rubro, cuit: cuitUnico() };
  };
  type M = Awaited<ReturnType<typeof armar>>;
  type Resultado = Awaited<ReturnType<MontajeDeCompras["casos"]["registrarFactura"]>>;

  const facturaA = (m: M, totalSegunFactura: string, extra: Record<string, unknown> = {}) => ({
    tipo: "FACTURA_A",
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha: "2026-10-10",
    lineas: [
      { productoId: m.producto, cantidadFacturada: "1000", precioNeto: "1", alicuota: "21" },
    ],
    totalSegunFactura,
    cuitDelProveedor: m.cuit,
    ...extra,
  });
  const notaA = (tipo: string, totalSegunNota: string, extra: Record<string, unknown> = {}) => ({
    tipo,
    puntoDeVenta: 5,
    numero: numeroUnico(),
    fecha: "2026-10-20",
    importes: [{ alicuota: "21", neto: "100.00" }],
    totalSegunNota,
    ...extra,
  });

  /** Un camino de carga: cómo armar su empresa, cuánto da el total calculado y cómo cargar con un total del papel y datos extra. */
  type Camino = Readonly<{
    nombre: string;
    nivel: "CON_COMPROBANTE" | "TRES_VIAS";
    calculado: string;
    preparar: (m: M) => Promise<unknown>;
    cargar: (
      m: M,
      base: unknown,
      papel: string,
      extra: Record<string, unknown>,
      clave: string,
    ) => Promise<Resultado>;
    id: (r: Resultado) => string;
  }>;
  const idDe = (r: Resultado): string => {
    const v = valorDe(r) as { comprobanteId: string | null };
    if (v.comprobanteId === null) throw new Error("la carga no devolvió comprobante");
    return v.comprobanteId;
  };
  const caminos: readonly Camino[] = [
    {
      nombre: "compra con factura",
      nivel: "CON_COMPROBANTE",
      calculado: "2420.00",
      preparar: () => Promise.resolve(null),
      cargar: (m, _b, papel, extra, clave) =>
        c.casos.registrarCompraConFactura(m.e.operador, {
          clave,
          sucursalId: m.e.sucursal,
          proveedorId: m.proveedor,
          depositoId: m.deposito,
          renglones: [
            {
              productoId: m.producto,
              unidadDeCompraId: "KILOGRAMO",
              cantidad: "2",
              precioPor: "UNIDAD",
              unidadDePrecioId: "KILOGRAMO",
              precio: "1000",
            },
          ],
          factura: {
            tipo: "FACTURA_A",
            puntoDeVenta: 5,
            numero: numeroUnico(),
            fecha: "2026-10-10",
            lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1", alicuota: "21" }],
            totalSegunFactura: papel,
            cuitDelProveedor: m.cuit,
            ...extra,
          },
        }) as unknown as Promise<Resultado>,
      id: idDe,
    },
    {
      nombre: "factura sola",
      nivel: "TRES_VIAS",
      calculado: "1210.00",
      preparar: () => Promise.resolve(null),
      cargar: (m, _b, papel, extra, clave) =>
        c.casos.registrarFactura(m.e.operador, {
          clave,
          proveedorId: m.proveedor,
          factura: facturaA(m, papel, extra),
        }),
      id: idDe,
    },
    {
      nombre: "gasto",
      nivel: "TRES_VIAS",
      calculado: "1210.00",
      preparar: () => Promise.resolve(null),
      cargar: (m, _b, papel, extra, clave) =>
        c.casos.registrarGasto(m.e.gerente, {
          clave,
          proveedorId: m.proveedor,
          gasto: {
            tipo: "FACTURA_A",
            puntoDeVenta: 5,
            numero: numeroUnico(),
            fecha: "2026-10-10",
            renglones: [{ rubroId: m.rubro, neto: "1000", alicuota: "21" }],
            totalSegunFactura: papel,
            cuitDelProveedor: m.cuit,
            imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
            ...extra,
          },
        }) as unknown as Promise<Resultado>,
      id: idDe,
    },
    {
      nombre: "nota de crédito",
      nivel: "TRES_VIAS",
      calculado: "121.00",
      preparar: async (m) =>
        valorDe(
          await c.casos.registrarFactura(m.e.operador, {
            clave: nuevoId(),
            proveedorId: m.proveedor,
            factura: facturaA(m, "1210.00"),
          }),
        ).comprobanteId,
      cargar: (m, factura, papel, extra, clave) =>
        c.casos.registrarNotaDeCredito(m.e.gerente, {
          clave,
          proveedorId: m.proveedor,
          facturaId: factura as string,
          nota: notaA("NOTA_CREDITO_A", papel, extra),
        }) as unknown as Promise<Resultado>,
      id: idDe,
    },
    {
      nombre: "nota de débito",
      nivel: "TRES_VIAS",
      calculado: "121.00",
      preparar: async (m) =>
        valorDe(
          await c.casos.registrarFactura(m.e.operador, {
            clave: nuevoId(),
            proveedorId: m.proveedor,
            factura: facturaA(m, "1210.00"),
          }),
        ).comprobanteId,
      cargar: (m, factura, papel, extra, clave) =>
        c.casos.registrarNotaDeDebito(m.e.gerente, {
          clave,
          proveedorId: m.proveedor,
          facturaId: factura as string,
          nota: notaA("NOTA_DEBITO_A", papel, extra),
        }) as unknown as Promise<Resultado>,
      id: idDe,
    },
  ];

  const fila = async (id: string) =>
    (
      await c.filas<{
        motivo: string | null;
        registrado_por: string;
        registrado_en: Date;
        total_calculado: string;
        total_segun_factura: string;
      }>(
        `select motivo_de_diferencia_de_total as motivo, registrado_por, registrado_en, total_calculado::text, total_segun_factura::text
           from comprobante_de_proveedor where id = $1`,
        [id],
      )
    )[0];
  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);
  const auditado = async (id: string) =>
    (
      await c.filas<{ despues: Record<string, unknown> }>(
        "select despues from auditoria_empresa where entidad_id = $1 or despues->>'comprobanteId' = $1::text",
        [id],
      )
    ).map((f) => f.despues);

  describe.each(caminos)("$nombre", (camino) => {
    const montar = async () => {
      const m = await armar(camino.nivel);
      return { m, base: await camino.preparar(m) };
    };
    const cargar = (
      x: Awaited<ReturnType<typeof montar>>,
      delta: string,
      extra: Record<string, unknown> = {},
      clave = nuevoId(),
    ) => camino.cargar(x.m, x.base, sumar(camino.calculado, delta), extra, clave);
    const conteo = (x: Awaited<ReturnType<typeof montar>>) =>
      contarFilasDeLaEmpresa(c.filas, x.m.e.empresa);

    it("diferencia de $ 0,50 (dentro del tope): se carga, con el aviso, sin motivo", async () => {
      const x = await montar();
      const r = await cargar(x, "0.50");
      const guardada = await fila(camino.id(r));
      expect(guardada).toMatchObject({ motivo: null });
      expect(guardada?.total_segun_factura).not.toBe(guardada?.total_calculado);
    });

    it("justo en el tope ($ 1,00) se carga sin motivo; un centavo más lo exige", async () => {
      const x = await montar();
      expect((await fila(camino.id(await cargar(x, "1.00"))))?.motivo).toBeNull();
      expect(codigo(await cargar(x, "1.01"))).toBe("DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR");
      expect(codigo(await cargar(x, "-1.01"))).toBe("DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR");
    });

    it("diferencia de $ 3,00 sin motivo: se rechaza y no escribe NADA; con motivo y la MISMA clave se carga una vez, con quién y cuándo", async () => {
      const x = await montar();
      const clave = nuevoId();
      const antes = await conteo(x);
      expect(codigo(await cargar(x, "3.00", {}, clave))).toBe("DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR");
      expect(diferenciaDeConteos(antes, await conteo(x))).toEqual({});

      const r = await cargar(
        x,
        "3.00",
        { motivoDeLaDiferencia: "El papel está mal sumado" },
        clave,
      );
      const id = camino.id(r);
      const guardada = await fila(id);
      expect(guardada).toMatchObject({
        motivo: "El papel está mal sumado",
        registrado_por: expect.any(String) as string,
      });
      expect(guardada?.registrado_en).toBeInstanceOf(Date);
      const despues = (await auditado(id)).find((d) => "motivoDeLaDiferencia" in d);
      expect(despues).toBeDefined();
      expect(despues).toMatchObject({
        diferenciaDelTotal: "3.00",
        motivoDeLaDiferencia: "El papel está mal sumado",
      });
    });

    it("dentro del tope un motivo que venga se rechaza (sin motivos de adorno), sin escribir nada", async () => {
      const x = await montar();
      const antes = await conteo(x);
      expect(codigo(await cargar(x, "0.50", { motivoDeLaDiferencia: "No hacía falta" }))).toBe(
        "MOTIVO_DE_DIFERENCIA_NO_CORRESPONDE",
      );
      expect(codigo(await cargar(x, "0.00", { motivoDeLaDiferencia: "No hacía falta" }))).toBe(
        "MOTIVO_DE_DIFERENCIA_NO_CORRESPONDE",
      );
      expect(diferenciaDeConteos(antes, await conteo(x))).toEqual({});
    });

    it("idempotencia: el mismo pedido con motivo dos veces deja UNA fila; otro motivo con la misma clave es CLAVE_REUTILIZADA", async () => {
      const x = await montar();
      const clave = nuevoId();
      // El mismo pedido: el mismo número de comprobante, no uno nuevo por cada intento.
      const pedido = { numero: numeroUnico(), motivoDeLaDiferencia: "El papel está mal sumado" };
      const antes = await conteo(x);
      const primera = camino.id(await cargar(x, "3.00", pedido, clave));
      const hecho = await conteo(x);
      const segunda = await cargar(x, "3.00", pedido, clave);
      expect(camino.id(segunda)).toBe(primera);
      expect(diferenciaDeConteos(hecho, await conteo(x))).toEqual({});
      expect(Object.keys(diferenciaDeConteos(antes, hecho)).length).toBeGreaterThan(0);
      // El pedido con el mismo contenido pero otro motivo es otro pedido: la clave no se reutiliza.
      expect(
        codigo(await cargar(x, "3.00", { ...pedido, motivoDeLaDiferencia: "Otro motivo" }, clave)),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("el reenvío tras el rechazo por falta de motivo (COM-02b) usa la MISMA clave: repetido seguido y a la vez deja UNA fila, y la misma clave con OTRO importe es CLAVE_REUTILIZADA", async () => {
      const x = await montar();
      const clave = nuevoId();
      const numero = numeroUnico();
      const motivo = "El papel está mal sumado";
      const antes = await conteo(x);
      // Sin motivo: rechazada antes de escribir, sin rastro y sin consumir la clave.
      expect(codigo(await cargar(x, "3.00", { numero }, clave))).toBe(
        "DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR",
      );
      expect(diferenciaDeConteos(antes, await conteo(x))).toEqual({});
      // Con motivo y la misma clave: entra, y repetirlo seguido es el mismo comprobante.
      const primera = camino.id(
        await cargar(x, "3.00", { numero, motivoDeLaDiferencia: motivo }, clave),
      );
      const segunda = camino.id(
        await cargar(x, "3.00", { numero, motivoDeLaDiferencia: motivo }, clave),
      );
      expect(segunda).toBe(primera);
      // La misma clave con otro importe es otro pedido: no se reutiliza.
      expect(codigo(await cargar(x, "4.00", { numero, motivoDeLaDiferencia: motivo }, clave))).toBe(
        "CLAVE_REUTILIZADA",
      );

      // A la vez: rechazada sin motivo y, con la misma clave, dos reenvíos simultáneos con motivo dejan UN comprobante.
      const claveB = nuevoId();
      const numeroB = numeroUnico();
      const motivoB = "Otro motivo del mismo papel";
      expect(codigo(await cargar(x, "3.00", { numero: numeroB }, claveB))).toBe(
        "DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR",
      );
      c.armarBarrera(2);
      let resultados;
      try {
        resultados = await Promise.all([
          cargar(x, "3.00", { numero: numeroB, motivoDeLaDiferencia: motivoB }, claveB),
          cargar(x, "3.00", { numero: numeroB, motivoDeLaDiferencia: motivoB }, claveB),
        ]);
      } finally {
        c.soltarBarrera();
      }
      const ids = new Set(resultados.flatMap((r) => (r.ok ? [camino.id(r)] : [])));
      expect(ids.size).toBe(1);
      const filas = await c.filas<{ n: string }>(
        "select count(*)::text as n from comprobante_de_proveedor where empresa_id = $1 and motivo_de_diferencia_de_total = $2",
        [x.m.e.empresa, motivoB],
      );
      expect(filas[0]?.n).toBe("1");
    });

    it("el servidor decide: un pedido con tope, alícuotas o estado propios los ignora", async () => {
      const x = await montar();
      const r = await cargar(x, "3.00", {
        topeDeLaDiferencia: "1000.00",
        cantidadDeAlicuotas: 50,
        estadoDeLaDiferencia: "REDONDEO",
        diferenciaDentroDelTope: true,
      });
      expect(codigo(r)).toBe("DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR");
    });
  });

  it("el tope sube con las alícuotas distintas: con dos alícuotas $ 1,50 pasa con aviso (tope $ 2,00) y $ 2,01 lo exige", async () => {
    const m = await armar("TRES_VIAS");
    // Dos líneas: neto 1000 al 21 % (IVA 210) y neto 1000 al 10,5 % (IVA 105): total calculado 2315,00.
    const dos = (papel: string, extra: Record<string, unknown> = {}) =>
      c.casos.registrarFactura(m.e.operador, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        factura: facturaA(m, papel, {
          lineas: [
            { productoId: m.producto, cantidadFacturada: "1000", precioNeto: "1", alicuota: "21" },
            {
              productoId: m.producto,
              cantidadFacturada: "1000",
              precioNeto: "1",
              alicuota: "10.5",
            },
          ],
          ...extra,
        }),
      });
    expect((await fila(idDe(await dos("2316.50"))))?.motivo).toBeNull();
    expect(codigo(await dos("2317.01"))).toBe("DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR");
    expect(codigo(await dos("2312.99"))).toBe("DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR");
    expect((await fila(idDe(await dos("2317.00"))))?.motivo).toBeNull();
    // Un pedido que AFIRME dos alícuotas con una sola real sigue con tope $ 1,00.
    const una = await c.casos.registrarFactura(m.e.operador, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      factura: facturaA(m, "1212.00", { cantidadDeAlicuotas: 2, topeDeLaDiferencia: "2.00" }),
    });
    expect(codigo(una)).toBe("DIFERENCIA_DEL_TOTAL_SIN_CONFIRMAR");
  });

  it("concurrencia: dos cargas iguales a la vez (misma clave, fuera del tope, con motivo) dejan UN comprobante", async () => {
    const m = await armar("TRES_VIAS");
    const pedido = {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      factura: facturaA(m, "1213.00", { motivoDeLaDiferencia: "El papel está mal sumado" }),
    };
    c.armarBarrera(2);
    let resultados;
    try {
      resultados = await Promise.all([
        c.casos.registrarFactura(m.e.operador, pedido),
        c.casos.registrarFactura(m.e.gerente, pedido),
      ]);
    } finally {
      c.soltarBarrera();
    }
    const ids = new Set(resultados.flatMap((r) => (r.ok ? [r.valor.comprobanteId] : [])));
    expect(ids.size).toBe(1);
    const n = await c.filas<{ n: string }>(
      "select count(*)::text as n from comprobante_de_proveedor where empresa_id = $1 and motivo_de_diferencia_de_total is not null",
      [m.e.empresa],
    );
    expect(n[0]?.n).toBe("1");
  });

  it("autorización y aislamiento: sin el permiso el rechazo es el de siempre (no filtra si hacía falta motivo) y otra empresa no ve el motivo", async () => {
    const m = await armar("TRES_VIAS");
    const sinPermiso = await c.casos.registrarGasto(m.e.operador, {
      clave: nuevoId(),
      proveedorId: m.proveedor,
      gasto: {
        tipo: "FACTURA_A",
        puntoDeVenta: 5,
        numero: numeroUnico(),
        fecha: "2026-10-10",
        renglones: [{ rubroId: m.rubro, neto: "1000", alicuota: "21" }],
        totalSegunFactura: "1213.00",
        cuitDelProveedor: m.cuit,
        imputaciones: [{ sucursalId: m.e.sucursal, porcentaje: "100" }],
      },
    });
    expect(codigo(sinPermiso)).toBe("SIN_PERMISO");
    const id = idDe(
      await c.casos.registrarFactura(m.e.operador, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        factura: facturaA(m, "1213.00", { motivoDeLaDiferencia: "El papel está mal sumado" }),
      }),
    );
    expect((await fila(id))?.motivo).toBe("El papel está mal sumado");
    const otra = await armar("TRES_VIAS");
    const deOtra = await c.filas<{ n: string }>(
      "select count(*)::text as n from comprobante_de_proveedor where empresa_id = $1 and motivo_de_diferencia_de_total is not null",
      [otra.e.empresa],
    );
    expect(deOtra[0]?.n).toBe("0");
  });

  it("regresión: un motivo inválido se rechaza antes de escribir y los totales iguales se cargan como siempre", async () => {
    const m = await armar("TRES_VIAS");
    const antes = await contarFilasDeLaEmpresa(c.filas, m.e.empresa);
    for (const malo of ["   ", "1234", "x".repeat(501)]) {
      const r = await c.casos.registrarFactura(m.e.operador, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        factura: facturaA(m, "1213.00", { motivoDeLaDiferencia: malo }),
      });
      expect(r.ok, malo).toBe(false);
    }
    expect(diferenciaDeConteos(antes, await contarFilasDeLaEmpresa(c.filas, m.e.empresa))).toEqual(
      {},
    );
    expect(
      (
        await fila(
          idDe(
            await c.casos.registrarFactura(m.e.operador, {
              clave: nuevoId(),
              proveedorId: m.proveedor,
              factura: facturaA(m, "1210.00"),
            }),
          ),
        )
      )?.motivo,
    ).toBeNull();
  });

  it("base: la restricción impide un motivo con el total igual al calculado y su largo es el de la primitiva", async () => {
    const m = await armar("TRES_VIAS");
    const definicion = (
      await c.filas<{ def: string }>(
        "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'cp_motivo_diferencia_ck' and conrelid = 'public.comprobante_de_proveedor'::regclass",
      )
    )[0]?.def;
    expect(definicion).toContain(
      `texto_de_catalogo_valido(motivo_de_diferencia_de_total, ${MAXIMO_DEL_MOTIVO_DE_ANULACION})`,
    );
    const insertar = (calculado: number, papel: number, motivo: string | null) =>
      c.dueno.query(
        `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, tributos_total,
           credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_cuit, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por, motivo_de_diferencia_de_total)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_C', 5, $4, '2026-10-10', $5, 0, 0, 0, 0, 0, $5, $6, $7, 'Proveedor Sur', 'CON_COMPROBANTE', $8, $9, $10, $11)`,
        [
          randomUUID(),
          m.e.empresa,
          m.proveedor,
          numeroUnico(),
          calculado,
          papel,
          cuitUnico(),
          nuevoId(),
          "c".repeat(64),
          m.e.personaDelGerente,
          motivo,
        ],
      );
    await expect(insertar(100, 100, "Un motivo")).rejects.toMatchObject({
      constraint: "cp_motivo_diferencia_hay_ck",
    });
    await expect(insertar(100, 105, "x".repeat(501))).rejects.toMatchObject({
      constraint: "cp_motivo_diferencia_ck",
    });
    await insertar(100, 105, "Un motivo válido");
    await insertar(100, 100, null);
    // El disparador de solo inserción sigue cerrando el resto: tampoco se edita el motivo.
    const id = (
      await c.filas<{ id: string }>(
        "select id from comprobante_de_proveedor where empresa_id = $1 and motivo_de_diferencia_de_total is not null",
        [m.e.empresa],
      )
    )[0]?.id;
    await expect(
      c.dueno.query(
        "update comprobante_de_proveedor set motivo_de_diferencia_de_total = 'Otro' where id = $1",
        [id],
      ),
    ).rejects.toThrow(/solo cambian el estado/);
  });

  it("migración: lo cargado antes queda en nulo y se lee igual; la reversión frena con motivos guardados y, en una base sin ellos, revierte limpio y vuelve a aplicar", async () => {
    const m = await armar("TRES_VIAS");
    // Un comprobante «de antes»: el código viejo no escribía la columna, aunque su total difiriera por mucho.
    const viejo = randomUUID();
    await c.dueno.query(
      `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, tributos_total,
         credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_cuit, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'FACTURA', 'FACTURA_C', 5, $4, '2026-10-10', 100, 0, 0, 0, 0, 0, 100, 150, $5, 'Proveedor Sur', 'CON_COMPROBANTE', $6, $7, $8)`,
      [
        viejo,
        m.e.empresa,
        m.proveedor,
        numeroUnico(),
        cuitUnico(),
        nuevoId(),
        "d".repeat(64),
        m.e.personaDelGerente,
      ],
    );
    expect((await fila(viejo))?.motivo).toBeNull();

    const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
    valorDe(
      await c.casos.registrarFactura(m.e.operador, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        factura: facturaA(m, "1213.00", { motivoDeLaDiferencia: "El papel está mal sumado" }),
      }),
    );
    const cliente = new pg.Client({ connectionString: c.propia.base.dueno });
    await cliente.connect();
    try {
      await cliente.query("begin");
      await expect(cliente.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await cliente.query("rollback");
      const columnas = await cliente.query(
        "select count(*)::int as n from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name = 'motivo_de_diferencia_de_total'",
      );
      expect(columnas.rows[0]).toEqual({ n: 1 });
    } finally {
      await cliente.end();
    }

    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const consulta =
      "select (select count(*)::int from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name = 'motivo_de_diferencia_de_total') as n, (select count(*)::int from migracion where nombre = $1) as m";
    const limpio = new pg.Client({ connectionString: aparte.base.dueno });
    await limpio.connect();
    try {
      expect((await limpio.query(consulta, [MIGRACION])).rows[0]).toEqual({ n: 1, m: 1 });
      await limpio.query(reversion);
      expect((await limpio.query(consulta, [MIGRACION])).rows[0]).toEqual({ n: 0, m: 0 });
      await limpio.query(reversion);
      expect((await limpio.query(consulta, [MIGRACION])).rows[0]).toEqual({ n: 0, m: 0 });
    } finally {
      await limpio.end();
    }
    try {
      await reaplicarMigraciones(aparte.base.dueno, CARPETA_DE_MIGRACIONES);
      const vuelta = new pg.Client({ connectionString: aparte.base.dueno });
      await vuelta.connect();
      try {
        expect((await vuelta.query(consulta, [MIGRACION])).rows[0]).toEqual({ n: 1, m: 1 });
      } finally {
        await vuelta.end();
      }
    } finally {
      await aparte.destruir();
    }
  });

  // El IVA impreso (A-68, migración 0332): en los cinco caminos de carga. `calculado` es el total con el IVA calculado; el papel trae $ 5 más de IVA.
  const masCinco = (n: string) => sumar(n, "5");
  const ivaDe = (calculado: string) =>
    sumar(String(Number(calculado) - Number(calculado) / 1.21), "0");

  it.each(caminos.map((x) => [x.nombre, x] as const))(
    "IVA impreso en %s: sin motivo no carga; con él guarda el papel, el computable y el excedente, y repetir no duplica",
    async (_n, camino) => {
      const m = await armar(camino.nivel);
      const previo = await camino.preparar(m);
      const impreso = masCinco(ivaDe(camino.calculado));
      const ivaImpreso = (motivo: string | null) => ({
        importes: [{ alicuota: "21", importe: impreso }],
        motivo,
      });
      const clave = nuevoId();
      const sinMotivo = await camino.cargar(
        m,
        previo,
        masCinco(camino.calculado),
        { ivaImpreso: ivaImpreso(null) },
        clave,
      );
      expect(codigoDe(sinMotivo)).toBe("IVA_IMPRESO_SIN_MOTIVO");
      const extra = { ivaImpreso: ivaImpreso("Así está el papel") };
      const primera = await camino.cargar(m, previo, masCinco(camino.calculado), extra, clave);
      const id = camino.id(primera);
      const [fila] = await c.filas<Record<string, string>>(
        `select i.iva::text as iva, i.iva_computable::text as computable, i.iva_no_computable::text as excedente,
                p.iva::text as total_iva, p.credito_fiscal_computable::text as credito, p.motivo_de_iva_impreso as motivo
           from importe_por_alicuota i join comprobante_de_proveedor p on p.id = i.comprobante_id and p.empresa_id = i.empresa_id
          where i.comprobante_id = $1`,
        [id],
      );
      expect(fila).toEqual({
        iva: impreso,
        computable: ivaDe(camino.calculado),
        excedente: "5.00",
        total_iva: impreso,
        credito: ivaDe(camino.calculado),
        motivo: "Así está el papel",
      });
      await camino.cargar(m, previo, masCinco(camino.calculado), extra, clave);
      expect(
        await c.contar("select count(*) as n from importe_por_alicuota where comprobante_id = $1", [
          id,
        ]),
      ).toBe(1);
    },
  );

  it.each(caminos.map((x) => [x.nombre, x] as const))(
    "IVA impreso en cero en %s, con un motivo escrito: se guarda con IVA cero y sin motivo, sin trabar a nadie",
    async (_n, camino) => {
      const m = await armar(camino.nivel);
      const previo = await camino.preparar(m);
      const neto = sumar(camino.calculado, `-${ivaDe(camino.calculado)}`);
      const r = await camino.cargar(
        m,
        previo,
        neto,
        { ivaImpreso: { importes: [{ alicuota: "21", importe: "0" }], motivo: "No trae IVA" } },
        nuevoId(),
      );
      expect(
        await c.filas(
          "select iva::text as iva, credito_fiscal_computable::text as credito, motivo_de_iva_impreso as motivo from comprobante_de_proveedor where id = $1",
          [camino.id(r)],
        ),
      ).toEqual([{ iva: "0.00", credito: "0.00", motivo: null }]);
    },
  );

  it("la reversión de 0332 FRENA si hay excedente o motivo guardado; en una base limpia deshace, se puede repetir y vuelve a aplicarse", async () => {
    const sql = await readFile(
      join(CARPETA_DE_MIGRACIONES, "reversiones/0332_revertir_iva_impreso.sql"),
      "utf8",
    );
    const consulta =
      "select (select count(*)::int from information_schema.columns where table_name = 'importe_por_alicuota' and column_name in ('iva_computable', 'iva_no_computable')) as n, (select count(*)::int from migracion where nombre = '0332_iva_impreso.sql') as m";
    const conDatos = new pg.Client({ connectionString: c.propia.base.dueno });
    await conDatos.connect();
    try {
      await conDatos.query("begin");
      await expect(conDatos.query(sql)).rejects.toMatchObject({ code: "55000" });
      await conDatos.query("rollback");
      expect((await conDatos.query(consulta)).rows[0]).toEqual({ n: 2, m: 1 });
    } finally {
      await conDatos.end();
    }

    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    try {
      const limpio = new pg.Client({ connectionString: aparte.base.dueno });
      await limpio.connect();
      try {
        await limpio.query(sql);
        await limpio.query(sql);
        expect((await limpio.query(consulta)).rows[0]).toEqual({ n: 0, m: 0 });
      } finally {
        await limpio.end();
      }
      await reaplicarMigraciones(aparte.base.dueno, CARPETA_DE_MIGRACIONES);
      const vuelta = new pg.Client({ connectionString: aparte.base.dueno });
      await vuelta.connect();
      try {
        expect((await vuelta.query(consulta)).rows[0]).toEqual({ n: 2, m: 1 });
      } finally {
        await vuelta.end();
      }
    } finally {
      await aparte.destruir();
    }
  });
});
