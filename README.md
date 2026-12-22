# Rickhouse

A personal bourbon app for iPhone: new releases, award winners, my shelf, ratings and a wish list.

- **Your data stays on your phone.** Bottles, photos, notes and wishes are never uploaded. Use Home > Back up my data to keep a copy.
- **New releases** come from the State of Iowa's [Iowa Liquor Products](https://catalog.data.gov/dataset/iowa-liquor-products) list ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), shortened and tidied by `scripts/update_releases.py`. A GitHub job runs it once a day. Store barrel picks, gift packs, minis and creams are left out.
- **Breaking Bourbon** is only linked to. Its terms do not allow automated reading without written permission.
- **Label photos** are read on the phone by [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0, in `ocr/`) and matched to `data/catalog.json`, which the daily job builds from the same Iowa list. Photos are never uploaded.
- **Award winners** are entered by hand in `data/top.json`.

Plain HTML, CSS and JavaScript, with no build step. Tests: `node --test tests/*.mjs`.

Fonts: Barlow and Barlow Condensed, SIL Open Font License (`fonts/LICENSE.txt`).
