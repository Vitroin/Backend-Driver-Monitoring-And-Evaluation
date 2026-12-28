# Code standards

When something isn't covered here, copy the nearest existing file. **Reference module:**
`src/modules/defects/` (small, complete, recent).

## Files

| Kind | File | Example |
|---|---|---|
| Controller, service, module | `<feature>.controller.ts` … | `defects.service.ts` |
| Repository | `<feature>.repository.ts`, extends `BaseRepository<T>` | `defects.repository.ts` |
| Model | `<entity>.model.ts` | `defect.model.ts` |
| Request schema | `dtos/<action>.dto.ts`, one per file, plus `index.ts` | `dtos/close-defect.dto.ts` |
| Response schema | `<entity>.response.ts` or `response/` | `defect.response.ts` |
| Building documents from DTOs | `<feature>.factory.ts` | `users.factory.ts` |
| Test | `<file>.spec.ts` beside it, or the module's `tests/` | `defects.service.spec.ts` |

Folders are kebab-case. Enums are TypeScript `enum`s in `common/enums/` with **lowercase** values
(`false_positive`); incident severity is the numbers 1–3.

## Imports

Use the aliases in `tsconfig.paths.json` across folders: `@common`, `@modules`, `@shared`, `@config`,
`@infrastructure`, `@database`, `@Core`, `@Cache`. Relative paths inside a module.

## Requests

```ts
export const closeDefectSchema = z.strictObject({ outcome: z.enum(DefectOutcome) });
export type CloseDefectDto = z.infer<typeof closeDefectSchema>;
// controller
@Body({ schema: closeDefectSchema }) dto: CloseDefectDto
```

- Prefer `z.strictObject`, so unknown fields are rejected.
- ObjectId params use `ParseObjectIdPipe`.
- Lists take `page` and `limit`, and return `pagination: { page, limit, total, totalPages }`.

## Responses

- New routes return `{ message, data }`. Some old ones return `{ success, data }`; don't copy them.
- Document with `@ApiResponse({ status, standardSchema: BaseResponseSchema(schema) })`, including the
  error statuses the route can return.
- Map documents to DTOs explicitly (`toResponse`). Never return a raw document.
- New route names are REST style (`/defects/:defectId`), not `/getAllX`.

| Status | Use |
|---|---|
| 400 | Invalid input |
| 403 | Missing permission, or wrong organization type |
| 404 | Not found, not visible, or wrong role |
| 409 | The current state does not allow it (already closed, already decided) |
| 422 | Valid input that breaks a business rule; list every reason |

## Access control

`@AllowedRoles([...])` for roles; `@UseGuards(PermissionsGuard)` with `@RequiredPermissions([...])` for
permissions; `AccessService` in the service for which rows. Add `@ApiBearerAuth()`.

## Services and data

- Constructor injection with `private readonly`. One job per service.
- Read configuration through `ConfigService` and `ConfigNames`, never `process.env`. A new variable goes
  in the Zod env schema **and** `.env.example`.
- Every new query pattern needs an index in the model file, with a comment saying what it serves.
- Page before joining. Use `.lean()` for reads that don't need documents.
- Log with Nest's `Logger`. Never log tokens, OTPs or passwords.
- Comments explain **why**, in short plain English.

## Tests

- Vitest. Test behaviour and access rules with mocked repositories, as in `defects.service.spec.ts`.
- Replace Nest CLI "should be defined" placeholders with real tests, or delete them.
- Build users with `buildUser()` from `test/factories/user.factory.ts`.
- Every new service rule, permission check and state transition gets a test.

## Formatting and commits

Prettier: single quotes, trailing commas, 120 columns, 2 spaces. Conventional Commits:
`feat(trips): …`, `fix(auth): …`.
