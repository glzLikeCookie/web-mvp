# web-mvp 独立运行说明

这个包已经做成可独立运行版本。

## 已修复
- `lib/ask_ai.js` 不再依赖上级目录的 `cloudfunctions/ask_ai/utils/*`
- 评测脚本不再依赖上级目录的 `test/temp.txt`
- 网页端神像与杯象图片保留在 `public/data/img/`
- 去掉了原始 `.env` 中的真实 API Key，改为 `.env.example`

## 启动
1. 复制 `.env.example` 为 `.env` 并填写你的 `DEEPSEEK_API_KEY`
2. 运行 `npm install`
3. 运行 `npm start`
4. 打开 `http://127.0.0.1:5173`

## 目录说明
- `lib/ai_core/`：网页端独立后的 AI 核心依赖
- `public/data/img/`：日常抉择 / 上香供奉页面图片资源
- `eval/temp.txt`：本地评测默认样本
