# Adlaire-Design-System 見本の確認手順

当面のリポジトリ名は `Adlaire-Design`。`Samples/` は表示と動作を確認するための資料である。仕様は [全体仕様](../Docs/Master_Spec) と各カタログ、実装は `TypeScript/` が正本となる。変更箇所は [部品対応表](../Docs/Component_Contract_Matrix) から探す。

## ファイルの役割

| 場所 | 役割 |
| --- | --- |
| `Samples/design/index.html` | 業務ダッシュボードと部品別の見本 |
| `Samples/design/sample.css` | 見本専用の配置 |
| `Samples/design/sample.js` | 見本専用の表示と状態切り替え |
| `Samples/sample-current.png` | 目視確認用の基準画像 |
| `Tokens/`、`UI/`、`EditorUI/` | TypeScript から生成した配布物。変更は正本に加え、リポジトリ直下で `sh Tools/check/generate.sh` を実行する。 |
| `Icons/`、`Brand/` | 公式アイコンとブランド資産 |

見本の補助 CSS と JavaScript は上記の2本に限る（Generated output placement contract）。正本・生成物・見本の区分（Source/output/sample boundary contract）に従い、見本の変更から製品の仕様やトークンの値を決めない。

## 目視確認の手順

1. 公式アイコン 1,520 件のうち、見本が参照する異なるファイルは 125 件。件数と別名の扱いは [アイコンカタログ](../Docs/Icon_Set_Catalog) を参照する。
2. 新しいブラウザプロファイルで `Samples/design/index.html` を開く。画面は 1440 × 1440、倍率 100%、デバイス倍率 1 とし、ブラウザの種類・版、フォント、スクロールバーの有無も記録する。
3. 先頭位置、フォントと初期表示画像の読み込み、モーダルが未起動であることを確かめる。静的なパネルと通知は初期状態を保ち、操作前に撮影する。
4. 保存済み画像のハッシュ・寸法検査と、同じ条件での今回の表示比較を分けて記録する。撮影倍率や環境の違いを確認し、意図した変更理由と比較結果が揃った場合だけ基準画像を更新する。

## 基準画像（Visual Baseline）

[検査契約](../Tools/check/adlaire-design-contracts.json) は `Samples/sample-current.png` のハッシュ、バイト数、寸法（Visual Baseline dimensions）、撮影手順（Visual Baseline capture procedure）、対象画面と必須文言を記録する。基準画像の変更は、表示を変えた見本、カタログ、トークン、CSS、JavaScript、検査などと同時にレビューする。

## 確認範囲

最初の業務ダッシュボード（Product adoption surface）で実際の組み合わせを確認し、続いて概要、トークン、部品、複合入力とデザインシステムの操作、管理画面、編集画面、アイコン、ブランド、運用品質の順に見る。

| 分野 | 参照先 | 確認内容 |
| --- | --- | --- |
| 汎用部品 | [部品一覧](../Docs/Generic_Component_Catalog) | カード、状態、フォーム、複合入力、コンテンツ、Layout System v2、重ね表示、Git・クラウド連携 |
| 管理画面 | [管理 UI](../Docs/Admin_UI_Catalog) | 状態、操作の優先度、モバイル配置、操作結果の表示（operational feedback） |
| 編集画面 | [編集 UI](../Docs/WYSIWYG_Editor_UI_Catalog) | 本文、ツールバー、モバイルシート、スラッシュメニュー（slash menu）、保存・ロック・提案の状態（save/lock/suggestion states） |
| アイコン | [分類と使い方](../Docs/Icon_Set_Catalog)、`Icons/` | 公式 SVG アイコン 1520 件から選んだ例と分類 |
| トークン・ブランド | `Tokens/`、`Brand/`、[ブランド資産](../Docs/Brand_Asset_Catalog) | 配色、背景、レイアウト値とブランド資産 |

## 読み込みと操作

[全体仕様](../Docs/Master_Spec) の公開 CSS に続けて `EditorUI/wysiwyg.css`、`Samples/design/sample.css` を読み込む（Sample asset/load contract）。次に `UI/components.js`、`UI/forms.js`、`UI/content.js`、`EditorUI/editor.js`、`EditorUI/wysiwyg.js`、`Samples/design/sample.js` を順に読み込む。JavaScript public surface contract に従い、結合せずに各ファイルを使用し、編集処理は `window.AdlaireEditor` から確認する。

ID の重複、ARIA の参照先、タブとパネルの関係を調べる。ページ内リンク、履歴移動、直接のリンクで現在位置が一致することを確認する。外観切り替えの例はボタンの状態表示を示す。ページ全体の配色は変更しない。

## 更新時の確認

- 仕様の不足が判明したら、正本や担当カタログを先に更新する。`Docs/Document_Index` と `Tools/check/check-adlaire-design.sh` の同期も確認する。
- 見本の HTML、CSS、JavaScript に npm、結合、圧縮、CSS プリプロセッサを導入しない。業務利用例のために配布物や製品データの契約を増やさない。
- 見本専用の状態切り替えは `data-sample-*`、製品の操作は `data-adlaire-*` を使う。重ね表示（overlay visibility）、進捗値の変化（progress value changes）、編集画面の読み取り専用・ロック・アクセシビリティ・保存状態を確認する。

## ブラウザ回帰検査

リポジトリ直下で `sh Tools/check/check-browser.sh` を実行する。既定は macOS 版 Microsoft Edge。別の Chromium 系ブラウザは `BROWSER_BIN` に実行ファイルのパスを指定する。ローカル Docker でテストを変換し、一時プロファイルとサンプルの一時コピーを使用する。

320、375、480、481、768、769、1024、1440 px でページ幅、入力、コピー、並べ替え、フォーカス、サイズ変更、エディターの操作制限を確認する。768 px では動きの低減、1024 px では強制色が実際に有効かを判定する。実機のタッチ操作、支援技術の読み上げ、基準画像との目視比較は別途確認する。
