# Adlaire-Design-System

[日本語ガイド](Docs/README.ja.md) · [English guide](Docs/README.en.md) · [利用条件 / License](LICENSE)

Adlaire-Design-System は、デザイントークン、UI 部品、構造化エディターを管理するフロントエンド基盤です。当面のリポジトリ名は `Adlaire-Design` です。

Adlaire-Design-System is the frontend foundation for design tokens, UI components and the structured editor. The current repository name is `Adlaire-Design`.

[全体仕様 / Specification](Docs/Master_Spec) · [索引 / Index](Docs/Document_Index) · [Editor](Docs/Editor_Master_Spec) · [検査契約 / Checks](Tools/check/adlaire-design-contracts.json)

## 正本と配布物 / Sources and outputs

| Source | Generated output |
| --- | --- |
| `TypeScript/UI/components.ts` | `UI/components.js` |
| `TypeScript/UI/forms.ts` | `UI/forms.js` |
| `TypeScript/UI/content.ts` | `UI/content.js` |
| `TypeScript/EditorUI/wysiwyg.ts` | `EditorUI/wysiwyg.js` |
| `TypeScript/Editor/index.ts` | `EditorUI/editor.js` |

[Docs/Master_Spec](Docs/Master_Spec) defines the Source/output/sample boundary contract, CSS target manifest contract, Editor runtime module registry contract and Generated JavaScript integrity contract. [Docs/Document_Index](Docs/Document_Index) lists Deno format target coverage, Deno unit test target coverage and the Deno-backed generated JavaScript integrity check.

[Samples/sample-current.png](Samples/sample-current.png) is the Visual Baseline. See the [sample guide](Samples/README.md) for review instructions. Reference screenshot changes require the related source or contract change in the same review unit. The [check manifest](Tools/check/adlaire-design-contracts.json) records the Visual Baseline hash, byte size, Visual Baseline dimensions and Visual Baseline capture procedure.
