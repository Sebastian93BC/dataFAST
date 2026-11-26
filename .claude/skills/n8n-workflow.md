---
name: n8n-workflow
description: Ayuda a diseñar, validar y documentar workflows de n8n en dataFAST
trigger: "workflow"
---

# Skill: n8n Workflow

Use this skill when working with n8n workflows for the dataFAST orchestration platform.

## Before Writing/Editing a Workflow

1. **Read the architecture**: `docs/knowledge/architecture.md` (te explica hub-and-spoke, máquina de estados, ACK-immediate)
2. **Check the template**: ¿Es un executor nuevo? Usa `workflows/templates/little.json` o `batch.json`
3. **Find the docs**: `workflows/docs/<workflow-name>_doc.md` (existe o crearla si es nuevo)

## Validation Rules

- **Unique keys en Mongo**: Logs usan `processCustomId + operationName + parallelizationValue`
- **State machine**: `PENDING -> QUEUED -> RUNNING -> COMPLETED | FAILED` (SKIPPED cuenta como done)
- **ACK-immediate**: Responde HTTP después de validar, ejecuta después
- **Dates**: Usan `$dateFromString` (BSON date, nunca strings)
- **Dynamic fields**: `fields: ={{ $json.keys().filter(...) }}`

## After Editing a Workflow JSON

1. Update `workflows/docs/<name>_doc.md` con cambios arquitectónicos
2. Si tocaste schemas MongoDB: ejecuta `collections/scripts/db.sh dict && apply-validators`
3. Test en n8n: importa JSON, valida variables de entrada/salida
4. Commit con `feat: n8n: <description>` o `fix: n8n: <description>`

## Common Patterns

- **Orchestrator**: `dataFAST_ModuleOrchestrator` → `dataFAST` (polling 15s)
- **Splitter**: `dataFAST_splitter` (ACK + dispatch throttled)
- **Executor**: `dataFAST_operations` + template-based
- **Error handler**: `dataFAST_ErrorHandler` (match execution IDs, 4 levels)
- **Sequential**: `sequential_dates_controller` (fail-fast, one date at a time)

## Tips

- Si el workflow toca procesos: revisa `Datafastprocess` schema (operations[], dependencies[])
- Si toca logs: revisa `Datafastoperationlogs` (state machine + unique index)
- Si toca métricas: revisa `Datafastprocessmetrics` (analytics per process)
- Templates están en `workflows/templates/`: no copies, hereda y customiza
