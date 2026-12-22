# Detalle de las reglas y límites de sus chequeos

Movido literal desde CLAUDE.md el 22/12/2026. Por ahora el texto también sigue en CLAUDE.md, que es el que manda.

## Todo nace cerrado: chequeo, deuda y eximidos

- **Todo nace cerrado (denegar por defecto).** Nada se habilita sin declararlo, autorizarlo y dejar rastro; ante un error o una duda el
  sistema cierra (fail closed). Las capacidades son opt-in, con el mínimo privilegio y lista blanca: solo pasa lo declarado. Ejemplos: un
  módulo «en desarrollo» no da permisos a nadie; sin sucursal elegida nunca se asume «todas»; la barra que no puede leer permisos no
  muestra la entrada. La validación de un dato declara lo que se PERMITE (conjunto, largo, forma), nunca lo que se prohíbe: lo que nadie pensó en
  prohibir pasa (caso real: `/\p{Cc}/u` en `datos-fiscales.ts` solo rechaza controles y deja pasar invisibles y `<>`). Chequeo:
  `test/arquitectura/lista-de-permitidos.test.ts`, con una violación inyectada por cada forma (`lista-de-permitidos-evasiones.test.ts` y
  `reglas.test.ts`); lo existente es deuda con vencimiento (`validacion-de-datos--*` en `arquitectura/deuda/registro.json`) y presupuesto por
  archivo que solo baja (`arquitectura/deuda/validacion-de-datos.json`). Lo que no puede analizar cuenta (fail-closed). Límites que NO ve: la lista completa, con el ejemplo que pasa
  de cada uno, vive UNA vez, en el encabezado de `test/arquitectura/lista-de-permitidos-apoyo.ts` (es una alarma para errores honestos, no un
  límite de seguridad; lo que ahí figura como límite es deuda a anotar si aparece en el código). No mira las pruebas (`*.test.*`, `test/`): usan estas expresiones como ejemplo. Los formatos de máquinas de terceros
  (`set-cookie.ts`, `saneamiento.ts` de ARCA) están eximidos con lista exacta y cuenta exacta en la prueba (dueño, 2026-11-06, pregunta directa al orquestador; constancia en
  `11-especificaciones/decisiones-del-dueno-2026-11.md` del repo de docs; un archivo nuevo en esa categoría requiere aprobación del dueño).

## Alcanzabilidad de pantallas

- **Alcanzabilidad de pantallas (dueño, 27/11/2026, reglas de pantallas, regla a).** Toda página de `apps/web` y `apps/plataforma` tiene una fila de menú o un enlace (`href`, `redirect` de otra página, ruta armada por un helper) desde otro archivo, o figura en
  `arquitectura/pantallas/alcanzabilidad.json` como `entrada` (se llega desde afuera, con motivo) o `huerfana` (deuda con motivo y `vence` ≤ 90 días, cuenta máxima fija en la prueba que solo baja). Una ruta declarada en una constante que nadie usa, y `revalidatePath`, no son un enlace.
  Una página nueva sin acceso, una huérfana que ya tiene acceso o ya no existe, y una vencida fallan. Previene: pantallas terminadas a las que nadie llega (27/11/2026: cuentas de fotos de la carta en línea). Chequeo: `test/arquitectura/alcanzabilidad.test.ts`, con una violación inyectada por caso.
  No ve: que el enlace esté visible para quien tiene permiso, ni enlaces armados con partes calculadas.

## Ficha obligatoria por página

- **Ficha obligatoria por página (dueño, fila 174; reglas de pantallas, regla c).** Toda página de `apps/web` y `apps/plataforma` figura en los `archivos` de una ficha (`FICHA_DE_…` de `src/capacidades/pantallas/ficha-de-*.ts`), o en
  `arquitectura/pantallas/paginas-sin-ficha.json` como pendiente (`vence` ≤ 90 días, cuenta máxima fija en la prueba que solo baja). Una página nueva sin ficha, una pendiente que ya tiene ficha y una vencida fallan.
  Previene: pantallas sin ficha, que ninguna regla mide (30/11/2026: 71 de 152 páginas). Chequeo: `test/arquitectura/ficha-obligatoria.test.ts`, con una violación inyectada por caso. No ve: que la ficha sea completa (la prueba de cada ficha en `test/web/`);
  P1 a P4 de `declaracion-de-pantallas` siguen sin exigirse porque las fichas reales no tienen la forma de `FichaDePantalla` (hallazgo aparte).

## Un recorrido por pantalla con funciones

