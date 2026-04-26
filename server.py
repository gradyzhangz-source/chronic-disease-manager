import http.server
import json
import os
import socket
import ssl
import sys
import urllib.error
import urllib.request
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent
PORT = int(os.environ.get('PORT', '8443'))
MAX_BODY_BYTES = 16 * 1024
MAX_MESSAGE_CHARS = 1200
DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions'


def load_env_file():
    env_path = BASE_DIR / '.env'
    if not env_path.exists():
        return

    for line in env_path.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, value = line.split('=', 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def get_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        # doesn't even have to be reachable
        s.connect(('10.255.255.255', 1))
        IP = s.getsockname()[0]
    except Exception:
        IP = '127.0.0.1'
    finally:
        s.close()
    return IP


load_env_file()


class ChronicCareHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def do_GET(self):
        if self.path == '/api/health':
            self.send_json({'ok': True, 'service': 'chronic-disease-manager'})
            return
        super().do_GET()

    def do_POST(self):
        if self.path != '/api/chat':
            self.send_error(404, 'Not Found')
            return

        try:
            payload = self.read_json_body()
            messages = self.normalize_messages(payload.get('messages', []))
            context = payload.get('context', {})
            reply = self.ask_deepseek(messages, context)
            self.send_json({'reply': reply})
        except ValueError as exc:
            self.send_json({'error': str(exc)}, status=400)
        except RuntimeError as exc:
            self.send_json({'error': str(exc)}, status=502)
        except Exception:
            self.send_json({'error': '健康问答服务暂时不可用，请稍后再试。'}, status=500)

    def read_json_body(self):
        length = int(self.headers.get('Content-Length', '0'))
        if length <= 0:
            raise ValueError('请求内容不能为空。')
        if length > MAX_BODY_BYTES:
            raise ValueError('请求内容过长。')

        raw_body = self.rfile.read(length)
        try:
            return json.loads(raw_body.decode('utf-8'))
        except json.JSONDecodeError as exc:
            raise ValueError('请求 JSON 格式不正确。') from exc

    def normalize_messages(self, messages):
        if not isinstance(messages, list) or not messages:
            raise ValueError('消息列表不能为空。')

        normalized = []
        for message in messages[-12:]:
            role = message.get('role')
            content = str(message.get('content', '')).strip()
            if role not in {'user', 'assistant'} or not content:
                continue
            normalized.append({
                'role': role,
                'content': content[:MAX_MESSAGE_CHARS]
            })

        if not normalized:
            raise ValueError('没有可发送的有效消息。')
        return normalized

    def build_context_text(self, context):
        medications = context.get('medications', []) if isinstance(context, dict) else []
        inventory = context.get('inventory', []) if isinstance(context, dict) else []

        med_lines = []
        for med in medications[:8]:
            med_lines.append(
                f"- {med.get('name', '未知药品')}：{med.get('purpose', '未填写用途')}，"
                f"{med.get('time', '未填写时间')}，{med.get('dosage', '未填写剂量')}，"
                f"今日{'已服用' if med.get('taken') else '未服用'}"
            )

        stock_lines = []
        for item in inventory[:8]:
            warning = '，低于一个疗程，请提醒续方/补药' if item.get('warning') else ''
            stock_lines.append(
                f"- {item.get('name', '未知药品')}：剩余 {item.get('remaining', 0)}"
                f"{item.get('unit', '')}，约 {item.get('daysLeft', 0)} 天{warning}"
            )

        return '\n'.join([
            '当前用户用药计划：',
            '\n'.join(med_lines) or '- 暂无',
            '当前药箱库存：',
            '\n'.join(stock_lines) or '- 暂无'
        ])

    def ask_deepseek(self, messages, context):
        api_key = os.environ.get('DEEPSEEK_API_KEY')
        if not api_key:
            raise RuntimeError('服务器未配置 DEEPSEEK_API_KEY。')

        system_prompt = (
            '你是“慢病用药小管家”的健康问答助手。请用中文、温和、简洁地回答慢病患者问题。'
            '可以解释药品常见注意事项、提醒按医嘱服药、提示复诊和库存续方。'
            '不要替代医生诊断，不要擅自调整处方剂量；涉及处方、停药、换药时必须建议咨询医生。'
            '遇到胸痛、呼吸困难、意识障碍、严重低血糖等急症，明确建议立即就医或拨打急救电话。\n\n'
            f'{self.build_context_text(context)}'
        )

        request_body = json.dumps({
            'model': 'deepseek-chat',
            'messages': [{'role': 'system', 'content': system_prompt}, *messages],
            'temperature': 0.3,
            'max_tokens': 800
        }).encode('utf-8')

        request = urllib.request.Request(
            DEEPSEEK_URL,
            data=request_body,
            method='POST',
            headers={
                'Content-Type': 'application/json',
                'Authorization': f'Bearer {api_key}'
            }
        )

        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                data = json.loads(response.read().decode('utf-8'))
        except urllib.error.HTTPError as exc:
            error_body = exc.read().decode('utf-8', errors='ignore')
            raise RuntimeError(f'DeepSeek 请求失败：HTTP {exc.code} {error_body[:120]}') from exc
        except urllib.error.URLError as exc:
            raise RuntimeError('无法连接 DeepSeek 服务。') from exc

        try:
            return data['choices'][0]['message']['content']
        except (KeyError, IndexError, TypeError) as exc:
            raise RuntimeError('DeepSeek 响应格式异常。') from exc

    def send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


server_address = ('0.0.0.0', PORT)
httpd = http.server.ThreadingHTTPServer(server_address, ChronicCareHandler)

ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain(certfile=BASE_DIR / 'cert.pem', keyfile=BASE_DIR / 'key.pem')
httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)

ip_address = get_ip()

print(f"Serving HTTPS on 0.0.0.0 port {PORT}...")
print(f"You can access it on this machine at: https://localhost:{PORT}/")
print(f"Others on the same network can access it at: https://{ip_address}:{PORT}/")
print("DeepSeek API key loaded:", "yes" if os.environ.get('DEEPSEEK_API_KEY') else "no")
try:
    httpd.serve_forever()
except KeyboardInterrupt:
    print("\nKeyboard interrupt received, exiting.")
    sys.exit(0)
