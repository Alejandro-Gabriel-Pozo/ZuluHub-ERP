import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import {
  crearIngestaDeRebote,
  crearManejadorDeEnviarPedidoDePago,
} from "../../src/modulos/compras/publico";
import { empresaId as comoEmpresaId } from "../../src/primitivas/identificadores/marca";
import { digitoVerificadorDeBloque } from "../../src/primitivas/banco/cbu";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * La cuenta bancaria del proveedor, el candado de una factura por pedido, el rebote y el reenvío (0281), por los casos de uso reales sobre la base real.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    catalogo: { ...CATALOGO_DE_MODULOS.catalogo, estado: "disponible" },
    stock: { ...CATALOGO_DE_MODULOS.stock, estado: "disponible" },
    compras: { ...CATALOGO_DE_MODULOS.compras, estado: "disponible" },
    caja: { ...CATALOGO_DE_MODULOS.caja, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

/** Un CBU inventado con sus dos verificadores bien calculados. */
const cbu = (semilla: number): string => {
  const uno = String(1_000_000 + semilla).slice(-7);
  const dos = String(semilla).padStart(13, "0");
  return `${uno}${String(digitoVerificadorDeBloque(uno))}${dos}${String(digitoVerificadorDeBloque(dos))}`;
};
const datos = (semilla: number, extra: Record<string, unknown> = {}) => ({
  titular: "Proveedor de Prueba SA",
  cuitDelTitular: `30-50000000-${String(cuitDv("3050000000"))}`,
  banco: "Banco de Prueba",
  cbu: cbu(semilla),
  ...extra,
});
function cuitDv(diez: string): number {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const resto = 11 - (pesos.reduce((a, p, i) => a + p * Number(diez[i]), 0) % 11);
  return resto === 11 ? 0 : resto;
}

describe.skipIf(base === null)("compras: cuenta del proveedor y rebotes", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base, { reglas: REGLAS });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const contar = (m: MundoDePagos, tabla: string, donde = "true") =>
    c.contar(`select count(*) as n from ${tabla} where empresa_id = $1 and ${donde}`, [
      m.e.empresa,
    ]);
  const cargar = (
    m: MundoDePagos,
    semilla: number,
    versionVista: number,
    extra: Record<string, unknown> = {},
    quien = m.e.gerente,
  ) =>
    c.casos.cargarCuentaBancaria(quien, {
      proveedorId: m.proveedor,
      versionVista,
      ...datos(semilla, extra),
    });

  it("C1: cargar dos veces la misma cuenta (también a la vez) deja una sola versión; dos cuentas distintas a la vez, entra una", async () => {
    const m = await armarMundo(c);
    const dos = await Promise.all([cargar(m, 1, 0), cargar(m, 1, 0)]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(dos.filter((r) => valorDe(r).yaExistia)).toHaveLength(1);
    expect(await contar(m, "cuenta_bancaria_del_proveedor")).toBe(1);
    expect(await c.auditoria(m.e.empresa, "CUENTA_BANCARIA_CARGADA")).toHaveLength(1);

    const distintas = await Promise.all([cargar(m, 2, 1), cargar(m, 3, 1)]);
    expect(distintas.map((r) => codigoDe(r)).sort()).toEqual(["CUENTA_CAMBIADA", "ok"]);
    expect(await contar(m, "cuenta_bancaria_del_proveedor")).toBe(2);
  });

  it("un CBU mal tipeado, sin permiso, o de otra empresa: no escribe nada", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const bueno = cbu(5);
    const malo = `${bueno.slice(0, -1)}${String((Number(bueno.slice(-1)) + 1) % 10)}`;
    expect(codigoDe(await cargar(m, 5, 0, { cbu: malo }))).toBe("CBU_INVALIDO");
    expect(codigoDe(await cargar(m, 5, 0, {}, m.e.operador))).toBe("SIN_PERMISO");
    expect(codigoDe(await cargar(m, 5, 0, {}, otra.e.gerente))).toBe("PROVEEDOR_NO_ENCONTRADO");
    expect(await contar(m, "cuenta_bancaria_del_proveedor")).toBe(0);
    expect(await contar(otra, "cuenta_bancaria_del_proveedor")).toBe(0);
  });

  /** El proveedor con teléfono y correo en su ficha, puestos por SQL del dueño (no dejan auditoría: son «de siempre»). */
  const conContactos = async (m: MundoDePagos) => {
    await c.filas("update parte set email = $2, telefono = $3 where id = $1", [
      m.proveedor,
      "ventas@proveedor.test",
      "299 4000000",
    ]);
  };
  const confirmar = (m: MundoDePagos, cuentaId: string, contacto = "ventas@proveedor.test") =>
    c.casos.confirmarCuentaBancaria(m.e.gerente, {
      proveedorId: m.proveedor,
      cuentaId,
      medio: "EMAIL",
      contacto,
    });

  it("C2: confirmar dos veces (también a la vez) deja una confirmación y una auditoría", async () => {
    const m = await armarMundo(c);
    await conContactos(m);
    const { cuentaId } = valorDe(await cargar(m, 10, 0));
    expect(codigoDe(await confirmar(m, cuentaId, "otro@ejemplo.test"))).toBe("CONTACTO_INVALIDO");
    const dos = await Promise.all([confirmar(m, cuentaId), confirmar(m, cuentaId)]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(dos.filter((r) => valorDe(r).yaExistia)).toHaveLength(1);
    expect(await contar(m, "confirmacion_de_cuenta")).toBe(1);
    expect(await c.auditoria(m.e.empresa, "CUENTA_BANCARIA_CONFIRMADA")).toHaveLength(1);
  });

  /** Un mundo con destinatario y una factura con saldo. */
  const listo = async () => {
    const m = await armarMundo(c);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.test",
      }),
    );
    return { m, factura: await gastoDe(c, m, "10000.00", "12100.00") };
  };
  const pedir = (m: MundoDePagos, comprobanteId: string) =>
    c.casos.enviarPedidoDePago(m.e.gerente, {
      clave: nuevoId().replaceAll("-", ""),
      facturas: [{ comprobanteId, importe: "100.00" }],
    });

  it("C3: marcar dos veces (también a la vez) deja un aviso; con problema no sale un pedido nuevo", async () => {
    const { m, factura } = await listo();
    const { cuentaId } = valorDe(await cargar(m, 20, 0));
    const marcar = () =>
      c.casos.marcarCuentaConProblema(m.e.gerente, {
        proveedorId: m.proveedor,
        cuentaId,
        avisadoPor: "El proveedor",
        detalle: "No reconoce la cuenta",
      });
    const dos = await Promise.all([marcar(), marcar()]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(await contar(m, "problema_de_cuenta")).toBe(1);
    expect(codigoDe(await pedir(m, factura))).toBe("PEDIDO_DE_PAGO_CBU_CON_PROBLEMA");
    expect(await contar(m, "pedido_de_pago")).toBe(0);
    // Cargar la nueva lo destraba.
    valorDe(await cargar(m, 21, 1));
    expect(codigoDe(await pedir(m, factura))).toBe("ok");
  });

  it("C4: dos pedidos a la vez con las mismas facturas en orden inverso: entra uno; anularlo libera las facturas; la base lo exige aunque se saltee el caso de uso", async () => {
    const { m, factura } = await listo();
    const otra = await gastoDe(c, m, "1000.00", "1210.00");
    const pedido = (ids: readonly string[]) =>
      c.casos.enviarPedidoDePago(m.e.gerente, {
        clave: nuevoId().replaceAll("-", ""),
        facturas: ids.map((comprobanteId) => ({ comprobanteId, importe: "100.00" })),
      });
    const dos = await Promise.all([pedido([factura, otra]), pedido([otra, factura])]);
    expect(dos.map((r) => codigoDe(r)).sort()).toEqual([
      "PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE",
      "ok",
    ]);
    expect(await contar(m, "pedido_de_pago")).toBe(1);
    await expect(
      c.filas(
        `insert into pedido_de_pago_factura (empresa_id, pedido_id, numero, comprobante_id, importe_pedido)
         select empresa_id, uuidv7(), 1, comprobante_id, importe_pedido from pedido_de_pago_factura where empresa_id = $1 limit 1`,
        [m.e.empresa],
      ),
    ).rejects.toThrow();
    const gano = dos.find((r) => codigoDe(r) === "ok");
    if (gano === undefined) throw new Error("ninguno entró");
    valorDe(
      await c.casos.anularPedidoDePago(m.e.gerente, {
        pedidoId: valorDe(gano).pedidos[0]?.pedidoId ?? "",
        motivo: "prueba",
      }),
    );
    expect(codigoDe(await pedido([factura, otra]))).toBe("ok");
  });

  it("C5: reenviar un pedido rebotado dos veces (también a la vez) encola un solo mail; sin rebote, no se reenvía", async () => {
    const { m, factura } = await listo();
    valorDe(await cargar(m, 30, 0));
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    const correo = crearCorreoFalso();
    const enviarElCorreo = crearManejadorDeEnviarPedidoDePago({
      transacciones: c.entorno,
      correo,
      libroDeProveedores: crearLibroDeProveedores(),
      almacen: c.almacen,
      dominioDeRespuestas: "respuestas.hotel.test",
      maximoDeIntentos: 5,
    });
    const trabajo = (datosDelTrabajo: Record<string, unknown>) => ({
      id: nuevoId(),
      tipo: "enviar_pedido_de_pago",
      empresaId: comoEmpresaId(m.e.empresa),
      datos: datosDelTrabajo,
      intentos: 1,
    });
    const correr = (d: Record<string, unknown>) =>
      enviarElCorreo(trabajo(d) as Parameters<typeof enviarElCorreo>[0], new Date());
    expect(await correr({ pedidoId })).toEqual({ tipo: "HECHO" });
    expect(await contar(m, "pedido_cuenta")).toBe(1);

    const reenviar = () =>
      c.casos.reenviarPedidoDePago(m.e.gerente, { pedidoId, numeroRebotado: 1 });
    expect(codigoDe(await reenviar())).toBe("PEDIDO_DE_PAGO_NO_REBOTADO");

    const rebotar = crearIngestaDeRebote({ transacciones: c.entorno });
    const sistema = {
      tipo: "OPERATIVO" as const,
      empresaId: comoEmpresaId(m.e.empresa),
      personaId: null,
      marcaDeEntrada: null,
      ahora: new Date(),
    };
    const aviso = (destinatarioRebotado: string) =>
      rebotar(sistema, { pedidoId, numeroDeEnvio: 1, destinatarioRebotado });
    // El rebote de la copia no cuenta.
    expect(valorDe(await aviso("copia@hotel.test"))).toBe("NO_CORRESPONDE");
    expect(valorDe(await aviso("administracion@hotel.test"))).toBe("ANOTADO");
    expect(valorDe(await aviso("Administracion@hotel.test"))).toBe("YA_ESTABA");
    expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_REBOTADO")).toHaveLength(1);

    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "pagos@hotel.test",
      }),
    );
    const dos = await Promise.all([reenviar(), reenviar()]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(dos.filter((r) => valorDe(r).yaExistia)).toHaveLength(1);
    expect(await contar(m, "trabajo", "tipo = 'enviar_pedido_de_pago'")).toBe(2);
    expect(await contar(m, "reenvio_de_pedido")).toBe(1);

    expect(await correr({ pedidoId, numeroDeEnvio: 2 })).toEqual({ tipo: "HECHO" });
    // Repetir cualquiera de los dos trabajos no manda nada más.
    await correr({ pedidoId });
    await correr({ pedidoId, numeroDeEnvio: 2 });
    expect(correo.enviados()).toHaveLength(2);
    expect(await contar(m, "envio_de_pedido", "resultado = 'ENVIADO'")).toBe(2);
  });

  it("un pago por transferencia guarda con qué cuenta se hizo", async () => {
    const { m, factura } = await listo();
    valorDe(await cargar(m, 40, 0));
    valorDe(
      await c.casos.declararPago(m.e.gerente, {
        comprobanteId: factura,
        clave: nuevoId(),
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
      }),
    );
    expect(await contar(m, "pago_cuenta")).toBe(1);
  });
});