- **Un recorrido por pantalla con funciones (dueño, 27/11/2026, reglas de pantallas, regla d: «hecho»).** Toda página a la que apunta una función `CON_PANTALLA` de `arquitectura/pantallas/funciones.json` la visita un recorrido real
  (`test/recorrido/*.recorrido.ts`), o está en `arquitectura/pantallas/paginas-sin-recorrido.json` (`vence` ≤ 90 días, cuenta máxima fija en la prueba que solo baja). Como la cuenta no sube, un PR que agrega una capacidad de usuario trae su recorrido (menú → función) o falla.
  Previene: «hecho» sin comprobar de punta a punta que se llega a la función. Chequeo: `test/arquitectura/recorrido-por-pantalla.test.ts`, con una violación inyectada por caso. No ve: que el recorrido parta del menú ni que ejercite la función (lo revisa quien lo lee).

## Sin dato registrado no hay campo

- **Sin dato registrado no hay campo (dueño, 2026-11-05).** Todo campo de entrada de `apps/web` y `apps/plataforma` es un componente de
  campo con la prop `dato`, y ese dato está en `src/capacidades/datos/registro.ts` (primitiva, propósitos con fuente, consumidores, quién
  lo pone, qué necesita). Un `<input>`, `<textarea>` o `<select>` crudo, un campo sin dato o con un dato no registrado, un consumidor no
  declarado, un dato sin consumidor y sus evasiones (cualquier aparición de `createElement`/`jsx`/`innerHTML`/`dangerouslySetInnerHTML` y afines, alias del componente, tag dinámico o fuera de la lista de permitidos) fallan, en todo el código de las apps, tests incluidos; lo
  existente que no cumple es deuda con vencimiento (`campos-sin-dato--*` en `arquitectura/deuda/registro.json`) y con presupuesto por archivo que
  solo baja (`arquitectura/deuda/campos-sin-dato.json`), no una excepción silenciosa. Previene: la primitiva del CUIT existía y el campo de documento de
  «Emitir» no la usaba (el CUIT quedó escrito como nombre). Chequeo: `test/arquitectura/campos-con-dato.test.ts`, con una violación
  inyectada por cada caso.

## Registro de funciones

- **Registro de funciones (dueño, 27/11/2026, reglas de pantallas, regla b).** Todo caso de uso o consulta declarado (cada constante exportada `DECLARACIONES…` de `src/`) figura en `arquitectura/pantallas/funciones.json` como `CON_PANTALLA`
  (`ruta` de una página que existe, `web:/s/app/caja`) o `SOLO_SERVIDOR` (`motivo`, `tramo` previsto y `vence` ≤ 90 días). Lo nuevo sin declarar, una ruta inexistente, un vencimiento vencido o pasado de 90 días y una declaración de algo que ya no existe fallan.
  Lo que al activarse la regla no tenía pantalla entra como `SOLO_SERVIDOR` con `legada: true`: deuda con cuenta por área en `arquitectura/deuda/funciones-sin-pantalla.json` que es exacta y solo baja (la suma máxima está fija en la prueba).
  Previene: servidor «hecho» sin que nadie sepa que falta la pantalla (27/11/2026: 95 funciones sin pantalla ni declaración, el portal entero sin cablear). Chequeo: `test/arquitectura/funciones-con-pantalla.test.ts`, con una violación inyectada por caso.
  No ve: que la `ruta` declarada de verdad llame a la función (lo cubren las reglas de alcanzabilidad y de recorrido).

## Decisiones por familia

- **Decisiones por familia (dueño, 25/11/2026).** Toda decisión NUEVA del registro (`arquitectura/decisiones/registro/`) lleva el código de su familia: `DEC-<FAM>-<NNN>` (p. ej. `DEC-SAL-001`),
  con el contador POR FAMILIA: la sesión dueña de la familia toma el siguiente número de SU familia, así dos PR de familias distintas nunca eligen el mismo id. Las familias son una lista
  cerrada en `arquitectura/decisiones/familias.json` (ANO, CAT, CCL, CI, COM, DOM, FIS, IDE, PRO, SAL, STK, VEN; una familia nueva se agrega ahí, en un PR); las `DEC-NNNN` anteriores al `corte`
  (26/11/2026) siguen válidas sin renumerar y desde el corte una decisión nueva con el formato viejo falla. Toda cita (`SUPUESTO … (DEC-SAL-001)`, `fuente: { decision }`, ids de la cuota)
  admite los dos formatos. Previene: los choques de numeración entre sesiones en paralelo (medidos el 25/11/2026: 0962/0963 y 1066/1074–1077). Chequeo: `test/arquitectura/decisiones-familias.test.ts`
  (familia inexistente, id repetido, formato roto, formato viejo después del corte) y `npm run decisiones:verificar`.

