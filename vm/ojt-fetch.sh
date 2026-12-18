#!/bin/bash
# 產投課程快篩 train.cathome.tw・每天抓勞動部在職訓練網的產投課程（跑在 s591-engine VM：台灣機房 IP）
# 為什麼在 VM：ojt.wda.gov.tw 擋國外機房，GitHub Actions 拿不到頁面。
# 做的事：clone 公開倉庫 ojt-data → node fetch.mjs（單線、每筆隔 1 秒）→ build.mjs（0 筆或缺欄位會中止）→ 有變才推 main。
# 這台只有一把「只能寫 ojt-data」的部署金鑰 ~/.ssh/ojt_deploy，沒有其他權杖；失敗由 GitHub 每日檢查（資料超過 2 天沒更新）推 Discord。
set -euo pipefail
cd "$(dirname "$0")"
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/ojt_deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
rm -rf repo
git clone -q --depth 1 git@github.com:catpawwedding/ojt-data.git repo
cd repo
node fetch.mjs
OUT=data.json node build.mjs
git add data.json raw.json
if git diff --cached --quiet; then echo "沒有變化"; exit 0; fi
git -c user.name=s591-engine -c user.email=vm@users.noreply.github.com commit -qm "產投課程 $(TZ=Asia/Taipei date +%F)（VM 台灣出口）"
git push -q origin main
echo "OK 已推 ojt-data"
