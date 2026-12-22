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

[全体仕様](Docs/Master_Spec) は正本と配布物の区分（Source/output/sample boundary contract）、CSS の構成（CSS target manifest contract）、編集モジュール（Editor runtime module registry contract）と JavaScript の照合（Generated JavaScript integrity contract）を定めます。[索引](Docs/Document_Index) から検査手順を確認できます。

See the [specification](Docs/Master_Spec) for the source and output rules and the [index](Docs/Document_Index) for validation procedures.

[見本の手順](Samples/README.md) に沿って基準画像を比較します。基準画像の変更は、対応する正本や仕様の変更と一緒に確認します。

[Samples/sample-current.png](Samples/sample-current.png) is the Visual Baseline. See the [sample guide](Samples/README.md) for review instructions. Reference screenshot changes require the related source or contract change in the same review unit. The [check manifest](Tools/check/adlaire-design-contracts.json) records the Visual Baseline hash, byte size, Visual Baseline dimensions and Visual Baseline capture procedure.
