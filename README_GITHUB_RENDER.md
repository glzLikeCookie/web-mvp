# GitHub + Render 部署版说明

这个目录已经整理成适合独立上传 GitHub 并部署到 Render 的版本。

## 目录用途
- `public/`：前端静态页面与图片资源
- `lib/`：后端会话、日志、AI 生成逻辑
- `data/`：本地开发时的 SQLite 目录（生产不要提交 `sessions.db`）
- `logs/`：本地开发时的 ndjson 日志目录（生产不要提交日志文件）
- `render.yaml`：Render IaC 配置

## 本地运行
1. 复制 `.env.example` 为 `.env`
2. 填写 `DEEPSEEK_API_KEY`
3. 执行：

```bash
npm install
npm start
```

浏览器打开 `http://127.0.0.1:5173`

## GitHub 上传建议
建议把当前 `web-mvp` 目录作为一个独立仓库根目录上传。

### 推荐 `.gitignore`
已内置：
- `node_modules/`
- `.env`
- `data/sessions.db`
- `logs/*.ndjson`

## Render 部署步骤
### 方法一：使用 `render.yaml`
1. 把这个目录上传到 GitHub
2. 在 Render 选择 **New + > Blueprint**
3. 连接 GitHub 仓库
4. Render 会自动识别 `render.yaml`
5. 首次部署后，在环境变量里补充 `DEEPSEEK_API_KEY`

### 方法二：手动创建 Web Service
- Root Directory: 留空（如果仓库根目录就是本项目）
- Runtime: Node
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/api/status`

### 环境变量
- `DEEPSEEK_API_KEY`：必填
- `DATA_DIR=/var/data`
- `LOG_DIR=/var/data/logs`

### 持久化磁盘
必须挂载 Persistent Disk：
- Mount Path: `/var/data`
- Size: 1GB 起步

原因：
- SQLite 会写到 `${DATA_DIR}/sessions.db`
- 日志会写到 `${LOG_DIR}`

## 生产路径约定
代码已改造为支持：
- `DATA_DIR`：SQLite 数据目录
- `LOG_DIR`：日志目录

如果未设置：
- 本地默认写 `./data`
- 日志默认写 `./logs`

## 上线后验证
### 健康检查
访问：
- `/api/status`

### Session 接口
- `GET /api/session?sessionId=...`
- `POST /api/session/init`
- `POST /api/ask`
- `POST /api/report/generate`

## 注意事项
1. 不要把 `.env`、`sessions.db`、`.ndjson` 日志提交到 GitHub
2. Render 免费 Web Service 文件系统是临时的；要保留 SQLite 和日志必须挂 Persistent Disk
3. 如果以后用户量上来，建议把 SQLite 换成 Postgres
