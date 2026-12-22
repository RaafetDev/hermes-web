# Configuration editor port status

**Upstream baseline:** Hermes Mobile 4.5.1, commit `e08fedf5532fecc3ffda0dad072de21c646caefb`.

## Source evidence

- `ui/config/ConfigScreen.kt`: form/YAML modes, category tabs, search, field editors, reset and save actions.
- `ui/config/ConfigViewModel.kt`: concurrent config/schema/default loading, scope-change invalidation, flattened dot-path state, nested changesets, save/reload, and raw YAML operations.
- `ui/config/ConfigFormData.kt`: object flattening, schema coverage, uncovered paths, labels and search matching.
- `data/model/Config.kt`: `ConfigSchemaResponse`, `SchemaField`, `ConfigUpdateRequest`, `RawConfigResponse`, and `UpdateRawConfigRequest`.
- `data/remote/HermesApiService.kt`: `GET /api/config`, `GET /api/config/schema`, `GET /api/config/defaults`, `PUT /api/config`, `GET /api/config/raw`, and `PUT /api/config/raw`.

## Web implementation

- `shared/src/types/config.ts`: source-aligned JSON, schema and response contracts.
- `client/src/services/config/configService.ts`: REST calls, object flattening, uncovered-path classification and dot-path-to-nested changeset conversion.
- `client/src/services/config/configService.test.ts`: tests for mapping, nested writes, profile query scope, raw YAML methods and optional schema/default failure.
- `client/src/features/config/ConfigView.vue`: category form, search, field editors, filtered closed-world searchable-select combobox, read-only unknown values, reset controls, raw YAML editor, dirty state, scope-generation fencing and preservation of pending form edits across YAML saves.
- `client/src/features/config/ConfigView.test.ts`: component tests for field edits/save, raw YAML load/save, pending-form-edit preservation and searchable-select filtering/selection.
- `client/src/App.vue`: Configuration navigation and authenticated service lifecycle.

## Porting boundaries

- Schema-declared fields are editable; configuration paths outside the schema remain read-only, matching Android.
- Structured edits use the schema and `PUT /api/config`; YAML edits use `/api/config/raw`. The web port does not invent a YAML parser or route.
- Browser UI/E2E coverage and live Dashboard verification remain outstanding. This feature must remain `IMPLEMENTATION_IN_PROGRESS` until those checks pass.
