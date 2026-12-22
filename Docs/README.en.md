# Adlaire-Design-System English guide

[日本語](README.ja.md) · [Language selection](../README.md) · [Repository index](Document_Index) · [License](../LICENSE)

Adlaire-Design-System defines shared design and interaction rules. The current repository name is `Adlaire-Design`. See [LICENSE](../LICENSE) for the terms governing source viewing and learning.

## Getting started

1. Read the [sample guide](../Samples/README.md) and open the local [showcase](../Samples/design/index.html) in a browser. The operations dashboard precedes the component examples.
2. Check CSS and JavaScript load order in the [overall specification](Master_Spec). Use the [component matrix](Component_Contract_Matrix) to trace components to their sources and outputs.
3. Read the [editor specification](Editor_Master_Spec) for document structure, saving, publishing and history. The specifications take precedence over the examples and this guide.

## Reference material

| Topic | Source |
| --- | --- |
| Public, admin and editor components | [Generic UI](Generic_Component_Catalog) · [Admin UI](Admin_UI_Catalog) · [WYSIWYG](WYSIWYG_Editor_UI_Catalog) |
| 1520 official SVG icons and brand assets | [Icons](Icon_Set_Catalog) · [Brand](Brand_Asset_Catalog) |
| Validation targets, source mapping, hashes and screenshot capture settings | [Check manifest](../Tools/check/adlaire-design-contracts.json) |
| Approval and task status | [Work rules](../AGENTS.md) · [GitHub Issues](https://github.com/fqwink/Adlaire-Design-System/issues) |

Deno TypeScript in `TypeScript/` is the implementation source. CSS and JavaScript are generated separately in `Tokens/`, `UI/` and `EditorUI/`. The manifest tracks `Icons/` and `Brand/` through `assetInventory` and document requirements through `documentationGovernance`.

## Generated JavaScript pairs

| Source | Generated output |
| --- | --- |
| `TypeScript/UI/components.ts` | `UI/components.js` |
| `TypeScript/UI/forms.ts` | `UI/forms.js` |
| `TypeScript/UI/content.ts` | `UI/content.js` |
| `TypeScript/EditorUI/wysiwyg.ts` | `EditorUI/wysiwyg.js` |
| `TypeScript/Editor/index.ts` | `EditorUI/editor.js` |

`TypeScript/JavaScript/manifest.ts` reads the target list and `TypeScript/JavaScript/index.ts` checks generated files. Do not edit these outputs directly.

## Working with this repository

Read the [work rules](../AGENTS.md) while checking the worktree and remotes. Run `git fetch backup --prune` and compare `HEAD`, `main` and `backup/main`. Git defaults to pushing the current branch to `backup` and automatically sets up tracking, prunes obsolete references and allows only fast-forward pulls. See the [startup procedure](Master_Spec#作業開始時の同期) for the exact settings.

Run Deno in the pinned local Docker image. Host Deno, Node.js, npm packages, external frameworks, CSS preprocessors and external build configurations are prohibited. Do not add minified or bundled outputs, `dist/` or `build/`. Use JSON for development, build, generation and validation settings. YAML is excluded from those settings.

Run the following from the repository root. Only regenerate after changing sources. Review the resulting CSS, JavaScript and JSON changes.

```sh
sh Tools/check/generate.sh
```

Run both checks on the work branch. Normal checks cover formatting, types, the Deno-backed generated CSS parity check, JavaScript integrity and unit tests. The [sample guide](../Samples/README.md) describes browser requirements and coverage.

```sh
sh Tools/check/check-adlaire-design.sh
sh Tools/check/check-browser.sh
```

Use pull requests and merge commits for `main`. After merging, verify remote branch deletion, synchronize local `main` and remove only the matching merged branch. Run the release check on that revision. It runs the normal checks, then fetches the remote and verifies the Git settings, upstream and revision both before and after the browser checks. It reports stale branches without deleting them.

```sh
sh Tools/check/check-adlaire-design.sh --release-check
```

If a check fails, use the bracketed check name, file and expected value to locate the cause. Fix it and rerun the same check. The [release criteria](Master_Spec#検査結果の判定) require zero known check failures and zero unresolved bugs. Keep the release decision pending if external or visual evidence is missing. Each release check saves a separate Markdown record under `Work/`.

## Visual review and data integrity

Use the [reference screenshot](../Samples/sample-current.png) for visual comparison. Update it only for intentional visual changes, in the same review as the corresponding source or specification. Check the manifest hash, byte size, dimensions and capture settings, then compare the actual rendering.

Use Markdown for documents and reports. Compare identifiers, content, order and references before and after changes or migrations. Keep the original until the saved result has been read back and verified.
