---
name: mongo-schema
description: Valida y actualiza schemas MongoDB en dataFAST
trigger: "schema|collection|mongo"
---

# Skill: MongoDB Schema Management

Use when editing collection schemas or fixing MongoDB inconsistencies.

## Workflow

1. **Edit the source**: `collections/schemas/<collection>.json`
2. **Update indexes**: Add/modify in `collections/indexes.manifest.json`
3. **Update descriptions**: `collections/field-descriptions.json`
4. **Add samples**: `collections/samples/<collection>.sample.json`
5. **Apply validators**: `collections/scripts/db.sh apply-validators [--dry-run]`
6. **Regenerate dict**: `collections/scripts/db.sh dict` (genera `DICCIONARIO_DE_DATOS.md`)
7. **Register models**: `collections/scripts/db.sh register-models` (idempotent)

## Key Collections

| Collection | Purpose | Unique Key |
|---|---|---|
| `Datafastprocess` | Blueprints (operations, deps, isActive, concurrency) | — |
| `Datafastoperationlogs` | Runtime state machine | `processCustomId + operationName + parallelizationValue` |
| `Datafastprocessmetrics` | Analytics, one doc per process | — |

## Schema Rules

- **Required fields**: Valida schemas, declara `required: []`
- **BSON dates**: Usa `type: "date"` (nunca strings)
- **Dynamic fields**: Documentar en `field-descriptions.json`
- **Indexes**: Cada index en `.manifest.json` con `name`, `key`, `options`
- **Never hand-edit**: Generated files (`apply_validators.js`, `setup_collections.js`) se regeneran

## Common Errors

❌ Schema updated but DB not synced → `db.sh apply-validators` falla
❌ Unique key conflict in logs → Check `docs/INCIDENT_REPORT.md`
❌ String dates instead of BSON → Parsers fallan

## After Changes

```bash
# Dry-run first
collections/scripts/db.sh apply-validators --dry-run

# Then apply (non-destructive)
collections/scripts/db.sh apply-validators

# Regenerate docs
collections/scripts/db.sh dict

# Sync with Model collection
collections/scripts/db.sh register-models
```

## Commit

```
feat: schema: add/update [collection] field [field-name]
fix: schema: resolve [issue] in [collection]
```
