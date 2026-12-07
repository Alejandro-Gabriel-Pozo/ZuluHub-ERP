# 03 · ¿Se puede automatizar en el CI? Cinco propuestas (sin implementar)

Auditoría AUDITORÍA-INV, solo lectura. Nada de esto está implementado; no dejé ningún experimento en la rama.

## Resumen (10 líneas)

1. Sí se puede, y encaja en el estilo del repo: pruebas estáticas en `test/arquitectura/` con registro en JSON y violación inyectada, como `paridad-con-la-base.test.ts` (`arquitectura/paridad/copias.json`), `funciones-con-pantalla.test.ts` y `alcanzabilidad.test.ts`.
2. Lo que falta no es una prueba nueva por tema: es la **flecha dominio → pantalla**. Hoy existe dominio ↔ base (`test/integracion/compras-persistencia.test.ts:255-268` compara los CHECK con `TIPOS_DE_TRIBUTO`, `MEDIOS_DE_PAGO`, etc.) y pantalla → dominio solo por inclusión (lo ofrecido tiene que existir). Nadie exige que esté **todo** lo cargable: así nacieron PERCEP-1 y las alícuotas 5 de 8.
3. Prioridad 1 (barata, estática, alto retorno): **P1 «capacidad vs entrada»**, con un registro de enumerados cargables y, por valor, su camino de entrada o una deuda con vencimiento.
4. Prioridad 2 (estática, minutos de trabajo): **P3, restricciones `NOT VALID`** con vencimiento; hoy hay una sola (0134:48-50) y no está en `registro.json`. Un `grep` sobre las 113 migraciones tardó 15 ms.
5. Prioridad 3: **P2, registro de invariantes de datos** (consultas) en el job de integración y la nocturna. Es lo más caro y lo de más cuidado (ver abajo: contra una base vacía no prueba nada).
6. Prioridad 4: **P5, checklist/regla de PR** que obligue a declarar camino de entrada e invariante al agregar un enumerado, columna o constraint. Se apoya en P1 y P3, no hay que hacer nada nuevo aparte.
7. Prioridad 5 (la más ruidosa): **P4, «solo pantalla»**. En este repo las apps no usan zod: la validación vive en `src/composicion/entradas-de-*.ts` y en modelos de pantalla; conviene hacerla como comparación de constantes exportadas (P1) y no como análisis de esquemas.
8. Costo total estimado en CI: P1, P3 y P5 son estáticas (segundos, dentro del tope de 60 s de `topes-de-tiempo`); P2 suma una prueba de integración con Postgres (decenas de segundos); P4 también estática. Nada toca el gate local de 20 minutos de forma apreciable.
9. Todas respetan «todo nace cerrado»: lo no registrado falla (fail closed) y lo existente entra como deuda con vencimiento ≤ 90 días y cuenta que solo baja.
10. Qué no medí: tiempos reales de CI (no hay `node_modules` ni Postgres de las suites acá) y la tasa real de falsos positivos de cada regla; las cifras de abajo son de conteo estático sobre el repo, no de una corrida.

---

## Contexto medido

- `src/modulos/*/dominio` exporta 81 listas `export const X = [...]` en 45 archivos; con prefijos `TIPOS_/MEDIOS_/ESTADOS_/CLASES_/ALICUOTAS_/CONDICIONES_/MOTIVOS_/ORIGENES_/UNIDADES_` hay 59 en todo `src/` (conteo por regex, aproximado).
- 145 CHECK de enumerado simples en la base; 82 tienen un array idéntico en `src/` y 52 no tienen array contra el cual comparar (lectura de la base aplicada en un Postgres 16 vacío; ver `01-hallazgos.md`, B6).
- `arquitectura/paridad/copias.json` tiene 12 entradas, todas de forma `transiciones`; la prueba exige que toda constante `TRANSICIONES_DE_*` esté registrada y que su prueba de paridad exista y la nombre. Ese es el molde.
- `arquitectura/deuda/registro.json` ya soporta entradas con `vence` (el verificador `deuda.cjs` lo lee, líneas ~163-212), pero 41 de 50 entradas no lo traen; los tipos hoy son `archivo-grande`, `backlog`, `brecha`, `eslint-disable`, `excepcion-del-guardian`, `intermitente`, `knip-ignora`, `riesgo-aceptado`, `ts-expect-error`.

---

## P1 · Prueba de arquitectura «capacidad vs entrada»

