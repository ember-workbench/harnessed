#!/usr/bin/env bash
set -euo pipefail

pnpm build
pnpm guide:build
mkdir -p _site/media
cp -R docs/site/. _site/
cp docs/media/*.gif _site/media/
npx -y @skillsaw/cli@0.6 publish tree --assets files --out _site/docs
mkdir -p _site/guide
cp -R docs-app/dist/. _site/guide/
# Pages sends deep links to the guide router.
cp docs-app/dist/index.html _site/404.html
