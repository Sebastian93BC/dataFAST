---
name: planning
description: Guía para crear, ejecutar y completar planes en dataFAST
trigger: "plan|workflow"
---

# Skill: Planning & Execution

Para cualquier trabajo no-trivial (nuevo workflow, cambio de schema, feature).

## Crear un Plan

1. **Lee primero**:
   - `plans/registry.md` (qué está en progreso, completado)
   - `docs/knowledge/` (arquitectura, decisiones)

2. **Crea el archivo**: `plans/YYYY-MM-DD-<kebab-name>_plan.md`

3. **Estructura mínima**:
   ```markdown
   # Plan: [Nombre]
   
   **Status**: En Progreso
   **Fecha**: YYYY-MM-DD
   
   ## Resumen
   Qué quieres lograr (1-2 párrafos)
   
   ## Alcance
   - ✅ Qué sí
   - ❌ Qué no
   
   ## Cambios Requeridos
   ### [Parte 1]
   - [ ] Tarea 1
   - [ ] Tarea 2
   
   ## Validación
   Cómo verificarás que funciona
   
   ## Riesgos
   Qué puede salir mal
   ```

4. **Registra en `plans/registry.md`**:
   ```
   | 2026-10-12 | [Nombre] | En Progreso | [Link] |
   ```

5. **Espera aprobación del usuario antes de empezar**

## Durante la Ejecución

- Actualiza el plan con progreso
- Si surge un blocker, documenta en "Blockers/Notas"
- Commit messages: `feat:` o `fix:` + referencia al plan

## Completar el Plan

1. **Mueve archivos**:
   ```bash
   mv plans/YYYY-MM-DD-name_plan.md plans/historyPlans/
   mv plans/walkthroughs/YYYY-MM-DD-name_walkthrough.md plans/walkthroughs/ (si existe)
   ```

2. **Actualiza `plans/registry.md`**: cambia status a `Completado`

3. **Actualiza `CHANGELOG.md`**: añade bajo `[Unreleased]`

4. **Commit final**:
   ```
   feat: [describe feature]
   
   Closes #[plan-name]
   ```

## Tipos de Plans Comunes

### Nuevo Workflow
- Qué proceso orquesta
- Entrada/salida esperada
- Qué template usa (little/batch)
- Documentación en `workflows/docs/`

### Cambio de Schema
- Qué collections afecta
- Backward compatible?
- Indexes a añadir/modificar
- Validadores
- Migration path para datos existentes

### Feature en n8n
- Qué workflows toca
- Cambios en `Datafastprocess` o `Datafastoperationlogs`?
- Testing approach

## Tips

- Los planes son para comunicar. Escribe como si el usuario no te conociera.
- Incluye siempre un "Validación" section: cómo sabes que funcionó
- Si el plan cambia en ejecución, actualízalo; no es fracaso, es ajuste
