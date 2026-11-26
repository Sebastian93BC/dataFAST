# Proyecto de prueba de dataFAST (INTEGRACION-DFA)

Proyecto mínimo con la estructura de `template-data-flow-automation`, para probar el generador y el despliegue sin tocar el piloto ni un proyecto de cliente:

```text
src/DMS/01_base_demo/      operations/mongo/01_normaliza.mongodb, 02_enriquece.mongodb + dataFAST/blueprint.csv
src/DMS/02_resumen_demo/   operations/mongo/01_resume.mongodb + dataFAST/blueprint.csv
```

`dataFAST/Datafastprocess.json` y `dataFAST/workflows/*.json` de cada proceso son **generados** por `deploy/build/build_project.js --project tests/proyecto_dfa`, y se versionan para que `--check` tenga contra qué comparar. Las operaciones son de ejemplo.

Lo usan `tests/validacion_repo/test_dfa_build_project.js` y `test_dfa_deploy.py` (copiándolo a un directorio temporal). Para un despliegue real en un n8n local, ver [`deploy/local/README.md`](../../deploy/local/README.md) y las variables de [`docs/guides/configuracion_entorno.md`](../../docs/guides/configuracion_entorno.md) (plantilla: [`.env.example`](../../.env.example)). Con el `.env` del repo: `python3 deploy/deploy.py --project tests/proyecto_dfa --env-file .env --branch local`.
