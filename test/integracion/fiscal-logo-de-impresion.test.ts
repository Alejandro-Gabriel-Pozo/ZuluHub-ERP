import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { REGLAS_CON_FACTURACION } from "./fiscal-numeracion-apoyo";
import { armarConexiones, type Conexiones } from "../../src/composicion/conexiones";
import { clavesDeLaValidacionInicial, emitirFactura } from "../../src/composicion/facturacion-web";
import {
  verModeloDeImpresion,
  type DependenciasDeImpresion,
} from "../../src/composicion/modelo-de-impresion-web";
import { armarTrabajos } from "../../src/composicion/trabajos";
import { armarWeb } from "../../src/composicion/web";
import { type ProveedorDeEmision } from "../../src/modulos/fiscal/publico";
import { empresaId } from "../../src/primitivas/identificadores/marca";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { crearBaseAparte } from "./entorno";
import { crearEscenarioDeCasos, type EscenarioDeCasos } from "./facturacion-casos-apoyo";
import { cartaDeBase, cuentaDeImagenDeBase } from "./carta-publica-apoyo";
import { crearPersonaDeBase } from "./fixtures-identidad";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";

/**
 * El logo de la hoja impresa con la composición REAL sobre la base de verdad con los roles limitados (DEC-FIS-052): sale el de la carta de LA sucursal del comprobante y
 * solo si la empresa tiene declarada y activa su cuenta de imágenes; sin carta, sin logo, de otra sucursal (la carta no hereda), con la cuenta retirada o de otra empresa,
 * la hoja sale sin logo y no se sale a buscar nada. El traedor es un falso que cuenta los viajes (lo que se prueba es la puerta y el aislamiento, no la red).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const LOGO = {
  logo_proveedor: "CLOUDINARY",
  logo_cuenta: "demo",
  logo_id_publico: "logos/parador",
  logo_version: "1700000000",
  logo_extension: "png",
};
const DIRECCION = "https://res.cloudinary.com/demo/image/upload/v1700000000/logos/parador.png";
const DATA = "data:image/webp;base64,UklGRg==";

const facturaCruda = (pv: string) => ({
  clave: randomUUID(),
  puntoDeVentaId: pv,
  concepto: "PRODUCTOS",
  servicio: null,
  modoDePrecio: "IVA_INCLUIDO",
  condicionDeVenta: ["CONTADO"],
  receptor: {
    nombre: null,
    documento: { tipo: "SIN_IDENTIFICAR" },
    condicionIva: "CONSUMIDOR_FINAL",
    domicilio: null,
  },
  renglones: [
    {
      descripcion: "Medialunas",
      cantidad: "1",
      precioUnitario: "121",
      descuento: null,
      alicuota: "21",
    },
  ],
});

describe.skipIf(base === null)("el logo de la hoja impresa, con la composición real", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let conexiones: Conexiones;
  let trabajos: ReturnType<typeof armarTrabajos>;
  let d: DependenciasDeImpresion;
  const viajes: string[] = [];
  const formatos: string[] = [];
  const arca = { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: new EmisionFalsa() };
  const emision: ProveedorDeEmision = { para: (_empresa, _emisor, ambiente) => arca[ambiente] };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const fuente = {
      PEDERNAL_CLAVE_CONTEXTO: `${propia.base.clave.kid}:${propia.base.clave.secreto.toString("hex")}`,
      PEDERNAL_DB_APP: propia.base.app,
      PEDERNAL_DB_TRABAJOS: propia.base.trabajos,
    };
    conexiones = armarConexiones({ fuente: () => fuente });
    const web = armarWeb(conexiones, { reglas: REGLAS_CON_FACTURACION, emision });
    trabajos = armarTrabajos(conexiones, { emision });
    d = {
      casosDeUso: web.casosDeUsoDeFacturacion,
      consultas: web.consultasDeFacturacion,
      respuesta: { registrar: () => undefined },
      // El traedor es un falso: cuenta cada dirección que se pide y devuelve un logo fijo.
      logoDeImpresion: (_empresa, logoUrl, formato) => {
        if (logoUrl === null) return Promise.resolve(null);
        viajes.push(logoUrl);
        formatos.push(formato);
        return Promise.resolve(DATA);
      },
    };
  }, 120_000);
  afterAll(async () => {
    await conexiones.transaccionesDeApp().cerrar();
    await conexiones.transaccionesDeTrabajos().cerrar();
    await dueno.end();
    await propia.destruir();
  });

  async function empresaConFacturacion(): Promise<EscenarioDeCasos> {
    const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
    const { version } = await crearPlanPublicado(dueno, { modulos: ["facturacion"] });
    await asignarPlan(dueno, e.tenant, version);
    await dueno.query(
      "insert into modulo_de_empresa (empresa_id, modulo) values ($1, 'facturacion')",
      [e.empresa],
    );
    return e;
  }

  async function emitir(e: EscenarioDeCasos): Promise<string> {
    const emitido = await emitirFactura(d, e.como(new Date()), facturaCruda(e.pv));
    if (!emitido.ok) throw new Error(`no se pudo emitir: ${JSON.stringify(emitido.error)}`);
    await trabajos
      .procesador()
      .despacharPorClaves(
        empresaId(e.empresa),
        clavesDeLaValidacionInicial(emitido.dato.comprobanteId),
        new Date(),
      );
    return emitido.dato.comprobanteId;
  }

  const imprimir = (e: EscenarioDeCasos, comprobanteId: string) =>
    verModeloDeImpresion(d, e.como(new Date()), { comprobanteId });

  /** La base exige que la cuenta del logo esté declarada por la empresa ANTES de guardar el logo (0102): se declara y recién ahí se carga. Devuelve el id de la cuenta. */
  const conLogoEnLaCarta = async (e: EscenarioDeCasos, sucursal: string): Promise<string> => {
    const persona = await crearPersonaDeBase(dueno);
    const cuenta = await cuentaDeImagenDeBase(dueno, e.empresa, persona.id, LOGO.logo_cuenta);
    const carta = await cartaDeBase(dueno, e.empresa, sucursal);
    await dueno.query(
      `update vidriera_publica set logo_proveedor = $2, logo_cuenta = $3, logo_id_publico = $4, logo_version = $5, logo_extension = $6 where id = $1`,
      [
        carta.id,
        LOGO.logo_proveedor,
        LOGO.logo_cuenta,
        LOGO.logo_id_publico,
        LOGO.logo_version,
        LOGO.logo_extension,
      ],
    );
    return cuenta;
  };

  it("la carta de la sucursal del comprobante, con su cuenta activa: sale el logo, y repetir la impresión da lo mismo", async () => {
    const e = await empresaConFacturacion();
    await conLogoEnLaCarta(e, e.sucursal);
    const id = await emitir(e);
    const antes = viajes.length;
    const uno = await imprimir(e, id);
    const dos = await imprimir(e, id);
    expect(uno.ok && uno.dato.modelo.marca.logoUrl).toBe(DIRECCION);
    expect(uno.ok && uno.dato.logo).toBe(DATA);
    expect(dos).toEqual(uno);
    expect(viajes.slice(antes)).toEqual([DIRECCION, DIRECCION]);
    const escrituras = await dueno.query<{ n: string }>(
      "select count(*)::text as n from vidriera_publica where logo_cuenta is not null",
    );
    expect(Number(escrituras.rows[0]?.n)).toBeGreaterThanOrEqual(1);
  });

  it("la descarga del PDF pide el logo en el formato del PDF, y la hoja en pantalla en el suyo (un solo formato por pedido)", async () => {
    const e = await empresaConFacturacion();
    await conLogoEnLaCarta(e, e.sucursal);
    const id = await emitir(e);
    const antes = formatos.length;
    const pdf = await verModeloDeImpresion(d, e.como(new Date()), { comprobanteId: id }, "PDF");
    const pantalla = await imprimir(e, id);
    expect(pdf.ok && pdf.dato.logo).toBe(DATA);
    expect(pantalla.ok && pantalla.dato.logo).toBe(DATA);
    expect(formatos.slice(antes)).toEqual(["PDF", "PANTALLA"]);
  });

  it("sin carta en esa sucursal: sin logo y no se sale a buscar nada", async () => {
    const e = await empresaConFacturacion();
    const id = await emitir(e);
    const antes = viajes.length;
    const r = await imprimir(e, id);
    expect(r.ok && r.dato.modelo.marca.logoUrl).toBeNull();
    expect(r.ok && r.dato.logo).toBeNull();
    expect(viajes).toHaveLength(antes);
  });

  it("la carta de OTRA sucursal de la misma empresa no se hereda", async () => {
    const e = await empresaConFacturacion();
    const otra = await dueno.query<{ id: string }>(
      "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
      [e.empresa],
    );
    await conLogoEnLaCarta(e, otra.rows[0]?.id as string);
    const id = await emitir(e);
    const r = await imprimir(e, id);
    expect(r.ok && r.dato.modelo.marca.logoUrl).toBeNull();
    expect(r.ok && r.dato.logo).toBeNull();
  });

  it("si la empresa retira la cuenta de imágenes después, el logo deja de salir y no se sale a buscar nada", async () => {
    const e = await empresaConFacturacion();
    const cuenta = await conLogoEnLaCarta(e, e.sucursal);
    const id = await emitir(e);
    expect((await imprimir(e, id)).ok).toBe(true);
    const persona = await crearPersonaDeBase(dueno);
    await dueno.query(
      "update cuenta_de_imagen_declarada set estado = 'RETIRADA', retirada_por = $2, motivo_de_retiro = 'prueba' where id = $1",
      [cuenta, persona.id],
    );
    const antes = viajes.length;
    const r = await imprimir(e, id);
    expect(r.ok && r.dato.modelo.marca.logoUrl).toBeNull();
    expect(r.ok && r.dato.logo).toBeNull();
    expect(viajes).toHaveLength(antes);
  });

  it("otra empresa no ve el comprobante y por eso tampoco se busca ningún logo", async () => {
    const e = await empresaConFacturacion();
    await conLogoEnLaCarta(e, e.sucursal);
    const id = await emitir(e);
    const otra = await empresaConFacturacion();
    const antes = viajes.length;
    const r = await imprimir(otra, id);
    expect(r.ok).toBe(false);
    expect(viajes).toHaveLength(antes);
  });
});
