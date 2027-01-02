import { describe, expect, it } from "vitest";
import {
  armarElConsejo,
  type ConsejoDelGrupo,
} from "../../apps/web/ui/plantillas/reservas/modelo-del-consejo";
import { textosDelConsejo } from "../../apps/web/ui/plantillas/reservas/modelo-de-cargar-reserva";
import { ponerDe } from "../../apps/web/ui/plantillas/reservas/modelo-del-precio";
import type { Tarjeta } from "../../apps/web/ui/plantillas/reservas/tarjetas-de-cargar-reserva";

const textos = textosDelConsejo();
const tarjeta = (cambios: Partial<Tarjeta> = {}): Tarjeta => ({
  clave: 1,
  habitacionId: "d1",
  entrada: "2027-01-10",
  salida: "2027-01-12",
  armadoId: "doble",
  camaId: "",
  adultos: "3",
  menores: "0",
  ...cambios,
});
const habitacion = (id: string, plazas: number) => ({
  id,
  etiqueta: id,
  productos: [{ id: `armado-${id}`, etiqueta: id, plazas, camas: [] }],
});
const habitaciones = [habitacion("d1", 2), habitacion("t1", 3), habitacion("s1", 5)];
const tipo = (
  nombre: string,
  plazas: number,
  habitacionesLibres: readonly string[],
  habitacionesNecesarias: number | null,
) => ({
  tipoId: nombre,
  nombre,
  maximoAdultos: plazas,
  maximoMenores: 1,
  plazas,
  habitacionesLibres,
  habitacionesNecesarias,
});
const consejo = (tipos: ConsejoDelGrupo["tipos"]): ConsejoDelGrupo => ({
  exceso: { nombre: "Doble", maximoAdultos: 2, maximoMenores: 1, plazas: 2 },
  tipos,
});
const armar = (c: ConsejoDelGrupo | null, t = tarjeta(), otras: readonly Tarjeta[] = []) =>
  armarElConsejo(c, t, otras, habitaciones, textos);

const AVISO =
  "Doble admite hasta 2 adultos · 1 menor · 2 plazas en total. Podés guardar igual, elegir otra habitación o agregar otra.";

describe("el consejo de una tarjeta", () => {
  it("sin dato o sin exceso no dice nada", () => {
    expect(armar(null)).toBeNull();
    expect(armar({ exceso: null, tipos: [tipo("Triple", 3, ["t1"], 1)] })).toBeNull();
  });

  it("avisa, recomienda el primero elegible con su producto y deja los demás aparte", () => {
    const vista = armar(consejo([tipo("Triple", 3, ["t1"], 1), tipo("Suite", 5, ["s1"], 1)]));
    expect(vista?.mensaje).toBe(AVISO);
    expect(vista?.recomendado).toMatchObject({
      nombre: "Triple",
      habitacionId: "t1",
      armadoId: "armado-t1",
    });
    expect(vista?.otros.map((o) => o.nombre)).toEqual(["Suite"]);
  });

  it("no ofrece la habitación de otra tarjeta en las mismas noches, sí en otras", () => {
    const tipos = consejo([tipo("Triple", 3, ["t1"], 1)]);
    const otra = tarjeta({ clave: 2, habitacionId: "t1" });
    expect(armar(tipos, tarjeta(), [otra])?.recomendado).toBeNull();
    const despues = { ...otra, entrada: "2027-01-12", salida: "2027-01-14" };
    expect(armar(tipos, tarjeta(), [despues])?.recomendado?.habitacionId).toBe("t1");
  });

  it("no recomienda un tipo cuyo producto no alcanza", () => {
    const vista = armar(consejo([tipo("Doble grande", 4, ["d1"], 1)]));
    expect(vista).toEqual({ mensaje: AVISO, recomendado: null, otros: [] });
  });

  it("si ninguna sola alcanza dice cuántas hacen falta, en un solo mensaje", () => {
    const vista = armar(consejo([tipo("Doble", 2, ["d1", "t1"], 2)]), tarjeta({ adultos: "4" }));
    expect(vista).toEqual({
      mensaje:
        "Ninguna habitación sola alcanza. Necesitás 2 de Doble: agregá habitaciones y repartí el grupo.",
      recomendado: null,
      otros: [],
    });
  });

  it("si mezclando tipos alcanza no dice que no hay lugar (7 adultos: una de 6 más una doble)", () => {
    const tipos = consejo([
      tipo("Familiar", 6, ["s1"], null),
      tipo("Doble", 2, ["d1", "t1"], null),
    ]);
    expect(armar(tipos, tarjeta({ adultos: "7" }))?.mensaje).toBe(textos.repartir);
    expect(armar(tipos, tarjeta({ adultos: "11" }))?.mensaje).toBe(textos.noAlcanzan);
    // La que está en otra tarjeta no cuenta.
    const otra = tarjeta({ clave: 2, habitacionId: "s1" });
    expect(armar(tipos, tarjeta({ adultos: "7" }), [otra])?.mensaje).toBe(textos.noAlcanzan);
  });

  it("no cuenta habitaciones que quedarían sin un adulto", () => {
    const tipos = consejo([tipo("Doble", 2, ["d1", "t1", "s1"], null)]);
    expect(armar(tipos, tarjeta({ adultos: "1", menores: "3" }))?.mensaje).toBe(textos.noAlcanzan);
  });

  it("si las libres no alcanzan lo dice; sin habitaciones libres queda solo el aviso", () => {
    expect(armar(consejo([tipo("Doble", 2, ["d1"], null)]))?.mensaje).toBe(textos.noAlcanzan);
    expect(armar(consejo([]))?.mensaje).toBe(AVISO);
    expect(armar(consejo(null))?.mensaje).toBe(AVISO);
  });
});

describe("los avisos de precio", () => {
  const precio = (total: string | null) => ({
    noches: [{ noche: "2027-01-10", total, regalable: false, conceptos: [] }],
    total,
  });
  const opciones = {
    faltaParaLasTarifas: null,
    tarifas: [],
    hayConcepto: true,
    sinPrecioParaAdultos: 3,
  };

  it("sin permiso de escribir el precio dice que no hay tarifa para esa cantidad y a quién pedírselo", () => {
    expect(ponerDe({ ...precio(null), opciones }, 1, false, false, {})).toEqual({
      tipo: "AVISO",
      aviso:
        "No hay precio de tarifa para 3 adultos. No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «Ajustar el precio pactado».",
    });
  });

  it("con el permiso deja escribirlo a mano y lo dice", () => {
    const puesto = ponerDe({ ...precio(null), opciones }, 1, true, false, {});
    expect(puesto).toMatchObject({
      tipo: "VENTANA",
      nota: "No hay precio de tarifa para 3 adultos. También podés escribir el precio a mano.",
    });
  });
});