**Qué previene (caso real).** PERCEP-1: el dominio y la tabla `tributo_de_comprobante` soportan 7 tipos (`TIPOS_DE_TRIBUTO`, `comprobante.ts:138`) y la pantalla ofrece un campo «Percepciones». Mismo patrón, ya medido en esta auditoría: alícuotas 5 de 8 (`modelo-de-factura.ts:21` frente a `comprobante.ts:82`), 4 estados de calidad de lote con pantalla fija en «sin calidad» (`lotes-escritura-web.ts:66-70`), `carta_publica.modelo = CUADRICULA` sin entrada, nota de débito con acción pero sin pantalla (VFCP-4).

**Cómo se implementaría.**

- Un registro `arquitectura/paridad/enumerados-cargables.json` (hermano de `copias.json`; la propuesta (e) de la Parte 2 lo extiende). Una entrada por lista de dominio: `id`, `constante`, `archivo`, `cargable: true|false`, y por cada valor, uno de: `entrada: { pantalla: <ruta del modelo>, ofrecido: <constante o clave> }`, `sistema: "motivo"` (lo escribe el servidor, no se carga) o `deuda: { id: <id en registro.json>, vence }`.
- Una prueba `test/arquitectura/capacidad-vs-entrada.test.ts` que: (1) lista por regex/AST las constantes `export const X = [...] as const` de `src/modulos/*/dominio` cuyo nombre empiece con los prefijos de enumerado y exige que cada una esté en el registro (fail closed: lo nuevo sin declarar falla); (2) para las `cargable: true`, importa la constante del dominio y la lista ofrecida por la pantalla y exige `ofrecidos ⊇ dominio − {sistema, deuda}` y `ofrecidos ⊆ dominio`; (3) una cuenta máxima fija de deudas que solo baja, y vencimiento ≤ 90 días, igual que `alcanzabilidad`.
- Para que (2) sea posible la pantalla tiene que **derivar** su lista de la constante del dominio o exportar la suya; hoy se copia a mano (por eso hay subconjuntos). Este es el cambio de código real, no de la prueba: se hace por enumerado, empezando por alícuotas y tributos, no en bloque.
- Violación inyectada (en `reglas.test.ts` o archivo propio): un enumerado nuevo sin entrada en el registro, una entrada con valor del dominio sin camino ni deuda, una deuda vencida, una lista de pantalla con un valor que el dominio no tiene.

**Costo en CI.** Estática: leer ~45 archivos de dominio y ~20 modelos de pantalla. Segundos. No necesita Postgres. Entra en el tope de 60 s.

**Falsos positivos probables.** Enumerados que no son cargables (estados de máquina de estados, motivos internos): se resuelven con `cargable: false` y motivo, pero eso es trabajo de clasificar ~60 listas la primera vez. Subconjuntos deliberados (por ejemplo, solo ofrecer 21 % y 10,5 % a un monotributista): hay que poder declararlos como `deuda` o `sistema` con motivo; si no, la regla frena decisiones legítimas. Listas con prefijo distinto que se escapan: la lista de prefijos es una alarma, no un límite de seguridad (mismo criterio que `lista-de-permitidos-apoyo.ts`).

**Prioridad: 1 (alta).** Es exactamente la clase de fallo por la que se pidió la auditoría, y la deuda inicial sale sola de esta auditoría (`01-hallazgos.md`, COM-01, COM-05, STK-CAL-1, VFCP-4/5, VFCP-12).

---

## P2 · Registro de invariantes de datos (consultas) en integración y nocturna

**Qué previene (caso real).** Cuentas que no cierran sin que nada falle: cabecera de compra contra sus hijas (IVA por alícuota, tributos; sin cinturón en la base, H-BASE-02/COM-19), `total_segun_factura` contra `total_calculado` (COM-02), `costo_de_articulo` contra movimientos (H-BASE-03), filas anteriores a una restricción `NOT VALID` (0134), período contra fecha del comprobante (I18 de `base-migraciones.md`). La base ya impide muchas por construcción (esas consultas son redundantes salvo datos viejos); las de valor son las que la base no impide: I4a, I4b, I9, I15 e I18 en `base-migraciones.md`, y las C-3 a C-5 de stock y C-6/C-8 de compras en los anexos.

**Formato y lugar.**

- `arquitectura/invariantes/<modulo>.sql` o un JSON `arquitectura/invariantes/registro.json` con: `id`, `modulo`, `descripcion`, `consulta` (SELECT que devuelve filas SOLO si hay violación), `severidad`, `base_la_impide: bool`, `violacion` (script que inserta una fila mala dentro de una transacción para la violación inyectada) y `estado: VIGENTE|DEUDA`.
- Una prueba de integración `test/integracion/invariantes-de-datos.test.ts` que (1) levanta el esquema con el arnés existente, (2) por cada invariante con `base_la_impide: false` inserta la violación inyectada en una transacción, comprueba que la consulta devuelve esa fila y hace rollback (demuestra que la consulta no está rota), (3) corre la consulta sobre el estado actual y exige 0 filas.
- Una prueba estática `test/arquitectura/invariantes-registradas.test.ts`: toda tabla con importe o cantidad y toda constraint `CHECK` entre columnas de dos tablas tiene invariante registrada o está en deuda (fail closed). Esto engancha con «una regla, un lugar»: la consulta y su descripción viven una vez; el módulo no duplica la regla, solo la verifica.