## UUID v7 en tablas nuevas

- **UUID v7 en tablas nuevas, nunca retroactivo (dueño, 13/12/2026, «Si vamos con esas dos cosas, uuidv7 y lo del object.keys»).** Desde la migración 0180
  (incluida), un `CREATE TABLE` que agrega una columna `id uuid` usa `DEFAULT uuidv7()` en vez de `DEFAULT gen_random_uuid()`; las migraciones anteriores a
  0180 no se tocan. «Nunca retroactivo» es sobre el VALOR de un id ya emitido: reescribir el id de una fila que ya existe rompe toda referencia hacia ella y
  es un cambio destructivo que nadie pidió, así que no se hace, nunca. Esta regla no toca ni opina sobre el `DEFAULT` de una columna de una tabla YA
  existente (cambiar el default de una columna es metadata de catálogo, no reescribe ninguna fila ni valor ya asignado): si en algún momento se decide un
  barrido de ese tipo, es una decisión y un chequeo aparte, con su propia cita del dueño, no una lectura implícita de esta regla. Motivo real (no es por la
  prueba sin azar del punto 2, que es una regla distinta en esta misma fecha): v7 ordena por tiempo, lo que mejora la localidad del índice en una tabla que
  crece mucho (reservas, caja) y evita reacomodos de página; Postgres 18 (el que ya usamos) trae `uuidv7()` nativo, sin extensión. Hoy ningún caso de uso en
  TypeScript genera el id de una tabla nueva con `crypto.randomUUID()` antes de insertar (se verificó buscando el uso en `src/`: solo aparece en pruebas de
  reloj/azar, no en un caso de uso real) — la base en SQL sigue siendo la única fuente del id de alta; si en el futuro un caso de uso TS generara el id de
  una tabla nueva en código antes de insertar, tendría que usar un generador v7 ahí también, pero esta regla no tiene hoy nada que comprobar de ese lado.
  Previene: colar una tabla nueva con el id al azar de siempre justo cuando se decidió dejar de hacerlo, con el reacomodo de página que eso trae en una
  tabla que crece mucho. Chequeo: `test/arquitectura/uuid-v7-tablas-nuevas.test.ts`, con una violación inyectada (una migración 0180 con `CREATE TABLE` en
  `gen_random_uuid()` tiene que romper el test) y los no-casos (una migración anterior al corte, un `ALTER TABLE`, una columna que no es `id`).

## Qué se pregunta

- **Se pregunta lo que cambia** qué se construye, cómo se comporta, los datos, el dinero, los permisos, los textos que ve el cliente o la
  prioridad. Lo puramente interno (nombre de una función privada, en qué archivo va) sigue la convención que ya existe; si no hay
  convención y la elección tiene consecuencias, se pregunta.

## Una regla, un lugar

- **Una regla, un lugar.** Antes de crear una función, una regla o una constante, buscá si ya tiene dueño (registro de contratos,
  `primitivas/`, el `publico.ts` del módulo). Un mismo límite o cálculo no se escribe en dos lugares. El largo máximo y el conjunto permitido de un dato viven una
  vez, en su primitiva; dominio, esquemas, pantallas y PDF los importan, y la base solo los copia con una prueba que falla si difieren (caso real: la
  auditoría de columnas halló 37 con la regla en dos lugares y 6 que ya no coincidían). Chequeo: `test/arquitectura/fuente-unica.test.ts` (una
  constante `LARGO_MAXIMO_…` repetida, o su número escrito a mano donde ya la tiene a mano; lo existente, con el mismo presupuesto y la misma
  deuda que arriba; la copia en la base la comprobará el espejo de la base, trabajo aparte). Cuenta el número de una constante `LARGO_…` de una
  primitiva escrito en cualquier archivo (`.max(254)`, `maxLength={254}`, `.slice(0, 254)`, `{1,254}`) y el mismo límite con otro nombre o privado.
  Límites que NO ve (con ejemplo): el número de una constante que no es de una primitiva en un archivo que no la nombra (`motivo.length > 200`
  en `resincronizar-y-ambiente.ts`), una lista de caracteres permitidos repetida en dos archivos y un número calculado (`2 * 150`).
  Los límites de dividir la cuenta (10 por ítems, 12 por porcentaje; dueño, 14/11/2026) viven en `src/primitivas/cuentas/limites-de-division.ts`; escribir su número a mano junto a «parte» o «cuenta» falla en
  `test/arquitectura/fuente-unica-limites-de-division.test.ts` (previene el tope desfasado entre dominio, pantalla y base; la base la compara `test/integracion/salon-division-limites.test.ts`).

