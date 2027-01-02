import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NOMBRES_DE_ENTORNO,
  PREFIJO_PROHIBIDO,
  VARIABLES_PROHIBIDAS,
} from "../../src/composicion/entorno";

/**
 * W1: `apps/web/servidor/composicion.ts` usa `server-only` de forma legítima y, al cargarse, no lee
 * ninguna variable (P-12). `server-only` lanza fuera de un servidor de React, así que acá se
 * reemplaza por un módulo vacío. Que sea la primera línea de cada archivo lo exige la prueba de
 * convenciones de apps en `test/arquitectura/reglas.test.ts`.
 */
vi.mock("server-only", () => ({}));

/** Las variables del producto (no las que lee la propia herramienta de pruebas, como `PEDERNAL_SIN_INTEGRACION`). */
const NOMBRES_DEL_PRODUCTO = new Set<string>([
  ...NOMBRES_DE_ENTORNO.map((e) => e.nombre as string),
  ...VARIABLES_PROHIBIDAS,
]);
const esDelProducto = (nombre: string | symbol): nombre is string =>
  typeof nombre === "string" &&
  (NOMBRES_DEL_PRODUCTO.has(nombre) || nombre.startsWith(PREFIJO_PROHIBIDO));

describe("apps/web/servidor/composicion.ts", () => {
  const original = process.env;
  afterEach(() => {
    process.env = original;
    vi.restoreAllMocks();
    vi.resetModules();
  });

  // Tope propio (estabilidad bajo carga, 23/11/2026): es la primera prueba del archivo y compila el árbol de módulos de la web; 2,1 s medido solo y más de 5 s con la máquina cargada, que vencía los 5 s por defecto.
  it("cargarlo no lee ninguna variable del producto", { timeout: 30_000 }, async () => {
    const leidas: string[] = [];
    process.env = new Proxy(
      { ...original },
      {
        get(destino, clave, receptor) {
          if (esDelProducto(clave)) leidas.push(clave);
          return Reflect.get(destino, clave, receptor) as unknown;
        },
      },
    );
    vi.resetModules();
    const { web } = await import("../../apps/web/servidor/composicion");
    expect(Object.keys(web).sort()).toEqual([
      "anulacionDeCobroDeReservas",
      "autenticacion",
      "barridoDeAutenticacion",
      "cargaDeFacturas",
      "casosDeUsoDeAbonos",
      "casosDeUsoDeAgencias",
      "casosDeUsoDeCaja",
      "casosDeUsoDeCarta",
      "casosDeUsoDeCatalogo",
      "casosDeUsoDeCertificados",
      "casosDeUsoDeCierre",
      "casosDeUsoDeClientes",
      "casosDeUsoDeComandas",
      "casosDeUsoDeCompras",
      "casosDeUsoDeConfiguracionFiscal",
      "casosDeUsoDeCuentaCorriente",
      "casosDeUsoDeEmpresas",
      "casosDeUsoDeFacturacion",
      "casosDeUsoDeIdentidad",
      "casosDeUsoDePortal",
      "casosDeUsoDePresupuestos",
      "casosDeUsoDeProduccion",
      "casosDeUsoDeReservas",
      "casosDeUsoDeRevision",
      "casosDeUsoDeSalon",
      "casosDeUsoDeStock",
      "casosDeUsoDeTarifas",
      "casosDeUsoDeVentaSinEmision",
      "casosDeUsoDeVentas",
      "cobranzaACuenta",
      "cobroACuenta",
      "cobroDeReservas",
      "comoSeCubrioLaFactura",
      "compensacion",
      "configuracionDeLaEmpresa",
      "configuracionPublicaDeHost",
      "consultaDePlatosCompartidosAnulados",
      "consultaDeStockNoDescontado",
      "consultasDeAgencias",
      "consultasDeCaja",
      "consultasDeCatalogo",
      "consultasDeCierre",
      "consultasDeClientes",
      "consultasDeComandas",
      "consultasDeCompras",
      "consultasDeCuentaCorriente",
      "consultasDeEmpresas",
      "consultasDeFacturacion",
      "consultasDeIdentidad",
      "consultasDeLaCobranzaACuenta",
      "consultasDeLaCompensacion",
      "consultasDePortal",
      "consultasDePresupuestos",
      "consultasDeProduccion",
      "consultasDeReservas",
      "consultasDeRevision",
      "consultasDeSalon",
      "consultasDeServicio",
      "consultasDeSesion",
      "consultasDeStock",
      "consultasDeTarifas",
      "consultasDeVentaSinEmision",
      "consultasDeVentas",
      "cuentaDelProveedor",
      "cuentasAbiertas",
      "devolucionDeCobroDeReservas",
      "editarFotoDeProductoEnTx",
      "editarProductoEnTx",
      "editarSeccionDeCartaDeProductoEnTx",
      "facturaDeEstadia",
      "folioDeLaEstadia",
      "hostPublicoDeLaCarta",
      "imagenesExternas",
      "lecturasCompartidas",
      "lecturasDeCobrarDeuda",
      "lecturasDeSenasAplicadas",
      "memoriaDeImagenesDelPortal",
      "memoriaDeLogos",
      "origenesDeCobros",
      "politicaDeCancelacion",
      "portalPublico",
      "raizPublicaDelPortal",
      "reglasDeCatalogo",
      "resolucionDeHost",
      "resolucionDeSenaDeReservas",
      "saldoInicial",
      "transaccionesDeCatalogo",
      "vidrieraPublica",
    ]);
    expect(leidas).toEqual([]);
  });

  it("con el entorno vacío, el pedido falla cerrado: el nombre va al registro y no al error", async () => {
    const entornoVacio = Object.fromEntries(
      Object.entries(original).filter(
        ([nombre]) => !/^(PEDERNAL_|DATABASE_|POSTGRES_|BETTER_AUTH_|AUTH_|GOOGLE_)/.test(nombre),
      ),
    );
    process.env = entornoVacio as NodeJS.ProcessEnv;
    const registro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.resetModules();
    const { web } = await import("../../apps/web/servidor/composicion");
    let error: unknown;
    try {
      web.casosDeUsoDeIdentidad();
    } catch (e) {
      error = e;
    }
    expect((error as Error).name).toBe("ErrorDeEntorno");
    expect((error as Error).message).not.toContain("PEDERNAL");
    expect(registro).toHaveBeenCalledTimes(1);
    expect(String(registro.mock.calls[0]?.[0])).toContain("PEDERNAL_DB_APP");
  });
});