**Costo en CI.** Cada consulta es de solo lectura sobre un esquema chico: decenas de ms. Con ~40 invariantes, unos segundos más el arranque del arnés, que ya paga el job de integración. En la nocturna se puede correr además contra la base `preview` de Neon en **solo lectura** (nunca `production`; las reglas del repo lo prohíben).

**Falsos positivos y límites.**

- **Contra una base vacía no prueba nada.** El valor solo aparece si hay datos: por eso la violación inyectada es obligatoria, y la corrida con datos reales (preview, o el estado final de la suite de integración si las suites comparten base y no la vacían; **no verifiqué si lo hacen**) es el complemento.
- Datos de prueba que violan una invariante a propósito (pruebas de rechazo): hay que ejecutar en una base propia o filtrar por empresa de prueba.
- Invariantes que dependen de decisiones del dueño aún abiertas (nota de crédito ≤ lo facturado, D-11): se registran como `estado: DEUDA` con la pregunta, no como VIGENTE.
- Los resultados de esta auditoría, con las consultas ya escritas y aceptadas por el esquema (Postgres 16 vacío, sin error de columna), son el punto de partida: `base-invariantes.sql` y los anexos C.

**Prioridad: 3 (media).** Más trabajo y más cuidado; da protección contra datos reales de clientes que las pruebas estáticas no ven, pero conviene después de P1 y P3.

---

## P3 · Verificador de restricciones `NOT VALID`

**Qué previene (caso real).** `movimiento_de_dinero_rubro_obligatorio_ck` (0134:48-50): nació `NOT VALID` a propósito para no romper filas viejas, está fijada por `test/integracion/caja-salida-con-rubro-migracion.test.ts:155-179`, pero ninguna migración la valida (0 `VALIDATE CONSTRAINT`) y no figura en `registro.json` ni en `relajaciones-de-pruebas.json`. Mientras no se valide, una fila vieja sin rubro puede seguir existiendo sin que nada lo muestre (consulta I9).

**Cómo se implementaría.**

- `test/arquitectura/no-valid-con-plan.test.ts`: recorre `migraciones/*.sql`, encuentra cada `NOT VALID` (insensible a mayúsculas, incluso en `ALTER TABLE ... ADD CONSTRAINT`) y exige: o una migración posterior con `VALIDATE CONSTRAINT <mismo nombre>`, o una entrada en `registro.json` de un tipo nuevo `restriccion-no-validada` con `restriccion`, `archivo`, `vence` (≤ 90 días) y `plan` (qué dato viejo hay que sanear). Las migraciones selladas (`selladas.json`) no se tocan: la deuda vive en el registro, no en el SQL.
- Una segunda mitad de integración (barata): `select conrelid::regclass, conname from pg_constraint where not convalidated;` sobre el esquema aplicado debe coincidir exactamente con el registro; así se detecta un `NOT VALID` que la regex no vio (por ejemplo, armado dinámicamente en un `DO`).
- Violación inyectada: una migración sintética con `NOT VALID` sin plan; una entrada vencida; una entrada de una restricción que ya se validó.

**Costo en CI.** Despreciable: un `grep` sobre `migraciones/` tardó 15 ms; la mitad de integración es una consulta al catálogo.

**Falsos positivos.** Prácticamente ninguno: es un conjunto cerrado de una sola restricción hoy. El riesgo es el inverso, no ver un `NOT VALID` armado por SQL dinámico (lo cubre la consulta al catálogo).

**Prioridad: 2 (alta, casi gratis).**

---

## P4 · «Solo pantalla»: toda validación del frontend tiene su par en servidor o base

**Qué previene (caso real).** PERIODO-1b: la ventana del período la validaba solo la pantalla. Esta auditoría encontró una sola regla de dinero viva solo en pantalla (COM-06, la política «entra en el mes de carga»); el resto de las reglas de pantalla tienen par en servidor o base. Es decir, el patrón existe pero es raro hoy.

**Cómo se implementaría.** En este repo **no hay zod en las apps**: los esquemas de entrada viven en `src/composicion/entradas-de-*.ts` (solo forma) y los modelos de pantalla en `apps/web/ui/plantillas/**/modelo-de-*.ts` (listas, topes, ventanas de fecha). Por eso no conviene un analizador de esquemas. Propuesta, en dos tramos:

