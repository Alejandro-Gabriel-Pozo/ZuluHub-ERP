import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { lineaDelCambio } from "../../src/modulos/compras/dominio/aviso-de-cambio";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import {
  crearIngestaDeRebote,
  crearManejadorDeAvisarCambio,
  crearRepasoDeFacturasCambiadas,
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
    // Lo que se puede corregir dice qué es; «no permitida» queda para los permisos.
    expect(codigoDe(await cargar(m, 5, 0, { cuitDelTitular: "20-11111111-1" }))).toBe(
      "CUIT_DEL_TITULAR_INVALIDO",
    );
    expect(codigoDe(await cargar(m, 5, 0, { alias: "año.pan" }))).toBe("ALIAS_INVALIDO");
    expect(codigoDe(await cargar(m, 5, 3))).toBe("CUENTA_CAMBIADA");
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
      como: "TELEFONO",
      atendio: "Marta",
      habladoEl: "2026-10-01",
      origenDelContacto: "FACTURA",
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

  it("un contacto cambiado hace poco BLOQUEA a quien lo cambió; vale el anterior, u otra persona; sin origen no hay primera confirmación", async () => {
    const m = await armarMundo(c);
    await conContactos(m);
    const version = Number(
      (
        await c.filas<{ version: number }>("select version from parte where id = $1", [m.proveedor])
      )[0]?.version,
    );
    valorDe(
      await c.clientes.editarParte(m.e.gerente, {
        parteId: m.proveedor,
        versionEsperada: version,
        cambios: { email: "otro@proveedor.test" },
      }),
    );
    const { cuentaId } = valorDe(await cargar(m, 70, 0));
    expect(codigoDe(await confirmar(m, cuentaId, "otro@proveedor.test"))).toBe(
      "CONTACTO_RECIEN_CAMBIADO",
    );
    const conDatos = (quien: typeof m.e.gerente, contacto: string, origen = "WEB") =>
      c.casos.confirmarCuentaBancaria(quien, {
        proveedorId: m.proveedor,
        cuentaId,
        medio: "EMAIL",
        contacto,
        como: "WHATSAPP",
        atendio: "Marta",
        habladoEl: "2026-10-01",
        origenDelContacto: origen,
      });
    expect(codigoDe(await conDatos(m.e.gerente, "ventas@proveedor.test", ""))).toBe(
      "CUENTA_INVALIDA",
    );
    expect(codigoDe(await conDatos(m.e.gerente, "ventas@proveedor.test", "OTRO"))).toBe(
      "CUENTA_INVALIDA",
    );
    // Quien cambió el correo tampoco entra por el teléfono mandando el dato nuevo.
    expect(
      codigoDe(
        await c.casos.confirmarCuentaBancaria(m.e.gerente, {
          proveedorId: m.proveedor,
          cuentaId,
          medio: "TELEFONO",
          contacto: "otro@proveedor.test",
          como: "TELEFONO",
          atendio: "Marta",
          habladoEl: "2026-10-01",
          origenDelContacto: "WEB",
        }),
      ),
    ).toBe("CONTACTO_INVALIDO");
    // Otra persona con el permiso puede con el actual; quien lo cambió, con el anterior.
    expect(codigoDe(await conDatos(m.e.gerente, "ventas@proveedor.test"))).toBe("ok");
    expect(await contar(m, "confirmacion_de_cuenta", "contacto_anterior")).toBe(1);
    const nueva = valorDe(await cargar(m, 71, 1)).cuentaId;
    const conElNuevo = (quien: typeof m.e.gerente) =>
      c.casos.confirmarCuentaBancaria(quien, {
        proveedorId: m.proveedor,
        cuentaId: nueva,
        medio: "EMAIL",
        contacto: "otro@proveedor.test",
        como: "TELEFONO",
        atendio: "Marta",
        habladoEl: "2026-10-01",
      });
    // A la vez: la otra persona confirma; quien cambió el contacto nunca es quien queda registrado.
    const aLaVez = await Promise.all([conElNuevo(m.e.gerente), conElNuevo(m.e.administrador)]);
    expect(codigoDe(aLaVez[1])).toBe("ok");
    // Si llega primero se rechaza; si llega después, ya está confirmada y no escribe nada.
    expect(["ok", "CONTACTO_RECIEN_CAMBIADO"]).toContain(codigoDe(aLaVez[0]));
    expect(
      await c.filas<{ confirmado_por: string }>(
        "select confirmado_por from confirmacion_de_cuenta where cuenta_id = $1",
        [nueva],
      ),
    ).toEqual([{ confirmado_por: m.e.administrador.personaId }]);
  });

  /** Un proveedor «de antes» (no nuevo). La fecha de alta es inmutable: se cambia salteando los disparadores, solo en la prueba. */
  const deAntes = async (m: MundoDePagos) => {
    await c.dueno.query("begin");
    await c.dueno.query("set local session_replication_role = replica");
    await c.dueno.query("update parte set creado_en = now() - interval '400 days' where id = $1", [
      m.proveedor,
    ]);
    await c.dueno.query("commit");
  };

  it("3a: con el primer contacto de una ficha que ya existía, quien lo cargó espera y otra persona confirma diciendo de dónde salió; borrado y vuelto a cargar, sí", async () => {
    const m = await armarMundo(c);
    await deAntes(m);
    const editar = async (cambios: Record<string, unknown>) => {
      const [parte] = await c.filas<{ version: number }>(
        "select version from parte where id = $1",
        [m.proveedor],
      );
      valorDe(
        await c.clientes.editarParte(m.e.gerente, {
          parteId: m.proveedor,
          versionEsperada: Number(parte?.version),
          cambios,
        }),
      );
    };
    await editar({ email: "ventas@proveedor.test" });
    const { cuentaId } = valorDe(await cargar(m, 80, 0));
    const porOtra = (extra: Record<string, unknown>) =>
      c.casos.confirmarCuentaBancaria(m.e.administrador, {
        proveedorId: m.proveedor,
        cuentaId,
        medio: "EMAIL",
        contacto: "ventas@proveedor.test",
        como: "TELEFONO",
        atendio: "Marta",
        habladoEl: "2026-10-01",
        ...extra,
      });
    // Quien lo cargó espera; otra persona puede, diciendo de dónde salió (DEC-COM-268).
    expect(codigoDe(await confirmar(m, cuentaId))).toBe("CONTACTO_RECIEN_CAMBIADO");
    expect(codigoDe(await porOtra({}))).toBe("CUENTA_INVALIDA");
    expect(codigoDe(await porOtra({ origenDelContacto: "FACTURA" }))).toBe("ok");
    await editar({ email: "" });
    await editar({ email: "ventas@proveedor.test" });
    const nueva = valorDe(await cargar(m, 81, 1)).cuentaId;
    expect(codigoDe(await confirmar(m, nueva))).toBe("CONTACTO_RECIEN_CAMBIADO");
  });

  it("3a: sumar un teléfono a quien ya tenía correo sigue contando como cambiado", async () => {
    const m = await armarMundo(c);
    await deAntes(m);
    await c.filas("update parte set email = $2 where id = $1", [
      m.proveedor,
      "ventas@proveedor.test",
    ]);
    const [parte] = await c.filas<{ version: number }>("select version from parte where id = $1", [
      m.proveedor,
    ]);
    valorDe(
      await c.clientes.editarParte(m.e.gerente, {
        parteId: m.proveedor,
        versionEsperada: Number(parte?.version),
        cambios: { telefono: "299 4111111" },
      }),
    );
    const { cuentaId } = valorDe(await cargar(m, 82, 0));
    expect(
      codigoDe(
        await c.casos.confirmarCuentaBancaria(m.e.gerente, {
          proveedorId: m.proveedor,
          cuentaId,
          medio: "TELEFONO",
          contacto: "299 4111111",
          como: "TELEFONO",
          atendio: "Marta",
          habladoEl: "2026-10-01",
          origenDelContacto: "FACTURA",
        }),
      ),
    ).toBe("CONTACTO_RECIEN_CAMBIADO");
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

  /** El trabajo que manda el correo, con un proveedor de correo falso. */
  const envios = (
    m: MundoDePagos,
    transacciones: Parameters<
      typeof crearManejadorDeEnviarPedidoDePago
    >[0]["transacciones"] = c.entorno,
  ) => {
    const correo = crearCorreoFalso();
    const manejador = crearManejadorDeEnviarPedidoDePago({
      transacciones,
      correo,
      libroDeProveedores: crearLibroDeProveedores(),
      almacen: c.almacen,
      dominioDeRespuestas: "respuestas.hotel.test",
      maximoDeIntentos: 5,
    });
    const correr = (datosDelTrabajo: Record<string, unknown>) =>
      manejador(
        {
          id: nuevoId(),
          tipo: "enviar_pedido_de_pago",
          empresaId: comoEmpresaId(m.e.empresa),
          datos: datosDelTrabajo,
          intentos: 1,
        } as Parameters<typeof manejador>[0],
        new Date(),
      );
    return { correo, correr };
  };

  it("C3: marcar dos veces (también a la vez) deja un aviso; con problema el pedido sale con «CBU pendiente»", async () => {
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
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    const { correo, correr } = envios(m);
    await correr({ pedidoId });
    const texto = correo.enviados()[0]?.mensaje.texto ?? "";
    expect(texto).toContain("CBU pendiente");
    expect(texto).not.toContain(cbu(20));
    expect(await contar(m, "pedido_cuenta")).toBe(0);
  });

  it("el número sale en el mail SOLO con la cuenta confirmada; sin confirmar no salen número, titular, banco ni alias", async () => {
    const { m, factura } = await listo();
    await conContactos(m);
    const { cuentaId } = valorDe(await cargar(m, 22, 0, { alias: "prueba.alias" }));
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    const sinConfirmar = envios(m);
    await sinConfirmar.correr({ pedidoId });
    const pendiente = sinConfirmar.correo.enviados()[0]?.mensaje.texto ?? "";
    expect(pendiente).toContain("CBU pendiente");
    for (const dato of [cbu(22), "prueba.alias", "Banco de Prueba", "Titular:", "sin confirmar"]) {
      expect(pendiente).not.toContain(dato);
    }

    const otra = await gastoDe(c, m, "1000.00", "1210.00");
    valorDe(await confirmar(m, cuentaId));
    const segundo = valorDe(await pedir(m, otra)).pedidos[0]?.pedidoId ?? "";
    const confirmado = envios(m);
    await confirmado.correr({ pedidoId: segundo });
    expect(confirmado.correo.enviados()[0]?.mensaje.texto).toContain(`CBU: ${cbu(22)}`);
  });

  const paraResolver = async (m: MundoDePagos) => {
    const lista = await c.consultas.listarPedidosDePago(m.e.gerente);
    const valor = (lista as unknown as { valor: readonly { paraResolver: boolean }[] }).valor;
    return valor.map((x) => x.paraResolver);
  };

  it("un pedido que salió con un número queda «Para resolver» si esa cuenta se reemplaza o se marca con problema; uno que salió «pendiente», no", async () => {
    for (const despues of ["reemplazar", "problema"] as const) {
      const { m, factura } = await listo();
      await conContactos(m);
      const { cuentaId } = valorDe(await cargar(m, 60, 0));
      valorDe(await confirmar(m, cuentaId));
      const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
      await envios(m).correr({ pedidoId });
      expect(await contar(m, "pedido_cuenta", `cuenta_id = '${cuentaId}'`)).toBe(1);
      expect(await paraResolver(m)).toEqual([false]);
      if (despues === "reemplazar") {
        valorDe(await cargar(m, 61, 1));
      } else {
        valorDe(
          await c.casos.marcarCuentaConProblema(m.e.gerente, {
            proveedorId: m.proveedor,
            cuentaId,
            avisadoPor: "El proveedor",
            detalle: "No reconoce la cuenta",
          }),
        );
      }
      expect(await paraResolver(m), despues).toEqual([true]);
    }

    const { m, factura } = await listo();
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    await envios(m).correr({ pedidoId });
    valorDe(await cargar(m, 62, 0));
    expect(await paraResolver(m)).toEqual([false]);
  });

  it("si cambian el CBU mientras se envía, no sale el número viejo ni uno sin confirmar: ese intento no envía y el reintento dice «CBU pendiente»", async () => {
    const { m, factura } = await listo();
    await conContactos(m);
    valorDe(await confirmar(m, valorDe(await cargar(m, 24, 0)).cuentaId));
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    // La carga del CBU nuevo cae justo después de armar el mail y antes de mandarlo.
    let transacciones = 0;
    const conCambio = envios(m, {
      ejecutar: async (opciones, trabajoDeTx) => {
        transacciones += 1;
        if (transacciones === 2) valorDe(await cargar(m, 25, 1));
        return c.entorno.ejecutar(opciones, trabajoDeTx);
      },
    });
    expect(await conCambio.correr({ pedidoId })).toMatchObject({
      tipo: "ERROR",
      definitivo: false,
    });
    expect(conCambio.correo.enviados()).toHaveLength(0);
    const reintento = envios(m);
    expect(await reintento.correr({ pedidoId })).toEqual({ tipo: "HECHO" });
    const texto = reintento.correo.enviados()[0]?.mensaje.texto ?? "";
    expect(texto).toContain("CBU pendiente");
    expect(texto).not.toContain(cbu(24));
    expect(texto).not.toContain(cbu(25));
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
    expect(dos.map((r) => codigoDe(r)).sort()).toEqual(["PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE", "ok"]);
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
    await conContactos(m);
    valorDe(await confirmar(m, valorDe(await cargar(m, 30, 0)).cuentaId));
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    const { correo, correr } = envios(m);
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

  it("C6: enviar los datos de transferencia dos veces (también a la vez) encola un solo mail, con el mismo asunto; no si ya salieron con el pedido", async () => {
    const { m, factura } = await listo();
    await conContactos(m);
    const { cuentaId } = valorDe(await cargar(m, 80, 0));
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    const { correo, correr } = envios(m);
    await correr({ pedidoId });
    const mandar = () => c.casos.enviarDatosDeTransferencia(m.e.gerente, { pedidoId });
    // Sin confirmar no hay datos que mandar.
    expect(codigoDe(await mandar())).toBe("PEDIDO_DE_PAGO_SIN_DATOS_PENDIENTES");
    valorDe(await confirmar(m, cuentaId));
    const dos = await Promise.all([mandar(), mandar()]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(dos.filter((r) => valorDe(r).yaExistia)).toHaveLength(1);
    expect(await contar(m, "trabajo", "tipo = 'enviar_pedido_de_pago'")).toBe(2);
    await correr({ pedidoId, numeroDeEnvio: 2 });
    await correr({ pedidoId, numeroDeEnvio: 2 });
    const [primero, segundo] = correo.enviados();
    expect(correo.enviados()).toHaveLength(2);
    expect(segundo?.mensaje.asunto).toBe(primero?.mensaje.asunto);
    expect(primero?.mensaje.texto).toContain("CBU pendiente");
    expect(segundo?.mensaje.texto).toContain(`CBU: ${cbu(80)}`);
    // Ya salieron: no se ofrecen de nuevo.
    valorDe(await cargar(m, 81, 1));
    expect(codigoDe(await mandar())).toBe("ok");
    expect(await contar(m, "reenvio_de_pedido")).toBe(1);
  });

  it("0336: marcar por otro medio a la vez que el envío, el reenvío o los datos de transferencia: nunca sale correo de un pedido marcado", async () => {
    const { m, factura } = await listo();
    await conContactos(m);
    const { cuentaId } = valorDe(await cargar(m, 90, 0));
    const armar = async (importe: string) =>
      valorDe(
        await c.casos.enviarPedidoDePago(m.e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          facturas: [{ comprobanteId: await gastoDe(c, m, "1000.00", "1210.00"), importe }],
        }),
      ).pedidos[0]?.pedidoId ?? "";
    const marcar = (pedidoId: string) =>
      c.casos.marcarPedidoPorOtroMedio(m.e.gerente, { pedidoId });
    const fallar = (pedidoId: string, numero: number) =>
      c.dueno.query(
        "insert into envio_de_pedido (empresa_id, pedido_id, numero_de_envio, intento, resultado, motivo) values ($1, $2, $3, $3, 'FALLO_DEFINITIVO', 'prueba')",
        [m.e.empresa, pedidoId, numero],
      );
    const marcas = (pedidoId: string) =>
      contar(m, "envio_por_otro_medio", `pedido_id = '${pedidoId}'`);
    const juntos = async <A, B>(a: () => Promise<A>, b: () => Promise<B>): Promise<[A, B]> => {
      c.armarBarrera(2);
      try {
        return await Promise.all([a(), b()]);
      } finally {
        c.soltarBarrera();
      }
    };

    // Envío: con el primer envío ya fallado del todo, la cola lo entrega otra vez, sola y a la vez que se marca. No sale nada.
    const uno = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    await fallar(uno, 1);
    const primero = envios(m);
    expect((await primero.correr({ pedidoId: uno })).tipo).toBe("HECHO");
    const [marcaUno, trabajo] = await Promise.all([marcar(uno), primero.correr({ pedidoId: uno })]);
    expect(codigoDe(marcaUno)).toBe("ok");
    expect(trabajo.tipo).toBe("HECHO");
    expect(primero.correo.enviados()).toHaveLength(0);

    // Reenvío por rebote: rebotar exige que haya salido, así que la marca no entra ni antes ni después del reenvío.
    const dos = await armar("200.00");
    await envios(m).correr({ pedidoId: dos });
    valorDe(
      await crearIngestaDeRebote({ transacciones: c.entorno })(
        {
          tipo: "OPERATIVO",
          empresaId: comoEmpresaId(m.e.empresa),
          personaId: null,
          marcaDeEntrada: null,
          ahora: new Date(),
        },
        { pedidoId: dos, numeroDeEnvio: 1, destinatarioRebotado: "administracion@hotel.test" },
      ),
    );
    const [marcaDos, reenvio] = await juntos(
      () => marcar(dos),
      () => c.casos.reenviarPedidoDePago(m.e.gerente, { pedidoId: dos, numeroRebotado: 1 }),
    );
    expect(codigoDe(marcaDos)).toBe("PEDIDO_DE_PAGO_INVALIDO");
    expect(codigoDe(reenvio)).toBe("ok");
    expect(await marcas(dos)).toBe(0);

    // Datos de transferencia: el envío de los datos falló del todo, así que se puede volver a pedir O marcar. Entra exactamente uno.
    const tres = await armar("300.00");
    await envios(m).correr({ pedidoId: tres });
    valorDe(await confirmar(m, cuentaId));
    const mandar = () => c.casos.enviarDatosDeTransferencia(m.e.gerente, { pedidoId: tres });
    valorDe(await mandar());
    await fallar(tres, 2);
    const [marcaTres, mandados] = await juntos(() => marcar(tres), mandar);
    expect([marcaTres, mandados].map((r) => codigoDe(r)).sort()).toEqual([
      "PEDIDO_DE_PAGO_INVALIDO",
      "ok",
    ]);
    const despues = envios(m);
    await despues.correr({ pedidoId: tres, numeroDeEnvio: 3 });
    // Si ganó la marca no hay tercer envío ni correo; si ganaron los datos, sale uno solo y sin marca.
    expect(despues.correo.enviados()).toHaveLength((await marcas(tres)) === 1 ? 0 : 1);
  });

  it("C7: cada cambio de una factura pedida se avisa una vez, con el mismo asunto; reintentar un aviso fallido no lo duplica; con respuesta con archivo sale igual y queda la alerta", async () => {
    const { m, factura } = await listo();
    const otra = await gastoDe(c, m, "1000.00", "1210.00");
    const pedidoId =
      valorDe(
        await c.casos.enviarPedidoDePago(m.e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          facturas: [factura, otra].map((comprobanteId) => ({ comprobanteId, importe: "100.00" })),
        }),
      ).pedidos[0]?.pedidoId ?? "";
    const { correo, correr } = envios(m);
    await correr({ pedidoId });
    const repasar = crearRepasoDeFacturasCambiadas({
      transacciones: c.entorno,
      libroDeProveedores: crearLibroDeProveedores(),
    });
    const sistema = () => ({
      tipo: "OPERATIVO" as const,
      empresaId: comoEmpresaId(m.e.empresa),
      personaId: null,
      marcaDeEntrada: null,
      ahora: new Date(),
    });
    expect(valorDe(await repasar(sistema()))).toEqual({ avisos: 0 });
    valorDe(await c.casos.anularGasto(m.e.gerente, { comprobanteId: factura, motivo: "prueba" }));
    const dos = await Promise.all([repasar(sistema()), repasar(sistema())]);
    expect(dos.map((r) => (r.ok ? r.valor.avisos : -1)).sort()).toEqual([0, 1]);
    expect(await contar(m, "aviso_de_cambio")).toBe(1);
    expect(await contar(m, "trabajo", "tipo = 'avisar_cambio_de_factura'")).toBe(1);
    const [fila] = await c.filas<{ id: string }>(
      "select id from aviso_de_cambio where empresa_id = $1",
      [m.e.empresa],
    );
    const avisoId = fila?.id ?? "";

    const correoDelAviso = crearCorreoFalso();
    correoDelAviso.fallarLasProximas(1, { definitivo: true, motivo: "rechazado" });
    const avisar = crearManejadorDeAvisarCambio({
      transacciones: c.entorno,
      correo: correoDelAviso,
      dominioDeRespuestas: "respuestas.hotel.test",
      maximoDeIntentos: 5,
    });
    const trabajo = {
      id: nuevoId(),
      tipo: "avisar_cambio_de_factura",
      empresaId: comoEmpresaId(m.e.empresa),
      datos: { avisoId },
      intentos: 1,
    } as unknown as Parameters<typeof avisar>[0];
    expect(await avisar(trabajo, new Date())).toMatchObject({ tipo: "ERROR", definitivo: true });
    const reintentar = () => c.casos.reintentarAvisoDeCambio(m.e.gerente, { avisoId });
    const reintentos = await Promise.all([reintentar(), reintentar()]);
    expect(reintentos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(await contar(m, "trabajo", "tipo = 'avisar_cambio_de_factura'")).toBe(2);
    expect(await avisar(trabajo, new Date())).toEqual({ tipo: "HECHO" });
    await avisar(trabajo, new Date());
    expect(correoDelAviso.enviados()).toHaveLength(1);
    const mensaje = correoDelAviso.enviados()[0]?.mensaje;
    expect(mensaje?.asunto).toBe(correo.enviados()[0]?.mensaje.asunto);
    expect(mensaje?.texto).toContain("fue anulada.");
    expect(mensaje?.texto).toContain("queda en $ 100,00.");
    expect(mensaje?.html).toContain("font-weight:bold");

    // Con una respuesta que trajo un archivo, el cambio siguiente no sale: queda la alerta.
    await c.filas(
      `with r as (insert into respuesta_de_pedido (empresa_id, pedido_id, mensaje_externo, remitente, estado, recibida_en)
                  values ($1, $2, 'msg-1', 'administracion@hotel.test', 'ASIGNADA', now()) returning id)
       insert into adjunto_de_respuesta (empresa_id, respuesta_id, id_externo, nombre, incrustado, resultado, tipo_de_contenido, tamano_en_bytes, huella_sha256, clave_del_objeto)
       select $1, r.id, 'a-1', 'comprobante.pdf', false, 'GUARDADO', 'application/pdf', 10, repeat('a', 64), 'recibidos/' || $1 || '/' || r.id || '/' || repeat('a', 64) from r`,
      [m.e.empresa, pedidoId],
    );
    valorDe(await c.casos.anularGasto(m.e.gerente, { comprobanteId: otra, motivo: "prueba" }));
    expect(valorDe(await repasar(sistema()))).toEqual({ avisos: 1 });
    // Sale igual, y además queda la alerta.
    expect(await contar(m, "aviso_de_cambio", "con_respuesta")).toBe(1);
    expect(await contar(m, "trabajo", "tipo = 'avisar_cambio_de_factura'")).toBe(3);
    expect(await paraResolver(m)).toEqual([true]);
  });

  it("si la factura se pagó con «Declarar pago» mientras se miraba la pantalla, «Pagar a cuenta» avisa y deja registrar igual", async () => {
    const { m, factura } = await listo();
    valorDe(
      await c.casos.declararPago(m.e.gerente, {
        comprobanteId: factura,
        clave: nuevoId(),
        fechaDePago: "2026-10-11",
        medio: "OTRO",
      }),
    );
    const pagar = (extra: Record<string, unknown> = {}) =>
      c.casos.declararPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "OTRO", importe: "1000.00" }],
        loMasAntiguo: true,
        vistas: [{ comprobanteId: factura, pendiente: "12100.00", pagos: [] }],
        ...extra,
      });
    expect(await pagar()).toMatchObject({
      error: { error: "OTRO_PAGO_REGISTRADO", importe: "12100.00" },
    });
    expect(codigoDe(await pagar({ avisado: "12100.00" }))).toBe("ok");
    // Con «Elegir facturas» también avisa (no el genérico) y, aceptado, queda a favor.
    const elegida = {
      loMasAntiguo: undefined,
      imputaciones: [{ comprobanteId: factura, importe: "1000.00" }],
    };
    expect(await pagar(elegida)).toMatchObject({ error: { error: "OTRO_PAGO_REGISTRADO" } });
    expect(valorDe(await pagar({ ...elegida, avisado: "12100.00" })).excedente).toBe("1000.00");
  });

  it("al pagar una factura pedida hay que contestar si es el del pedido: si no, sale el aviso; si cambió el pedido, se dice; repetir no duplica", async () => {
    const { m, factura } = await listo();
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    await envios(m).correr({ pedidoId });
    const clave = nuevoId();
    const pagar = (delPedido?: { pedidoId: string; esElPago: boolean }, c2 = clave) =>
      c.casos.declararPago(m.e.gerente, {
        comprobanteId: factura,
        clave: c2,
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
        ...(delPedido === undefined ? {} : { delPedido }),
      });
    expect(codigoDe(await pagar())).toBe("PAGO_PIDE_RESPUESTA_DEL_PEDIDO");
    expect(codigoDe(await pagar({ pedidoId: nuevoId(), esElPago: false }))).toBe(
      "PAGO_EL_PEDIDO_CAMBIO",
    );
    const dos = await Promise.all([
      pagar({ pedidoId, esElPago: false }),
      pagar({ pedidoId, esElPago: false }),
    ]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(await contar(m, "respuesta_de_pago_sobre_pedido")).toBe(1);
    const repasar = crearRepasoDeFacturasCambiadas({
      transacciones: c.entorno,
      libroDeProveedores: crearLibroDeProveedores(),
    });
    const sistema = {
      tipo: "OPERATIVO" as const,
      empresaId: comoEmpresaId(m.e.empresa),
      personaId: null,
      marcaDeEntrada: null,
      ahora: new Date(),
    };
    expect(valorDe(await repasar(sistema))).toEqual({ avisos: 1 });
    expect(valorDe(await repasar(sistema))).toEqual({ avisos: 0 });
    expect(await contar(m, "aviso_de_cambio", "tipo = 'PAGADA'")).toBe(1);
  });

  it("si el pago es el del pedido no sale ningún aviso", async () => {
    const { m, factura } = await listo();
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    await envios(m).correr({ pedidoId });
    valorDe(
      await c.casos.declararPago(m.e.gerente, {
        comprobanteId: factura,
        clave: nuevoId(),
        fechaDePago: "2026-10-11",
        medio: "OTRO",
        delPedido: { pedidoId, esElPago: true },
      }),
    );
    const repasar = crearRepasoDeFacturasCambiadas({
      transacciones: c.entorno,
      libroDeProveedores: crearLibroDeProveedores(),
    });
    expect(
      valorDe(
        await repasar({
          tipo: "OPERATIVO",
          empresaId: comoEmpresaId(m.e.empresa),
          personaId: null,
          marcaDeEntrada: null,
          ahora: new Date(),
        }),
      ),
    ).toEqual({ avisos: 0 });
  });

  it("el pago a cuenta también pregunta: sin respuesta no queda nada; «no» avisa una vez con lo que falta; repetir (también a la vez) no duplica", async () => {
    const { m, factura } = await listo();
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    await envios(m).correr({ pedidoId });
    const clave = nuevoId();
    const pagar = (esElPago?: boolean, pedido = pedidoId) =>
      c.casos.declararPagoACuenta(m.e.gerente, {
        clave,
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "TRANSFERENCIA", importe: "12050.00" }],
        imputaciones: [{ comprobanteId: factura, importe: "12050.00" }],
        ...(esElPago === undefined ? {} : { delPedido: [{ pedidoId: pedido, esElPago }] }),
      });
    expect(codigoDe(await pagar())).toBe("PAGO_PIDE_RESPUESTA_DEL_PEDIDO");
    expect(codigoDe(await pagar(false, nuevoId()))).toBe("PAGO_EL_PEDIDO_CAMBIO");
    expect(await contar(m, "pago_a_proveedor")).toBe(0);
    const dos = await Promise.all([pagar(false), pagar(false)]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(await contar(m, "pago_a_proveedor")).toBe(1);
    expect(await contar(m, "respuesta_de_pago_a_cuenta_sobre_pedido")).toBe(1);
    const repasar = crearRepasoDeFacturasCambiadas({
      transacciones: c.entorno,
      libroDeProveedores: crearLibroDeProveedores(),
    });
    const sistema = {
      tipo: "OPERATIVO" as const,
      empresaId: comoEmpresaId(m.e.empresa),
      personaId: null,
      marcaDeEntrada: null,
      ahora: new Date(),
    };
    expect(valorDe(await repasar(sistema))).toEqual({ avisos: 1 });
    expect(valorDe(await repasar(sistema))).toEqual({ avisos: 0 });
    expect(await contar(m, "aviso_de_cambio", "tipo = 'PAGADA_PARCIAL' AND nuevo = 50")).toBe(1);
    // El renglón, palabra por palabra (dueño, 25/12 noche).
    expect(
      lineaDelCambio({
        tipo: "PAGADA_PARCIAL",
        numeroDeFactura: "0005-00001187",
        importe: "100.00",
        nuevo: "50.00",
      }),
    ).toBe(
      "Cambió el monto de la factura 0005-00001187: ahora hay que pagar $ 50,00, no $ 100,00, porque ya se pagó una parte por otro medio.",
    );
  });

  it("pago a cuenta: «no» por el total avisa que ya se pagó; «sí» por una parte no avisa; anular el pedido a la vez no deja el pago a medias", async () => {
    const preparar = async () => {
      const { m, factura } = await listo();
      const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
      await envios(m).correr({ pedidoId });
      const pagar = (importe: string, esElPago: boolean) =>
        c.casos.declararPagoACuenta(m.e.gerente, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          fechaDePago: "2026-10-11",
          medios: [{ medio: "OTRO", importe }],
          imputaciones: [{ comprobanteId: factura, importe }],
          delPedido: [{ pedidoId, esElPago }],
        });
      return { m, pedidoId, pagar };
    };
    const repasar = crearRepasoDeFacturasCambiadas({
      transacciones: c.entorno,
      libroDeProveedores: crearLibroDeProveedores(),
    });
    const sistema = (m: MundoDePagos) => ({
      tipo: "OPERATIVO" as const,
      empresaId: comoEmpresaId(m.e.empresa),
      personaId: null,
      marcaDeEntrada: null,
      ahora: new Date(),
    });
    const total = await preparar();
    expect(codigoDe(await total.pagar("12100.00", false))).toBe("ok");
    expect(valorDe(await repasar(sistema(total.m)))).toEqual({ avisos: 1 });
    expect(await contar(total.m, "aviso_de_cambio", "tipo = 'PAGADA'")).toBe(1);
    const parte = await preparar();
    expect(codigoDe(await parte.pagar("12050.00", true))).toBe("ok");
    expect(valorDe(await repasar(sistema(parte.m)))).toEqual({ avisos: 0 });
    // «No», pero lo que queda (12050) es más que lo pedido (100): no cambia lo que hay que pagar y no sale aviso.
    const sinCambio = await preparar();
    expect(codigoDe(await sinCambio.pagar("50.00", false))).toBe("ok");
    expect(valorDe(await repasar(sistema(sinCambio.m)))).toEqual({ avisos: 0 });
    const carrera = await preparar();
    const [anulado, pagado] = await Promise.all([
      c.casos.anularPedidoDePago(carrera.m.e.gerente, {
        pedidoId: carrera.pedidoId,
        motivo: "prueba",
      }),
      carrera.pagar("100.00", true),
    ]);
    expect(codigoDe(anulado)).toBe("ok");
    // O entró antes de la anulación, o no se registró nada.
    const pagos = await contar(carrera.m, "pago_a_proveedor");
    expect([codigoDe(pagado), pagos]).toEqual(
      pagos === 1 ? ["ok", 1] : ["PAGO_EL_PEDIDO_CAMBIO", 0],
    );
  });

  it("el pago a cuenta que es el del pedido, o que no toca facturas pedidas, no avisa ni pide respuesta", async () => {
    const { m, factura } = await listo();
    const suelta = await gastoDe(c, m, "1000.00", "1210.00");
    const pedidoId = valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
    await envios(m).correr({ pedidoId });
    const pagar = (comprobanteId: string, importe: string, delPedido?: boolean) =>
      c.casos.declararPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "OTRO", importe }],
        imputaciones: [{ comprobanteId, importe }],
        ...(delPedido === undefined ? {} : { delPedido: [{ pedidoId, esElPago: delPedido }] }),
      });
    expect(codigoDe(await pagar(suelta, "1210.00"))).toBe("ok");
    expect(codigoDe(await pagar(factura, "12100.00", true))).toBe("ok");
    const repasar = crearRepasoDeFacturasCambiadas({
      transacciones: c.entorno,
      libroDeProveedores: crearLibroDeProveedores(),
    });
    expect(
      valorDe(
        await repasar({
          tipo: "OPERATIVO",
          empresaId: comoEmpresaId(m.e.empresa),
          personaId: null,
          marcaDeEntrada: null,
          ahora: new Date(),
        }),
      ),
    ).toEqual({ avisos: 0 });
  });

  it("si otro pago de la factura entró mientras se miraba la pantalla, avisa con su importe y deja registrar igual; el mismo envío dos veces no avisa", async () => {
    const { m, factura } = await listo();
    const vistas = [{ comprobanteId: factura, pendiente: "12100.00", pagos: [] as string[] }];
    const pagar = (clave: string, extra: Record<string, unknown> = {}, modo?: "ANTIGUA") =>
      c.casos.declararPagoACuenta(m.e.gerente, {
        clave,
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "OTRO", importe: "1000.00" }],
        ...(modo === "ANTIGUA"
          ? { loMasAntiguo: true }
          : { imputaciones: [{ comprobanteId: factura, importe: "1000.00" }] }),
        vistas,
        ...extra,
      });
    // El doble clic: la misma clave dos veces a la vez es un solo pago y ningún aviso.
    const clave = nuevoId();
    const gemelos = await Promise.all([pagar(clave), pagar(clave)]);
    expect(gemelos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(await contar(m, "pago_a_proveedor")).toBe(1);
    // Otra pestaña que sigue mostrando lo de antes: no registra y dice cuánto fue el otro pago.
    const otra = await pagar(nuevoId());
    expect(otra).toMatchObject({
      ok: false,
      error: { error: "OTRO_PAGO_REGISTRADO", importe: "1000.00" },
    });
    expect(await pagar(nuevoId(), {}, "ANTIGUA")).toMatchObject({
      error: { error: "OTRO_PAGO_REGISTRADO" },
    });
    expect(await contar(m, "pago_a_proveedor")).toBe(1);
    // Aceptado el aviso, si entra otro pago más antes del segundo «Guardar», se avisa de nuevo con el importe al día.
    expect(codigoDe(await pagar(nuevoId(), { avisado: "1000.00" }))).toBe("ok");
    expect(await pagar(nuevoId(), { avisado: "1000.00" })).toMatchObject({
      error: { error: "OTRO_PAGO_REGISTRADO", importe: "2000.00" },
    });
    expect(await contar(m, "pago_a_proveedor")).toBe(2);
    expect(
      codigoDe(
        await pagar(nuevoId(), { vistas: [{ comprobanteId: "x", pendiente: "1", pagos: [] }] }),
      ),
    ).toBe("IDENTIFICADOR_INVALIDO");
  });

  it("dos pestañas a la vez pagando la misma factura: entra una sola y la otra recibe el aviso", async () => {
    const { m, factura } = await listo();
    const pagar = () =>
      c.casos.declararPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        fechaDePago: "2026-10-11",
        medios: [{ medio: "OTRO", importe: "12100.00" }],
        imputaciones: [{ comprobanteId: factura, importe: "12100.00" }],
        vistas: [{ comprobanteId: factura, pendiente: "12100.00", pagos: [] }],
      });
    const dos = await Promise.all([pagar(), pagar()]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect(dos.find((r) => !r.ok)).toMatchObject({ error: { error: "OTRO_PAGO_REGISTRADO" } });
    expect(await contar(m, "pago_a_proveedor")).toBe(1);
  });

  it("un pago por transferencia guarda con qué cuenta se hizo", async () => {
    const { m, factura } = await listo();
    await conContactos(m);
    valorDe(await confirmar(m, valorDe(await cargar(m, 40, 0)).cuentaId));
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

  /** La reversión de 0281 frena con una sola fila en cualquiera de las tablas que borra, aunque no haya ninguna cuenta. */
  it("con un aviso y una respuesta de pago registrados frena (55000) y no cambia nada", async () => {
    // El montaje ya trae su base propia: la reversión se corre ahí, con su dueño.
    const c = await montarCompras(base as NonNullable<typeof base>);
    const { dueno } = c;
    try {
      const m = await armarMundo(c);
      valorDe(
        await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
          direccion: "administracion@hotel.test",
        }),
      );
      const factura = await gastoDe(c, m, "10000.00", "12100.00");
      const pedido = valorDe(
        await c.casos.enviarPedidoDePago(m.e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          facturas: [{ comprobanteId: factura, importe: "100.00" }],
        }),
      ).pedidos[0];
      // El pedido tiene que haber salido: el repaso mira solo pedidos enviados.
      const enviar = crearManejadorDeEnviarPedidoDePago({
        transacciones: c.entorno,
        correo: crearCorreoFalso(),
        libroDeProveedores: crearLibroDeProveedores(),
        almacen: c.almacen,
        dominioDeRespuestas: "respuestas.hotel.test",
        maximoDeIntentos: 5,
      });
      await enviar(
        {
          id: nuevoId(),
          tipo: "enviar_pedido_de_pago",
          empresaId: comoEmpresaId(m.e.empresa),
          datos: { pedidoId: pedido?.pedidoId ?? "" },
          intentos: 1,
        },
        new Date(),
      );
      expect(
        codigoDe(
          await c.casos.declararPago(m.e.gerente, {
            comprobanteId: factura,
            clave: nuevoId(),
            fechaDePago: "2026-10-11",
            medio: "OTRO",
            delPedido: { pedidoId: pedido?.pedidoId ?? "", esElPago: false },
          }),
        ),
      ).toBe("ok");
      const repasar = crearRepasoDeFacturasCambiadas({
        transacciones: c.entorno,
        libroDeProveedores: crearLibroDeProveedores(),
      });
      valorDe(
        await repasar({
          tipo: "OPERATIVO",
          empresaId: comoEmpresaId(m.e.empresa),
          personaId: null,
          marcaDeEntrada: null,
          ahora: new Date(),
        }),
      );
      const foto = async () =>
        (
          await dueno.query<Record<string, string>>(
            `select (select count(*) from aviso_de_cambio) as avisos,
                    (select count(*) from respuesta_de_pago_sobre_pedido) as respuestas,
                    (select count(*) from cuenta_bancaria_del_proveedor) as cuentas,
                    (select count(*) from migracion where nombre like '0281%') as registrada`,
          )
        ).rows[0];
      const antes = await foto();
      expect(antes).toEqual({ avisos: "1", respuestas: "1", cuentas: "0", registrada: "1" });
      const reversion = await readFile(
        join(
          import.meta.dirname,
          "../../migraciones/reversiones/0281_revertir_cuenta_bancaria_y_rebotes.sql",
        ),
        "utf8",
      );
      const fallo = await dueno.query(reversion).then(
        () => null,
        (error: unknown) => error as { code?: string; message?: string },
      );
      expect(fallo?.code).toBe("55000");
      expect(fallo?.message).toContain("no se revierte sin decisión del dueño");
      expect(await foto()).toEqual(antes);
    } finally {
      await c.cerrar();
    }
  });

  /** Dueño, 26/12/2026, 3e: «Si hay facturas o pagos pendientes, no se anonimiza». El saldo neto no alcanza: una factura impaga y un anticipo sin aplicar del mismo monto dan cero. */
  describe("anonimizar un proveedor", () => {
    const anonimizar = (m: MundoDePagos) =>
      c.clientes.anonimizarParte(m.e.gerente, {
        parteId: m.proveedor,
        motivo: "PEDIDO_DEL_TITULAR",
      });
    const anticipo = async (
      m: MundoDePagos,
      importe: string,
      extra: Record<string, unknown> = {},
    ): Promise<string> =>
      valorDe(
        await c.casos.registrarAnticipoAProveedor(m.e.gerente, {
          clave: nuevoId(),
          proveedorId: m.proveedor,
          fechaDePago: "2026-10-11",
          medios: [{ medio: "TRANSFERENCIA", importe }],
          ...extra,
        }),
      ).pagoId;
    const impedimentos = async (m: MundoDePagos) => {
      const r = await anonimizar(m);
      return r.ok ? null : (r.error as { impedimentos?: unknown }).impedimentos;
    };

    it("una factura impaga y un anticipo sin aplicar del mismo monto dan saldo cero y aun así impiden; aplicado el anticipo, anonimiza", async () => {
      const m = await armarMundo(c);
      const factura = await gastoDe(c, m, "10000.00", "12100.00");
      const pagoId = await anticipo(m, "12100.00", { sucursalIds: [m.e.sucursal] });
      expect(await impedimentos(m)).toEqual([
        { modulo: "saldos_de_partes", motivo: "OPERACIONES_PENDIENTES" },
      ]);
      valorDe(
        await c.casos.aplicarAnticipoAFactura(m.e.gerente, {
          clave: nuevoId(),
          pagoId,
          comprobanteId: factura,
          importe: "12100.00",
        }),
      );
      expect(valorDe(await anonimizar(m))).toEqual({ yaEstabaAnonimizada: false });
      expect(valorDe(await anonimizar(m))).toEqual({ yaEstabaAnonimizada: true });
    });

    it("dos ajustes de saldo que se compensan no son facturas ni pagos pendientes", async () => {
      const m = await armarMundo(c);
      for (const direccion of ["DEBEMOS_MAS", "DEBEMOS_MENOS"]) {
        valorDe(
          await c.casos.ajustarSaldoDeProveedor(m.e.gerente, {
            clave: nuevoId(),
            proveedorId: m.proveedor,
            direccion: direccion as never,
            importe: "500.00",
            motivo: "Prueba",
          }),
        );
      }
      expect(valorDe(await anonimizar(m))).toEqual({ yaEstabaAnonimizada: false });
    });

    /** Un proveedor con correo en la ficha y un CBU cargado, sin nada pendiente. */
    const conCuenta = async () => {
      const m = await armarMundo(c);
      await c.filas("update parte set email = $2 where id = $1", [
        m.proveedor,
        "ventas@proveedor.test",
      ]);
      const { cuentaId } = valorDe(
        await c.casos.cargarCuentaBancaria(m.e.gerente, {
          proveedorId: m.proveedor,
          versionVista: 0,
          titular: "Proveedor de Prueba SA",
          cuitDelTitular: "30-50000000-3",
          banco: "Banco de Prueba",
          cbu: cbu(90),
        }),
      );
      return { m, cuentaId };
    };
    const confirmar = (m: MundoDePagos, cuentaId: string) =>
      c.casos.confirmarCuentaBancaria(m.e.gerente, {
        proveedorId: m.proveedor,
        cuentaId,
        medio: "EMAIL",
        contacto: "ventas@proveedor.test",
        como: "TELEFONO",
        atendio: "Marta",
        habladoEl: "2026-10-01",
        origenDelContacto: "FACTURA",
      });
    const confirmacionPorSql = (m: MundoDePagos, cuentaId: string) =>
      c.filas(
        `insert into confirmacion_de_cuenta (empresa_id, cuenta_id, medio, contacto, como, atendio, hablado_el, confirmado_por)
       select empresa_id, id, 'EMAIL', 'a@b.test', 'TELEFONO', 'Marta', '2026-10-01', cargado_por from cuenta_bancaria_del_proveedor where id = $1 and empresa_id = $2`,
        [cuentaId, m.e.empresa],
      );

    it("0284: anonimizado el proveedor, la base rechaza cargar, confirmar y marcar; el CBU cargado se conserva y el de otra empresa sigue operando", async () => {
      const { m, cuentaId } = await conCuenta();
      const otro = await conCuenta();
      valorDe(await anonimizar(m));
      const rechazo = { constraint: "cuenta_parte_anonimizada" };
      await expect(confirmacionPorSql(m, cuentaId)).rejects.toMatchObject(rechazo);
      await expect(
        c.filas(
          `insert into problema_de_cuenta (empresa_id, cuenta_id, avisado_por, detalle, registrado_por)
         select empresa_id, id, 'Juan', 'No anda', cargado_por from cuenta_bancaria_del_proveedor where id = $1`,
          [cuentaId],
        ),
      ).rejects.toMatchObject(rechazo);
      await expect(
        c.filas(
          `insert into cuenta_bancaria_del_proveedor (empresa_id, proveedor_id, version, titular, cuit_titular, banco, cbu, cargado_por)
         select empresa_id, proveedor_id, 2, titular, cuit_titular, banco, cbu, cargado_por from cuenta_bancaria_del_proveedor where id = $1`,
          [cuentaId],
        ),
      ).rejects.toMatchObject(rechazo);
      expect(codigoDe(await confirmar(m, cuentaId))).toBe("PROVEEDOR_NO_ENCONTRADO");
      expect(
        await c.filas("select 1 from cuenta_bancaria_del_proveedor where proveedor_id = $1", [
          m.proveedor,
        ]),
      ).toHaveLength(1);
      expect(codigoDe(await confirmar(otro.m, otro.cuentaId))).toBe("ok");
    });

    const confirmacionesDe = (cuentaId: string) =>
      c.filas("select 1 from confirmacion_de_cuenta where cuenta_id = $1", [cuentaId]);

    // No se comparan `confirmado_en` con `anonimizada_en`: las dos son la hora en que EMPEZÓ cada transacción, no la del commit, y una confirmación válida (entra antes) puede llevar la marca más nueva.
    it("anonimizar y confirmar a la vez: o entra la confirmación antes, o se rechaza; la confirmación existe solo si salió bien", async () => {
      for (let ronda = 0; ronda < 4; ronda += 1) {
        const { m, cuentaId } = await conCuenta();
        const [baja, alta] = await Promise.all([anonimizar(m), confirmar(m, cuentaId)]);
        expect(baja.ok).toBe(true);
        expect(["ok", "PROVEEDOR_NO_ENCONTRADO"]).toContain(codigoDe(alta));
        expect(await confirmacionesDe(cuentaId)).toHaveLength(alta.ok ? 1 : 0);
      }
    });

    it("con la anonimización sin confirmar todavía, confirmar ESPERA y después se rechaza: no queda ninguna confirmación", async () => {
      const { m, cuentaId } = await conCuenta();
      const esperando = async (cuantas: number) => {
        await vi.waitFor(
          async () => {
            const bloqueadas = await c.contar(
              "select count(*) as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
              [],
            );
            expect(bloqueadas).toBeGreaterThanOrEqual(cuantas);
          },
          { timeout: 30_000, interval: 20 },
        );
      };
      // Frena la anonimización DESPUÉS de vaciar la ficha y antes de su commit: la otra conexión le niega la cola de trabajos, que es lo que escribe a continuación.
      const freno = new pg.Client({ connectionString: c.propia.base.dueno });
      await freno.connect();
      try {
        await freno.query("begin");
        await freno.query("lock table trabajo in exclusive mode");
        const baja = anonimizar(m);
        await esperando(1);
        const alta = confirmar(m, cuentaId);
        await esperando(2);
        await freno.query("commit");
        expect((await baja).ok).toBe(true);
        expect(codigoDe(await alta)).toBe("PROVEEDOR_NO_ENCONTRADO");
        expect(await confirmacionesDe(cuentaId)).toEqual([]);
      } finally {
        await freno.end();
      }
    });

    it("0284: la reversión saca la regla sin tocar datos, se puede repetir y volver a aplicar", async () => {
      const leer = (...partes: string[]) =>
        readFile(new URL(`../../migraciones/${partes.join("/")}`, import.meta.url), "utf8");
      const disparadores = () =>
        c.contar(
          "select count(*) as n from pg_trigger where tgname like '\\_0\\_parte\\_anonimizada\\_%' and tgfoid = 'cuenta_de_parte_anonimizada_rechaza_alta'::regproc",
          [],
        );
      expect(await disparadores()).toBe(3);
      const reversion = await leer("reversiones", "0284_revertir_cuenta_de_parte_anonimizada.sql");
      await c.filas(reversion);
      await c.filas(reversion);
      expect(
        await c.filas(
          "select 1 from pg_proc where proname = 'cuenta_de_parte_anonimizada_rechaza_alta'",
        ),
      ).toEqual([]);
      await c.filas(await leer("0284_cuenta_de_parte_anonimizada.sql"));
      expect(await disparadores()).toBe(3);
    });

    it("el CBU conservado no sale en un pedido nuevo, ni anulando después el pago de una factura vieja", async () => {
      const { m } = await conCuenta();
      valorDe(
        await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
          direccion: "administracion@hotel.test",
        }),
      );
      const factura = await gastoDe(c, m, "10000.00", "12100.00");
      const pago = valorDe(
        await c.casos.declararPago(m.e.gerente, {
          clave: nuevoId(),
          comprobanteId: factura,
          fechaDePago: "2026-10-11",
          medio: "TRANSFERENCIA",
        }),
      );
      valorDe(await anonimizar(m));
      const pedir = () =>
        c.casos.enviarPedidoDePago(m.e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          facturas: [{ comprobanteId: factura, importe: "100.00" }],
        });
      expect(codigoDe(await pedir())).toBe("PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE");
      // El libro no admite asientos de una parte anonimizada: el pago no se anula y la factura no vuelve a quedar pendiente.
      const anulado = await c.casos.anularPago(m.e.gerente, {
        pagoId: (pago as { pagoId: string }).pagoId,
        motivo: "Prueba",
      });
      expect(anulado.ok).toBe(false);
      expect(codigoDe(await pedir())).toBe("PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE");
      expect(
        await c.filas("select 1 from pedido_de_pago where empresa_id = $1", [m.e.empresa]),
      ).toEqual([]);
    });
  });
});
