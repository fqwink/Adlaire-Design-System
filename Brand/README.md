# Adlaire-Design-System ブランド資産の使い方

当面のリポジトリ名は `Adlaire-Design`。ブランド資産は `Brand/` で管理する。許可する形式と照合方法は [ブランド資産カタログ](../Docs/Brand_Asset_Catalog) で確認する。

## 利用できる形式

| 種類 | 形式 | ファイル名 |
| --- | --- | --- |
| ロゴ | SVG | `adlaire-logo-<name>.svg` |
| ブランド画像 | PNG / WebP | `adlaire-image-<name>.png`, `adlaire-image-<name>.webp` |
| OGP 画像 | PNG / WebP | `adlaire-ogp-<name>.png`, `adlaire-ogp-<name>.webp` |
| ブランド専用アイコン | SVG | `adlaire-icon-<name>.svg` |
| 説明用の図版 | SVG / PNG / WebP | `adlaire-brand-<name>.<ext>` |

JPG、JPEG、GIF、PDF、AI、PSD、EPS は使用しない。

## 登録済みの資産

| ファイル | 用途 |
| --- | --- |
| `adlaire-logo-primary.svg` | 基本ロゴ |
| `adlaire-logo-mark.svg` | 小型マーク |
| `adlaire-ogp-default.png` | 既定の OGP 画像 |
| `adlaire-image-brand-overview.webp` | ブランド概要図 |

## 書体の試作原稿

Adlaire Group の5書体は [原稿の登録条件](../Docs/Brand_Asset_Catalog#書体原稿の登録条件) に従って管理する。比較には [Sans・Round・Serif](adlaire-brand-type-abc.svg) と [Mono・Display](adlaire-brand-type-de.svg) の図版を使う。字形と送り幅の編集には [字形原稿](adlaire-type-sources.json) を使い、収録対象と試作の有無は [文字台帳](../Docs/Master_Spec#書体の文字台帳) で確認する。

原稿を変更するときは変更前後の字形 ID、台帳番号、書体、座標、送り幅、参照先を照合する。[737文字版の原稿照合](../Docs/Brand_Asset_Catalog#737文字版の原稿照合) に従い、比較用の図版2点と [8文字版](../Docs/Master_Spec#共通8文字の生成試験)・[32文字版](../Docs/Master_Spec#共通32文字の生成試験)・[64文字版](../Docs/Master_Spec#共通64文字の生成試験)・[513文字版](../Docs/Master_Spec#共通513文字の生成試験) の出力を保管する。

リポジトリ直下で `sh Tools/check/generate.sh --typography` を実行すると、ローカル Docker で原稿第5版から5書体の [共通737文字版](../Docs/Master_Spec#共通737文字の生成試験)（0.005）を生成する。成功時は `typography-ok` に続いて保存先が表示される。試作 TTF は `Work/` に保存し、ブランド資産や既定のスタイルには含めない。

表示確認には [共通試験文](../Docs/Master_Spec#書体の共通試験文) の全14行と補足7文字を使う。12・14・16・24・48 px で社名、書体名、数字と記号、似たかなや漢字を比べる。Mono では表の縦棒が両行とも半角換算で 0・7・14 列になることを確認する。第三者校正と対象環境での確認は [社内評価](../Docs/Master_Spec#書体の検収と復旧) で判定する。

### 固定文言の確認

[固定文言の表示試験](../Docs/Master_Spec#固定文言の表示試験) では、[見本](../Samples/design/index.html) の本文と属性を出現箇所ごとに確認する。全角空白と半角空白の幅を測り、未収録の「東京」が別の書体で表示されても収録数に加えない。

### 737文字版の確認

[737文字版](../Docs/Master_Spec#共通737文字の生成試験) の比較には、保管した原稿第4版、比較用の図版2点、TTF 0.004 の5本と照合値を使い、[原稿の差分](../Docs/Brand_Asset_Catalog#737文字版の原稿照合) を確認する。

0.005 の検査では [操作文言と記号](../Docs/Master_Spec#操作文言と記号の表示試験) に従い、「取消」を収録対象、「東京」を未収録の対照例とする。[サイズ別の校正](../Docs/Master_Spec#サイズと描画位置の比較) では、同じ表示条件で旧版と新版を並べて確認する。

## 管理範囲

ブランド資産と UI 部品は個別に管理する。汎用の公式アイコンは `Icons/` と [アイコンカタログ](../Docs/Icon_Set_Catalog) を参照する。見本は表示の確認に用いる。
