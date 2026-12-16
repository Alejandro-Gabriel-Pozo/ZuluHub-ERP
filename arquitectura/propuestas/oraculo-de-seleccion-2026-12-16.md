# Oráculo de la selección: planes por símbolo y sin aristas de tipo contra la historia (16/12/2026)

Medición, sin activar nada: el CI de un PR corre exactamente lo mismo que antes. Herramientas: `arquitectura/correr-oraculo.cjs` (recoge) y `arquitectura/oraculo-de-seleccion.cjs` (decide; con pruebas).

## Qué se midió

- Los **60 últimos pull requests mergeados** en `main` (#906 a #969, del 12 al 16/12/2026). Para cada uno, sobre el árbol del commit contra su padre: el plan **actual (A)** y los planes alternativos **estricto** y **fino** (selección por símbolo, #965), **tipo** (sin aristas `import type`/`export type` puras, #967) y **finoYTipo** (los dos juntos).
- Las **fallas de mutación reales** de cada PR: los grupos cuyo trabajo «Mutación» falló en alguna corrida de su CI (anotaciones del trabajo), con los planes recalculados sobre el commit de ESA corrida contra su base.
- Los planes se calculan con el planificador de hoy sobre árboles viejos (con los grupos, lecturas y `ci.yml` de cada commit): mide qué haría el método nuevo, no lo que corrió en su día.

## Resultado

| Plan      | PR con grupos salteados | Grupos salteados | Minutos declarados salteados | Grupos de más (error) | Fallas reales perdidas |
| --------- | ----------------------- | ---------------- | ---------------------------- | --------------------- | ---------------------- |
| estricto  | 1                       | 1                | 0,6                          | 0                     | 0                      |
| fino      | 6                       | 63               | 422,5                        | 0                     | 0                      |
| tipo      | 31                      | 306              | 1.945,5                      | 0                     | 0                      |
| finoYTipo | 31                      | 328              | 2.080,2                      | 0                     | 0                      |

- 60 PR repasados, 0 con error de cálculo. 20 tuvieron plan completo (tocaron `arquitectura/`, `ci.yml` o algo que el grafo no explica) y ahí los alternativos no recortan; los otros 40 usaron el plan por grafo: 9.382 min declarados con A, 8.960 con fino, 7.437 con tipo y 7.302 con finoYTipo (−22 %).
- **Ningún alternativo sumó un grupo que A no tuviera** (los alternativos solo quitan aristas).
- **Fallas reales: 5 corridas con falla, 0 perdidas por ninguno de los cuatro planes**: «web (rutas de sistema: cron y salud)» (#923), «trabajos y correo (lógica pura)» (#962), «vocabulario» (#966, plan completo), «cuenta corriente (reparto de la cobranza a cuenta)» (#941, plan completo) y «vidriera (piezas puras)» (#937). Las cinco estaban en A y en los cuatro alternativos.
- Evidencia indirecta: las 15 últimas corridas nocturnas de `main` (30/11 a 16/12), que corren todo, salieron verdes.

## Límites de la medición (lo que NO prueba)

1. Son solo 5 fallas reales: es evidencia de que no hubo pérdida, no una garantía. Las fallas son las que los PR tuvieron antes de arreglarse; que un grupo salteado habría pasado igual no se midió.
2. 4 corridas de CI (#964, #967, #968, #943) no se pudieron leer: la API de GitHub devolvió 502 de manera persistente para el listado de sus trabajos.
3. A es el plan de hoy sobre el árbol de entonces, no el que corrió.
4. No se ejecutó Stryker sobre los grupos salteados. El paso que daría la prueba directa: elegir los PR de mayor ahorro (#923: 42→4 grupos con tipo; #935: 44→7; #934: 41→4) y correr de verdad los grupos que el plan alternativo omite, sobre el árbol del PR. Cuesta horas de máquina (los minutos declarados de lo omitido); se propone hacerlo con el dueño antes de activar.

## Las 9 pruebas que leen `src/` como texto

Medido con el trazador sobre la suite de Node entera (`NODE_OPTIONS=--require ./arquitectura/trazar-lecturas.cjs`):

| Prueba                                                      | Archivos de `src/` y `apps/` que lee | Grupos de mutación cuyo filtro la incluye                                    |
| ----------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------- |
| `test/arquitectura/grafo.test.ts`                           | 3.627                                | 0                                                                            |
| `test/arquitectura/contexto-con-marca.test.ts`              | 3.209                                | 0                                                                            |
| `test/arquitectura/vocabulario-de-gastronomia.test.ts`      | 5.384                                | 0                                                                            |
| `test/arquitectura/columnas-cifradas.test.ts`               | 2.320                                | 0                                                                            |
| `test/arquitectura/menu-por-areas.test.ts`                  | 1.488                                | 0                                                                            |
| `test/arquitectura/declaracion-de-pantallas.test.ts`        | 3.626                                | 0                                                                            |
| `test/arquitectura/campos-con-dato.test.ts`                 | 4.785                                | 0                                                                            |
| `src/modulos/fiscal/dominio/modelo-de-impresion-v3.test.ts` | 2.510                                | 4 (fiscal: datos y vigencia, numeración, puntos de venta y emisor; 16,7 min) |
| `test/integracion/fixtures-identidad.test.ts`               | 0                                    | 0                                                                            |

Conclusión:

- **Ocho de las nueve no hacen falta**: ningún grupo de mutación las usa para matar mutantes (no figuran en ningún `pruebas`), así que su resultado no puede cambiar el de un grupo; son controles de arquitectura que corren en el trabajo `Pruebas` de todo PR. Declararlas «siempre afectadas» o extender el mapa de lecturas para ellas no cambia nada de la mutación.
- **Queda `modelo-de-impresion-v3.test.ts`**, que recorre el árbol buscando textos repetidos y está en 4 grupos fiscales. El plan actual (A) ya la elige solo cuando el cambio cae en su cierre de importaciones (el hueco es anterior a C); C le quita 6 archivos de `src/` del cierre. Opciones para activar C: (a) declararla «siempre afectada» (los 4 grupos, 16,7 min, correrían con cualquier cambio de `src/`); (b) extender el mapa de lecturas a `src/` con una lista medida de los archivos que lee; (c) dejarla como hoy y apoyarse en la nocturna. Recomendación: (b), con la misma medición que se usa para datos.
