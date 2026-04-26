# 慢病用药小管家

这是一个轻量级慢病用药管理网页应用，包含个人用药计划、药箱库存、疗程预警、药品说明书摘要、复诊提醒和 DeepSeek 健康问答服务。

## 本地 HTTPS 运行

在项目目录运行：

```bash
cd chronic-disease-manager
cp .env.example .env
# 编辑 .env，填入你的 DEEPSEEK_API_KEY
python3 server.py
```

浏览器访问：

```text
https://localhost:8443/
```

当前目录内的 `cert.pem` 和本地 `key.pem` 用于本地演示。`key.pem` 不应提交到公开仓库；如需重新生成本地证书，可运行：

```bash
openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 365 -subj "/CN=localhost"
```

浏览器可能提示证书不受信任，接受后即可访问。

## 功能说明

- 用药计划：展示今日服药时间、单次用量、每日次数、疗程天数和完成状态。
- 服药提醒：支持浏览器 Notification API，到点后自动提醒；未授权时使用页面内提示。
- 药箱库存：每种药品支持手动增加、减少和快速补货。
- 疗程预警：库存少于一个疗程所需数量时自动标红，并提示一键续方。
- 说明书概括：展示适应症、用法用量、注意事项、常见不良反应和禁忌提示。
- 健康问答：前端请求 `/api/chat`，由后端代理 DeepSeek，避免密钥暴露在浏览器中。

## 云服务器部署

建议使用域名、Nginx 和 Let's Encrypt 证书提供正式 HTTPS。

1. 上传目录到服务器，例如：

```bash
/opt/chronic-disease-manager
```

2. 启动后端服务：

```bash
cd /opt/chronic-disease-manager
export DEEPSEEK_API_KEY="你的 DeepSeek API Key"
export PORT=8443
python3 server.py
```

3. 使用 Nginx 反向代理：

```nginx
server {
    listen 443 ssl;
    server_name your-domain.com;

    ssl_certificate /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    location / {
        proxy_pass https://127.0.0.1:8443;
        proxy_ssl_verify off;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }
}

server {
    listen 80;
    server_name your-domain.com;
    return 301 https://$host$request_uri;
}
```

4. 健康检查：

```bash
curl -k https://127.0.0.1:8443/api/health
```

## 安全注意

不要把 DeepSeek API Key 写入 `app.js` 或任何前端文件。生产环境建议通过 systemd、Docker secret 或云平台环境变量注入 `DEEPSEEK_API_KEY`。如果密钥曾经暴露在前端代码中，建议在 DeepSeek 控制台轮换密钥。
