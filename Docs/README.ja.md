# Adlaire-Design-System 日本語ガイド

[English](README.en.md) · [言語選択](../README.md) · [リポジトリ索引](Document_Index) · [利用条件](../LICENSE)

Adlaire-Design-System はデザインと操作の共通仕様を管理します。当面のリポジトリ名は `Adlaire-Design` です。ソースコードの閲覧・学習に関する条件は [LICENSE](../LICENSE) を確認してください。

## 最初に確認すること

1. [サンプルの説明](../Samples/README.md) を読み、手元のブラウザで [サンプル画面](../Samples/design/index.html) を開きます。業務ダッシュボードの後に部品別の見本があります。
2. [全体仕様](Master_Spec) で CSS と JavaScript の読込順を、[部品対応表](Component_Contract_Matrix) で正本と配布物の関係を確認します。
3. 文書構造、保存、発行、編集履歴は [エディター仕様](Editor_Master_Spec) で確認します。見本やこのガイドと仕様に差がある場合は、仕様を優先します。

## 資料と正本

| 確認したい内容 | 参照先 |
| --- | --- |
| 一般向け部品・管理画面・編集画面 | [汎用 UI](Generic_Component_Catalog) · [管理 UI](Admin_UI_Catalog) · [WYSIWYG](WYSIWYG_Editor_UI_Catalog) |
| 公式 SVG アイコン 1520 個とブランド資産 | [アイコン](Icon_Set_Catalog) · [ブランド](Brand_Asset_Catalog) |
| 検査対象、生成元、ハッシュ、基準画像の撮影条件 | [検査契約](../Tools/check/adlaire-design-contracts.json) |
| 作業の承認と進捗 | [作業規則](../AGENTS.md) · [GitHub Issues](https://github.com/fqwink/Adlaire-Design-System/issues) |

`TypeScript/` の Deno TypeScript が実装の正本です。`Tokens/`、`UI/`、`EditorUI/` の CSS と JavaScript は分けて生成します。`Icons/` と `Brand/` の資産は検査契約の `assetInventory`、文書の対応は `documentationGovernance` で管理します。

## JavaScript の生成元

| ソース | 生成出力 |
| --- | --- |
| `TypeScript/UI/components.ts` | `UI/components.js` |
| `TypeScript/UI/forms.ts` | `UI/forms.js` |
| `TypeScript/UI/content.ts` | `UI/content.js` |
| `TypeScript/EditorUI/wysiwyg.ts` | `EditorUI/wysiwyg.js` |
| `TypeScript/Editor/index.ts` | `EditorUI/editor.js` |

`TypeScript/JavaScript/manifest.ts` が生成対象を読み込み、`TypeScript/JavaScript/index.ts` が配布物を照合します。生成物を直接編集しないでください。

## 作業と検査

[作業規則](../AGENTS.md) を読む際に作業ツリーとリモートを調べ、`git fetch backup --prune` の後に `HEAD`、`main`、`backup/main` を比較します。既定の送信先は `backup` です。追跡先の自動設定、不要な追跡参照の整理、早送り限定の取得、現在のブランチの送信を使います。Git 設定の値は [全体仕様の開始手順](Master_Spec#作業開始時の同期) にあります。

Deno はローカル Docker の固定版イメージ内で実行します。ホストの Deno、Node.js、npm 互換パッケージ、外部フレームワーク、CSS プリプロセッサ、外部ビルド設定は使用しません。圧縮・結合した配布物や `dist/`、`build/` は作成しません。開発・ビルド・生成・検査の構造化設定は JSON に統一し、YAML を使いません。

リポジトリ直下で実行します。正本を変更した場合に限り、最初に生成処理を実行し、CSS・JavaScript・検査用 JSON の差分を確認します。

```sh
sh Tools/check/generate.sh
```

作業ブランチで通常検査とブラウザ検査を実行します。通常検査では書式、型、生成物の一致、単体テストを確認します。ブラウザの要件と検査範囲は [サンプルの説明](../Samples/README.md) を参照してください。

```sh
sh Tools/check/check-adlaire-design.sh
sh Tools/check/check-browser.sh
```

`main` への変更は PR とマージコミットを使います。マージ後はリモートの作業ブランチの自動削除を確認し、ローカルの `main` を同期します。該当するマージ済みブランチだけを整理してからリリース検査を実行します。リリース検査は通常検査に加え、ブラウザ検査の前後でリモートを取得し、Git の設定、追跡先と対象コミットを再確認します。残存ブランチを報告し、自動削除は行いません。

```sh
sh Tools/check/check-adlaire-design.sh --release-check
```

検査が失敗したら、先頭の角括弧にある検査名、対象ファイル、期待値を確認し、原因の修正後に同じ検査を再実行します。[リリースの判定条件](Master_Spec#検査結果の判定) に従い、検査失敗と既知の未解決不具合がどちらもゼロであることを確認します。外部照合や目視の根拠が不足する場合は配布判定を保留します。リリース検査は `Work/` に実行ごとの Markdown 記録を残します。

## 表示とデータの保全

[基準画像](../Samples/sample-current.png) は目視確認に使います。意図した表示変更がある場合だけ、対応するソースや仕様と同じレビューで画像を更新します。検査契約のハッシュ、バイト数、寸法、撮影条件を照合し、実際の画面も比較します。

ドキュメントと報告書は Markdown に統一します。変更や移行の前後で識別子、内容、順序、参照先を照合します。保存先から読み戻して一致を確認できるまでは、原本を維持します。
