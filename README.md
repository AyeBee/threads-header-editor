# Threads ヘッダー画像ビューアー

Threadsのプロフィール用に、写真を配置して正方形の画像に書き出すブラウザツールです。

[GitHub Pagesで開く](https://ayebee.github.io/threads-header-editor/)

## 使い方

1. 写真を最大4枚選ぶか、プレビューにドロップします。
2. 写真を選んで位置・拡大率・透過率・ぼかしを調整します。写真の重ね順はファイル名をドラッグして変えられます。
3. ガイドで見え方を確認し、1920 × 1920 pxのPNGまたはJPEGを保存します。

写真はブラウザ内で処理され、サーバーには送信されません。表示ガイドはiPhone版Threadsでの見え方の目安で、書き出し画像には含まれません。

## ローカルで動かす

ビルドやパッケージのインストールは不要です。リポジトリのルートでHTTPサーバーを起動します（例：Python 3）。

```sh
python -m http.server 8000
```

[http://localhost:8000/](http://localhost:8000/) を開きます。JavaScriptモジュールを使うため、HTMLを直接開く代わりにHTTPで配信してください。

## ファイル構成

- `index.html`: 画面構成
- `styles/editor.css`: レイアウトと見た目
- `src/editor.js`: レイヤー、編集操作、合成と書き出し
- `src/image-effects.js`: ぼかしとモザイク処理
- `assets/trash-2.svg`: 削除アイコン

## ライセンス

このプロジェクトは [MIT](LICENSE) です。同梱のLucideアイコンには、[元のライセンス表記](THIRD_PARTY_NOTICES.md) が適用されます。
