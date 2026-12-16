# 日本語版の検証記録

- 上流比較: `silverbulletmd/silverbullet` の `0f2f4ea6bac34e75f58f4a80a289cf879495c4de`。`1897d769` を含む。
- 日本語化コード: [`c348d72`](https://github.com/Keitinn/silverbullet/commit/c348d721927a82b590da995e6e865e0038d50f69)。既存の起動ファイル 5 個に各 1 行の import のみを追加した。`LICENSE.md`、`Makefile`、既存の Actions ファイルに差分なし。
- Linux x86_64、Node.js 24.24.0、Rust 1.100.1。ブラウザは Playwright 経由の Chromium 158.0.8127.0。Playwright 指定の配布元が HTTP 403 を返したため、ローカルではこの代替 Chromium を使用した。GitHub Actions は Playwright 指定版を使用する。

## 日本語 UI

`npx vitest run client/i18n`:

```text
Test Files  1 passed (1)
     Tests  10 passed (10)
```

`npm run check` は終了コード 0（`tsc --noEmit && tsc -p tsconfig.e2e.json`）。

### ブラウザ

Linux x86_64 の release バイナリを別ディレクトリから起動し、`JA_SCREENSHOTS=1 npx playwright test --config=playwright.ja.config.ts` で 3 件成功。[撮影した 6 画面](ja-l10n-images/)は架空のデータのみ。管理画面の検索・権限表とエディタの再描画を繰り返し、日本語・英語の 1 クリック切り替え、原文検索によるコマンドの実行、同名のページ・入力・Markdown の保護を確認した。

```text
PASS Dashboard: isolated binary, setup, sign-in, one-click JA/EN, filter and ACL rerenders; Save/Users unchanged
PASS editor: English command executed in Japanese UI; protected content unchanged, only intentional edit saved
PASS local login: Dashboard and per-space Japanese forms, name and username unchanged, editor opened
3 passed (18.3s)
```

既存の英語版 release テスト（`npx playwright test --project=release`）も同じ単一バイナリで `2 passed (14.1s)`。既存テストのファイルは変更していない。

## 単一バイナリへの埋め込み

Linux x86_64 で最終コードの `make build-rs` が終了コード 0。クラウドでは tsx の CLI が必要とする Unix ソケットを作成できないため、ローカルの npm 実行シェルだけで同じスクリプトを `node --import tsx` として呼び出した。`Makefile` とソースにはこの回避策の変更を入れていない。

```text
Finished `release` profile [optimized] target(s) in 7m 27s
Built: target/release/silverbullet
PASS auth.js: Japanese UI
PASS central.js: Japanese UI
PASS client.js: Japanese UI
PASS dashboard.js: Japanese UI
PASS setup.js: Japanese UI
PASS 74 JavaScript files match the isolated release binary
```

上の 5 つの入口の出力では各ファイルの SHA-256 を省略した。検査はバイナリだけを空の作業ディレクトリに持ち出して起動し、HTTP 配信された JS 74 ファイルを生成物とバイト単位で比較した。検証した Linux バイナリの SHA-256: `d5c8cc1258f279a9e1306a344ba58606518c60f7733d1d4d7b221addb977001a`。日本語化前の公式 Edge バイナリを同じ検査にかけると、`auth.js: missing language switch or auth translations` で失敗した。

## 既存テストと上流比較

| 実行 | 実結果 |
| --- | --- |
| 日本語版 `make test`（初回） | `Test Files 2 failed \\| 546 passed (548)`、`Tests 2 failed \\| 5755 passed (5757)`、`Errors 15 errors`。Vitest で止まり、同コマンドの Rust 工程は未到達。 |
| 日本語版 `vitest run --maxWorkers=2`（最終コード） | `Test Files 1 failed \| 547 passed (548)`、`Tests 1 failed \| 5758 passed (5759)`。失敗は `data_block_preview.test.ts:133`。 |
| 改変していない上流、資産をビルドして `vitest run --maxWorkers=2` | `Test Files 547 passed (547)`、`Tests 5749 passed (5749)`。別の単独反復では `block_directive.test.ts` で `Error: no block directive`（62 行目）を再現。 |
| `data_block_preview.test.ts` の単独再試行 | 上流・日本語版ともに `Tests 17 passed (17)`。全体実行の失敗を打ち消すものではない。 |
| 日本語版 `make test-browser`（初回） | `4 failed`、`35 passed (3.0m)`。 |
| 改変していない上流の `make test-browser` | `3 failed`、`36 passed (2.4m)`。 |
| 日本語版の既存 Chromium E2E（`npx playwright test --project=chromium --workers=2`） | `6 failed`、`122 passed (11.5m)`。管理画面のホスト名設定、HTTP ログイン、履歴、MCP 操作の表示、オフライン保存、最近の変更の 6 ケース。 |
| 日本語版 `cargo test --workspace --all-features` | `multi_serves_on_unix_socket` が `server did not boot in time`、当該スイート `16 passed; 1 failed`。このクラウドでは Python の `socket.socket(AF_UNIX)` でも `PermissionError: [Errno 1] Operation not permitted`。 |

Unix ソケットの 1 件を除いて Rust を再実行した場合も、`silverbullet-server --lib` が `1466 passed; 150 failed; 2 ignored`。改変していないリビジョン管理処理などで `auto-commit not allowed for this repo`、`fatal: not a git repository` が出た。こちらは原因を特定できていない。

Chromium E2E では `getaddrinfo EAI_AGAIN team.localhost`、`net::ERR_EMPTY_RESPONSE`（`http.test`）、履歴関連の期待値の不一致、オフライン編集の保存確認エラーなどが出た。同じクラウドで既存 6 ケースだけを選び、改変していない上流のフロントエンド資産と同じ Rust デバッグバイナリで再試行したときも `6 failed`。同じテストが失敗したことを示すが、すべてのエラー箇所や根本原因まで一致したという意味ではない。

初回の Vitest では `block_directive.test.ts`、`baked_section.test.ts` と、ObjectIndex の `Event hook is not initialized` が出た。ブラウザ側は `pointer-preview.test.ts` の 66・98・215 行の失敗が上流と共通。238 行のケースはフォークで翻訳処理を起動しない最終コードでも個別に失敗し、同クラウドでの単独上流実行では成功した。この差の原因は未確定であり、既存テストがすべて通った、または全失敗が上流原因だとは判断していない。

## Notion DB 拡張との互換性

[Notion DB `55efdf1`](https://github.com/Keitinn/silverbullet-notion-db/commit/55efdf12a6fdf4fd80a318936d967c10784fb00d) を変更せず、同じ release バイナリに入れた架空のスペースで検査した。既存スイートの `acceptance/run`、`acceptance/run-saved.sh`、`acceptance/run-phase-c.sh`、`import/run`、`multi-user/run`、`lua/run-form`、`lua/run-edit` はすべて終了コード 0。Importer 単体テストも `tests 16 / pass 16 / fail 0`。日本語モードの追加検査 2 件も終了コード 0 で、次を確認した。

```text
PASS Notion DB: Users, Save, Username, Spaces, Settings, Sign in preserved; hub and record byte-identical after JA/EN/JA toggles
PASS Notion DB: cell 120 → 147; no other Markdown bytes changed
PASS Notion DB: English palette search, database creation, Save record creation and reload
PASS Japanese overlay active before ZIP import
PASS production Notion ZIP: data-only database definition; no generated Library files
PASS production Notion ZIP: replay detected existing destination and retained original bytes
```

## GitHub Actions

[日本語版ビルドと Linux 成果物](https://github.com/Keitinn/silverbullet/actions/runs/49686580319)。日本語ビルドの GitHub Actions は Linux x86_64 と Linux arm64 のみで実行する。フォーク側で上流 `CI` を設定から手動で無効化した。残り 4 個の上流 YAML はワークフローとして当該フォークでは登録されていなかった。上流の YAML 自体は編集していない。

- [Linux x86_64 成果物](https://github.com/Keitinn/silverbullet/actions/runs/49686580319/artifacts/16949945860): 成功。単体配信と、日本語・英語の release ブラウザテストを含む。
- [Linux arm64 成果物](https://github.com/Keitinn/silverbullet/actions/runs/49686580319/artifacts/16949030984): 成功。単体配信の検証を含む。
- macOS arm64: GitHub Actions のジョブは開始前にキャンセル済み。日本語版ワークフローの対象から削除したため、今後は実行しない。実機ビルドの結果は下記。

## macOS arm64 実機

Apple Silicon の MacBook Air（macOS 27.2.1）で、日本語版 `0f5f004e` をビルドし、配布物を確認した。開発者署名・公証は行っていない。

```text
Finished release profile [optimized] target(s) in 6m 19s
Built: target/release/silverbullet
Mach-O 64-bit executable arm64
PASS 74 JavaScript files match the isolated release binary
```

指定の Node.js 24.13.0 で型チェックは終了コード 0、日本語ウィジェットの単体テストは `10 passed`。Mac に既に入っていた Node.js 26.13.1 ではテスト環境の localStorage 初期化で 10 件失敗したため、テストは指定版を一時領域に置いて再実行した。既存の英語版 release E2E は `2 passed (5.4s)`。日本語 E2E は当初 `1 failed / 2 passed`。エディタのテストが文末へ移動するキーを Mac で `Command+↓` にするだけの修正（[`e38dd26`](https://github.com/Keitinn/silverbullet/commit/e38dd26b47c153d99724081eb30182bc8e2a9c6a)、製品コード変更なし）を取得して実機で再実行し、`3 passed (10.6s)`。型チェックも終了コード 0。