1. Registro de **límites y ventanas** de pantalla (`arquitectura/paridad/limites-de-pantalla.json`): cada constante exportada de un `modelo-de-*.ts` que sea un tope, una ventana de fecha o una lista cerrada se registra con su par (`servidor: <constante o función>`, `base: <constraint o "ninguna" con motivo>`). Una prueba exige que toda constante de ese tipo en `modelo-de-*.ts` esté registrada. Se apoya en el mismo mecanismo que P1 y en `fuente-unica` («un límite, un lugar»: idealmente la pantalla IMPORTA el límite del dominio y deja de tener copia).
2. Inverso (esquemas del servidor sin cobertura de pantalla): ya lo da P1 para enumerados y `funciones-con-pantalla` para casos de uso; no hace falta una prueba nueva.

**Costo en CI.** Estático, segundos.

**Falsos positivos.** Altos al principio: hay muchas constantes de presentación (anchos, pasos de paginación, textos) que no son reglas. Se necesita un criterio de qué cuenta como «regla» (tope numérico, ventana de fecha, lista cerrada con efecto de negocio) y aceptar que es una alarma, no un límite de seguridad, como `lista-de-permitidos`.

**Prioridad: 5 (baja).** El patrón existe pero es raro; el mayor retorno ya lo da P1, y la mejor defensa es que la pantalla importe el límite del dominio.

---

## P5 · Revisión de PR / checklist al agregar enumerado, columna o constraint

**Qué previene.** Que el próximo PERCEP-1 nazca en el momento en que alguien agrega el enumerado a la base y al dominio sin pantalla, sin pensar en el informe que lo consume ni en la invariante que cuida.

**Cómo se implementaría.** No como texto en una plantilla que nadie lee, sino como **consecuencia de P1 y P3**: un PR que agrega una constante de enumerado, un `CHECK ... IN (...)` o un `NOT VALID` falla en el CI hasta que el registro declare su camino de entrada (P1), su plan de validación (P3) o su invariante (P2). Complemento liviano: extender `arquitectura/decisiones/cuota.json`/`decisiones.cjs` (el `--base` ya compara contra la rama base) con un control «el diff agrega un enumerado o constraint y el PR no toca `arquitectura/paridad/` ni `arquitectura/invariantes/`». Y una línea en `CLAUDE.md` al lado de «Una regla nueva de arquitectura trae su violación inyectada» (regla de proceso, con el chequeo mecánico que la respalda; sin chequeo la regla de proceso vale poco, según el propio `CLAUDE.md`).

**Costo en CI.** Un `git diff` contra la base: milisegundos. Es el mismo patrón que `decisiones:verificar --base`.

**Falsos positivos.** Un PR que renombra o mueve un enumerado dispararía el control; se resuelve comparando por contenido y no por nombre. Un PR que agrega un valor interno (estado de sistema) tiene que poder declararlo `sistema` con motivo en una línea.

**Prioridad: 4 (media).** Se monta sobre P1 y P3; solo tiene sentido cuando existan.

---

## Orden recomendado

1. P3 (casi gratis, cierra una deuda visible).
2. P1 (el de mayor retorno), empezando por dos enumerados: alícuotas de IVA y tipos de tributo, que ya tienen prueba de paridad con la base y solo les falta la flecha hacia la pantalla.
3. P5 apoyado en lo anterior.
4. P2, cuando haya al menos 10 invariantes de las de valor listas (de los anexos C).
5. P4 solo si después de P1 sigue apareciendo «solo pantalla».

Ninguna es urgente para producción del hotel; P1 evita que el siguiente módulo repita el patrón.

## Qué no pude verificar

- Ningún tiempo de CI: no corrí el CI ni las suites (no hay `node_modules`). Los «segundos» son estimaciones por volumen de archivos (45 archivos de dominio, 113 migraciones) y por el único tiempo medido (el `grep` de 15 ms).
- Si las suites de integración comparten una base y la dejan con datos al final (de eso depende que P2 corra con datos sin una corrida aparte).
- Cuántas de las 81 listas de dominio son realmente «cargables»: el recuento es por regex y no clasifiqué una por una.
- La tasa real de falsos positivos de cualquiera de las cinco; es juicio de diseño apoyado en las mediciones de la Parte 2 (`02-primitivas.md`, sección d).
- El contenido de `Pedernal-docs` (ADR-014, `primitivas-y-base-comprobacion.md`), que `paridad-con-la-base.test.ts` cita como origen del paso P0 pero no está en este repositorio; puede haber un plan P1..P3 de paridad ya diseñado que esta propuesta debería alinear.