## Justificar cada regla, abstracción y convención

## Justificar cada regla, abstracción y convención

Fuente: `01-vision/reglas-transversales.md` §8 del repositorio de documentos. El sistema lo construye y mantiene una IA: una regla sin motivo se
obedece igual, se acumula y compite con otras.

- Toda regla, abstracción o convención nueva se justifica por **la ambigüedad que elimina**, **la categoría concreta de fallos que
  previene** o **el coste significativo de agregarla después** (datos, aislamiento, auditoría, idempotencia, migraciones).
- La justificación es **verificable**: nombra el fallo y hay un chequeo mecánico que falla si se la quita (regla de arquitectura con su
  violación inyectada, prueba, debilitamiento propio detectado). Si no se puede chequear en general, se documenta al menos un caso real.
- La justificación va **junto a la regla**, en una línea con el fallo que previene. Sin ensayos.
- Antes de crear una abstracción o pieza común, verificá si otro módulo ya la tiene; se extrae cuando dos módulos reales la necesitan
  (ADR-014), no antes. Si el módulo vecino ya resolvió algo, se reutiliza.
- Al cerrar un tramo, revisá las reglas que sumaste: si perdió su motivo o quedó cubierta por otra, se elimina o se simplifica.

## Infraestructura

## Infraestructura

- Vercel: proyecto `pedernal-erp` (equipo `alepozod`), región de funciones `gru1`, carpeta raíz del proyecto `apps/web`
  (Next, npm workspaces; el CI la compila sin secretos). Vercel lee `apps/web/vercel.json`. El despliegue sigue
  deshabilitado (`git.deploymentEnabled: false`) hasta que el dueño apruebe el primer despliegue: una prueba
  (`test/arquitectura/vercel-json.test.ts`) falla si se enciende sin cambiar a propósito su constante. La compilación
  nunca migra: las migraciones las aplica el workflow manual `migrar.yml`, con la aprobación del dueño. La guía de
  puesta en marcha es `apps/web/PRIMER-DESPLIEGUE.md`.
- Neon: **producción** = proyecto `frosty-pond-14815728` (organización `Pedernal`), rama `production` (hoy NO protegida: la protección exige un plan pago de Neon; el dueño la activará al pasar a Launch, antes del primer cliente real; mientras tanto la cerradura es el workflow `migrar.yml`, que solo lista y crea ramas, y la prueba `test/arquitectura/workflows-y-neon.test.ts`; al pasar a un plan pago: proteger la rama `production`), región `aws-sa-east-1`, Postgres 18.
  **Preview y desarrollo** = proyecto `flat-flower-36030007`, rama `preview` (su rama `production` vieja tiene datos de prueba y no es la de los clientes).
- Neon, base del hotel: proyecto «Hoteles del Neuquen» `withered-mode-13099736`, rama `production` (el mismo Environment `cliente-hdn` de `migrar.yml`). Mismas reglas que la producción de Pedernal: snapshot previo obligatorio antes de migrar y ninguna sesión escribe en su rama `production` (ver «Reglas que no se negocian»).

## Cobertura

Los números de línea son los de CLAUDE.md ese día.

| Sección                                         | Líneas de CLAUDE.md | Prueba que la fija                                             |
| ----------------------------------------------- | ------------------- | -------------------------------------------------------------- |
| Todo nace cerrado: chequeo, deuda y eximidos    | 100–111             | lista-de-permitidos                                            |
| Alcanzabilidad de pantallas                     | 112–115             | alcanzabilidad.test.ts                                         |
| Ficha obligatoria por página                    | 116–119             | ficha-obligatoria.test.ts                                      |
| Un recorrido por pantalla con funciones         | 120–122             | recorrido-por-pantalla.test.ts                                 |
| Sin dato registrado no hay campo                | 123–130             | campos-con-dato.test.ts                                        |
| Registro de funciones                           | 131–135             | funciones-con-pantalla.test.ts                                 |
| Decisiones por familia                          | 136–141             | decisiones-familias.test.ts                                    |
| UUID v7 en tablas nuevas                        | 152–165             | uuid-v7-tablas-nuevas.test.ts                                  |
| Qué se pregunta                                 | 175–177             | sin chequeo                                                    |
| Una regla, un lugar                             | 181–191             | fuente-unica.test.ts; fuente-unica-limites-de-division.test.ts |
| Justificar cada regla, abstracción y convención | 214–226             | reglas.test.ts                                                 |
| Infraestructura                                 | 228–238             | vercel-json.test.ts; workflows-y-neon.test.ts                  |
