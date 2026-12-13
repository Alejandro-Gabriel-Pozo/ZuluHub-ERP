import { describe, expect, it } from "vitest";
import { err, ok } from "../primitivas/resultado/resultado";
import { clientesParaLaReserva } from "./reserva-modificar-web";

/**
 * Los clientes de «Vincular cliente» (DEC-RES-049): la lista sale de la búsqueda de Clientes con el rol cliente (también las desactivadas, para nombrar una ya vinculada), y es una AYUDA: sin el permiso
 * de Clientes o ante cualquier fallo, `null` (la ficha se ve igual y no ofrece vincular). Lo que pasa con la base real lo cubre `test/integracion/reserva-modificar-web.test.ts`.
 */
const PARTE = {
  id: "11111111-1111-4111-8111-111111111111",
  naturaleza: "JURIDICA" as const,
  nombre: "Agencia Patagonia Tur SRL",
  documento: null,
  email: "agencia@correo.com",
  telefono: null,
  roles: ["CUSTOMER" as const],
  activa: true,
};

describe("clientesParaLaReserva", () => {
  const contexto = {} as Parameters<typeof clientesParaLaReserva>[1];
  const registrados: string[] = [];
  const respuesta = {
    registrar: (d: string) => registrados.push(d),
    azar: () => new Uint8Array(4),
  };

  it("pide los de rol cliente, con las desactivadas y una página; de cada uno sale solo el id, el nombre y si está activo", async () => {
    const pedidos: unknown[] = [];
    const r = await clientesParaLaReserva(
      {
        consultas: () => ({
          buscarPartes: (_c, entrada) => {
            pedidos.push(entrada);
            return Promise.resolve(
              ok({ partes: [PARTE, { ...PARTE, id: "b", activa: false }], siguiente: null }),
            );
          },
        }),
        respuesta,
      },
      contexto,
    );
    expect(pedidos).toEqual([{ rol: "CUSTOMER", incluirDesactivadas: true, limite: 100 }]);
    expect(r).toEqual([
      { id: PARTE.id, nombre: PARTE.nombre, activo: true },
      { id: "b", nombre: PARTE.nombre, activo: false },
    ]);
  });

  it("sin permiso (el motivo del guard) o ante una excepción, `null`: nunca bloquea la ficha", async () => {
    const sinPermiso = await clientesParaLaReserva(
      {
        consultas: () => ({
          buscarPartes: () => Promise.resolve(err("SIN_PERMISO" as const)),
        }),
        respuesta,
      },
      contexto,
    );
    expect(sinPermiso).toBeNull();
    const cae = await clientesParaLaReserva(
      {
        consultas: () => ({ buscarPartes: () => Promise.reject(new Error("la base cayó")) }),
        respuesta,
      },
      contexto,
    );
    expect(cae).toBeNull();
  });
});
