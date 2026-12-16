# SilverBullet 日本語版の使い方と保守

[Keitinn/silverbullet の `ja` ブランチ](https://github.com/Keitinn/silverbullet/tree/ja) は、[SilverBullet](https://github.com/silverbulletmd/silverbullet) の非公式な日本語化フォークです。上流の英語版を確認するには `main` を使います。配布時も [MIT ライセンスと著作権表示](../LICENSE.md) をそのまま添付してください。

## 日本語と英語の切り替え

通常のブラウザでは日本語で開きます。管理画面とエディタで **English** を押すと原文に、**日本語** を押すと日本語に戻ります。どちらも 1 クリックで、再読み込みは不要です。ボタンには切り替え先の言語が表示されます。

- 選択はブラウザの `localStorage` の `silverbullet.ui.language` に `ja` または `en` として保存します。同じオリジンで次に開いた画面にも適用されます。サーバーや Markdown には保存しません。
- 公式ドキュメントの英語名で探せるよう、コマンドパレットの項目名は英語のままです。検索対象・実行するコマンド・キーバインドを変更しません。
- 自動ブラウザ（`navigator.webdriver`）で表示言語が未設定の場合は、翻訳もボタンの追加も行いません。自動テストで言語切り替えを確認する場合は、先に `localStorage` に `en` または `ja` を明示します。

## 変更範囲

既存コードの差分は各起動ファイルの初期化用 import だけです。各画面の描画と認証は上流に任せ、翻訳は [client/i18n/](../client/i18n/) にまとめています。

| 画面 | 起動箇所 | 辞書（[dictionaries/](../client/i18n/dictionaries/)） |
| --- | --- | --- |
| 管理画面 `/.dashboard` と管理画面ログイン | `client/dashboard/mount.tsx` | `dashboard.ja.json`、`auth.ja.json` |
| 初回セットアップ `/.setup` | `client/dashboard/setup.tsx` | `setup.ja.json` |
| スペースごとのログイン | `client/dashboard/auth.tsx` | `auth.ja.json` |
| 中央ログイン | `client/dashboard/central.tsx` | `auth.ja.json` |
| エディタ | `client/boot.ts` | `editor.ja.json` |

`MutationObserver` で Preact の再描画も検知します。日本語の訳語から英語を逆引きするのではなく、変更前の原文を使います。未登録または利用者データと区別できない文字列は原文のままにします。外部認証先、端末の認可画面、移行専用画面、ブラウザ標準の確認ダイアログはこの方式の対象外です。

## 未訳の探し方と追加方法

1. 架空データだけを入れた検証用スペースで、日本語表示のまま未訳箇所を探します。英語に戻し、開発者ツールの「要素」で表示位置と、文字が直接のテキストノードか属性かを確認します。ページ全体や入力値を採取して辞書にしないでください。
2. 元の TSX で、表示内容が利用者やプラグから来た値でなく、固定ラベルであることを確認します。例えば [アクセス権限の表](../client/dashboard/components/AccessGrid.tsx) では、列見出しは固定ですが、行見出しとチェックボックスの `aria-label` には利用者名が含まれます。
3. 対応する JSON 配列から同じセレクタとフィールドのルールを探し、`messages` に原文と訳語を追加します。ルールがなければ狭いセレクタで追加します。次は書式例です。既存のルールと重複させないでください。

```json
{
  "selector": "#root .sb-access-grid thead th[scope=col]",
  "field": "text",
  "messages": {
    "Read": "読み取り",
    "Write": "書き込み"
  }
}
```

4. `field` は `text`、`placeholder`、`title`、`aria-label` のいずれかです。原文は句読点・大文字小文字も含めて合わせます。件数や進捗率が変わる場合、辞書に汎用の部分一致を入れず、画面と要素を限定し、全文の形式と数値範囲を検証する処理を追加します。
5. 同じ語を含むページ名・利用者名・本文・コード・入力値が変わらないテストも追加します。日本語と英語を往復し、画面遷移や再描画を繰り返して二重置換、ボタンの重複、文字のはみ出しがないか確認してください。

[SilverBullet Notion DB](https://github.com/Keitinn/silverbullet-notion-db) を追加対象にする場合は専用の JSON とその固定 UI だけを識別する処理を用意します。ビュー名やレコード、列名、パスは翻訳しません。親ページの監視は iframe 内に届きません。ZIP 取り込みのような別文書は、拡張側の同意のある専用の入口で扱い、全 iframe や Markdown 本文に監視範囲を広げないでください。

## ビルドと検証

Node.js は [`.nvmrc`](../.nvmrc) の指定、Rust は rustup の stable を使います。対象は CLI の `sb` ではなくサーバーの `silverbullet` です。検証スクリプトは Python 3 の標準ライブラリだけを使います。

```sh
git switch ja
npm ci
make build-rs
python3 scripts/verify-ja-binary.py
npx playwright install chromium
npx vitest run client/i18n
npx playwright test --config=playwright.ja.config.ts
```

[`make build-rs`](../Makefile) はフロントエンドを生成後、Rust の release ビルドで資産を `target/release/silverbullet` に埋め込みます。デバッグビルドはディスク上のファイルを読むため、埋め込みの検証には使えません。

[単体配信の検証](../scripts/verify-ja-binary.py) は空の一時ディレクトリへ実行ファイルだけをコピーし、架空のスペースで起動します。HTTP で配信された JS とビルド直後の JS を、分割されたチャンクも含めバイト単位で比較します。さらに 5 つの入口で言語ボタンの識別子と辞書の日本語があることを調べます。これはブラウザでの描画確認とは別の検査です。別の場所にある実行ファイルは `--binary`、比較する `client_bundle` の場所は `--bundle` で指定できます。

既存テストは次の 4 系統を、上流の同一コミットと日本語版で別々に実行します。結果は失敗と未実行を区別します。例えば `make test` が Vitest で止まった場合は Rust テストを実行したことになりません。

```sh
make test
make test-browser
make test-e2e
make test-e2e-release
```

日本語の画面例を更新するときだけ `JA_SCREENSHOTS=1 npx playwright test --config=playwright.ja.config.ts` を実行し、`docs/ja-l10n-images/` に保存される画像を確認します。実在のアカウント・認証情報や個人データを写さないでください。

## GitHub Actions から入手する

フォークで Actions を有効にする際は、上流から引き継いだ `CI`（`ci.yml`）を無効にした状態で運用してください。上流の `main`・タグ・手動実行には公開処理が含まれます。日本語版に公開用のシークレットは不要です。

[SilverBullet Japanese binaries](../.github/workflows/ja-build.yml) は `Keitinn/silverbullet` の `ja` への push と `ja` 宛てのプルリクエストが対象です。この手順書・検証記録・画面例だけの push では再ビルドしません。GitHub の手動実行ボタンはワークフローが既定ブランチにもある場合だけ使えます。

| 配布先 | ランナー | 成果物名 |
| --- | --- | --- |
| Linux x86_64 | ubuntu-24.04 | `silverbullet-ja-linux-x86_64` |
| Linux arm64 | ubuntu-24.04-arm | `silverbullet-ja-linux-arm64` |

各ランナーでネイティブビルドし、`client_bundle` を元の場所から退避して単体配信を検証します。Linux x86_64 では追加で日本語 UI と上流の release 版のブラウザテストを実行します。Linux は GNU/glibc 環境向けで、完全静的リンクではありません。macOS arm64 は GitHub Actions では実行しません。必要な場合は Apple Silicon Mac で上記のローカルビルド手順を実行してください。ローカルビルドでは開発者署名・公証を行いません。

対象の Actions 実行の **Artifacts** から該当する成果物を取得して展開します。保存期間は 14 日です。以下は Linux x86_64 の例です。チェックサムに問題がなければ、新しいディレクトリで展開してください。

```sh
shasum -a 256 -c silverbullet-ja-linux-x86_64.tar.gz.sha256
tar -xzf silverbullet-ja-linux-x86_64.tar.gz
./silverbullet -L 127.0.0.1 -p 3000 ./demo-data
```

## 上流の更新を取り込む

作業ツリーが空で、`origin` が自分のフォークを指していることを先に確認します。初回だけ `git remote add upstream https://github.com/silverbulletmd/silverbullet.git` で上流を登録します。

```sh
git status --short
git remote -v
git fetch origin
git fetch upstream main
git switch main
git merge --ff-only origin/main
git merge --ff-only upstream/main
git switch ja
git merge --ff-only origin/ja
git merge main
git diff --stat main...HEAD
git diff main...HEAD -- LICENSE.md Makefile client/boot.ts client/dashboard/
```

`main` の fast-forward ができなければ強制更新せず、独自コミットが混ざっていないか調べます。起動箇所の競合は上流の処理を優先し、初期化 import だけを再適用します。[ビルドの入口](../build/build_client.ts) が変わっていないか確認し、上記のビルド・検証と辞書の見直しを行います。DOM 構造だけが変わった場合、Git が競合しなくても翻訳が外れるためです。

テスト結果と差分を確認後、フォークにだけ `git push origin main` と `git push origin ja` を実行します。上流への push やプルリクエストは不要です。

## 画面例

Linux x86_64 の単一バイナリを一時ディレクトリから起動し、Chromium で撮影しました。データはすべて架空です。スペース名の `Save` とユーザー名・ページ名の `Users` は、UI と同じ英単語が利用者データとして使われたときも翻訳されない例です。

| 初回セットアップ | ログイン |
| --- | --- |
| ![初回セットアップの管理者アカウント入力画面](ja-l10n-images/setup.png) | ![中央ログインのユーザー名・パスワード欄](ja-l10n-images/login.png) |
| **スペース一覧** | **アクセス権の設定** |
| ![日本語の管理画面と原文のスペース名 Save](ja-l10n-images/spaces.png) | ![日本語の権限見出しと原文のユーザー名 Users](ja-l10n-images/permissions.png) |
| **エディタのページ複製ダイアログ** | **英語名でのコマンド検索** |
| ![キャンセルボタンと原文の入力値・コード・パス](ja-l10n-images/editor.png) | ![Navigate: Page Picker の検索結果](ja-l10n-images/palette.png) |
