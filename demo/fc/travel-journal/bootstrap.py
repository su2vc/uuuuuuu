"""Initial HK deployment from Alibaba Cloud Shell. No static cloud credentials."""
import base64
import getpass
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

REGION = 'cn-hongkong'
BUCKET = 'uu-travel-journal-1'
ORIGIN = 'https://7uuuuuuu.cn'
FUNCTION = 'travel-journal'
TRIGGER = 'travel-api'
ROLE = 'UUTravelJournalFC'
POLICY = 'UUTravelJournalObjects'
USER = 'travel-owner'
SOURCE = 'https://raw.githubusercontent.com/su2vc/uuuuuuu'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def cli(*args):
    result = subprocess.run(['aliyun', *args], capture_output=True)
    if result.returncode:
        # Never echo FC arguments, raw responses, or the CLI diagnostic dump.
        error = (result.stderr + result.stdout).decode(errors='replace')
        codes = re.findall(r'(?i)\b(?:code|statuscode)[" :=]+([\w.-]+)', error)
        raise RuntimeError(' '.join(args[:3]) + ' 失败 ' + ', '.join(codes[:2]))
    return json.loads(result.stdout or b'{}')


def fc(method, suffix='', body=None):
    args = ['fc', method, '/2023-03-30/functions' + suffix, '--region', REGION,
            '--header', 'Content-Type=application/json']
    if body is None:
        return cli(*args)
    with tempfile.NamedTemporaryFile(mode='w') as f:
        json.dump(body, f)
        f.flush()
        return cli(*args, '--body-file', f.name)


def package(ref):
    if not re.fullmatch('[0-9a-f]{40}', ref):
        raise ValueError('需要指定完整 Git 提交号')
    for name in ('index.mjs', 'package.json', 'package-lock.json', 'ram-policy.json'):
        url = f'{SOURCE}/{ref}/demo/fc/travel-journal/{name}'
        subprocess.run(['curl', '--retry', '2', '-fsSL', '--max-time', '30',
                        '--proto', '=https', '-o', name, url], check=True)
    subprocess.run(['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund',
                    '--registry=https://registry.npmjs.org'], check=True)
    subprocess.run(['zip', '-qr', 'fc.zip', 'index.mjs', 'node_modules'], check=True)
    return base64.b64encode(Path('fc.zip').read_bytes()).decode()


def runtime():
    # Only use the existing runtime and public Node layer. No album role or variables.
    album = fc('GET', '/album-video')
    layers = [item if isinstance(item, str) else item['arn'] for item in album['layers']]
    node = [arn for arn in layers if 'nodejs24' in arn.lower()]
    if len(node) != 1 or not album['runtime'].startswith('custom'):
        raise RuntimeError('未找到 Node.js 24 公共层，已停止')
    return dict(runtime=album['runtime'], handler=album['handler'], layers=node,
                customRuntimeConfig=dict(command=['/opt/nodejs24/bin/node', 'index.mjs'], port=9000))


def basic_config(password):
    # Infer the provider field names, never reuse users, passwords or other values.
    source = fc('GET', '/album-video/triggers/album-api')['triggerConfig']
    config = json.loads(source) if isinstance(source, str) else source
    kind = config['authType']
    if kind.lower() != 'basic':
        raise RuntimeError('未找到 Basic 认证模板')
    raw = config.get('authConfig')
    auth = json.loads(raw) if isinstance(raw, str) and raw else raw
    users = None
    if isinstance(auth, dict):
        for key, value in auth.items():
            if key.lower() not in ('users', 'userlist', 'credentials'):
                continue
            if isinstance(value, list) and value and isinstance(value[0], dict):
                fields = {k.lower(): k for k in value[0]}
                username = fields.get('username', fields.get('name'))
                if username and 'password' in fields:
                    users = {key: [{username: USER, fields['password']: password}]}
            elif isinstance(value, dict) and 'album-editor' in value:
                users = {key: {USER: password}}
    if isinstance(auth, dict) and 'album-editor' in auth and len(auth) == 1:
        users = {USER: password}
    if not users:
        raise RuntimeError('未能确认 Basic 用户字段，已停止。请使用 FC 控制台创建独立认证触发器。')
    return dict(authType=kind, authConfig=json.dumps(users), methods=['POST'],
                corsConfig=dict(allowOrigins=[ORIGIN], allowMethods=['POST'],
                                allowHeaders=['Authorization', 'Content-Type'], maxAge=600))


def create_role():
    trust = dict(Version='1', Statement=[dict(Effect='Allow', Action='sts:AssumeRole',
                                             Principal={'Service': ['fc.aliyuncs.com']})])
    policy = Path('ram-policy.json').read_text().replace('REPLACE_TRAVEL_BUCKET', BUCKET)
    role = cli('ram', 'CreateRole', '--RoleName', ROLE,
               '--AssumeRolePolicyDocument', json.dumps(trust))['Role']
    cli('ram', 'CreatePolicy', '--PolicyName', POLICY, '--PolicyDocument', policy)
    cli('ram', 'AttachPolicyToRole', '--RoleName', ROLE, '--PolicyName', POLICY, '--PolicyType', 'Custom')
    return role['Arn']


def provision(ref, password):
    # Create-only. A retry never overwrites existing functions or triggers.
    existing = fc('GET').get('functions', [])
    found = next((row for row in existing if row['functionName'] == FUNCTION), None)
    env = dict(TRAVEL_BUCKET=BUCKET, TRAVEL_REGION='oss-' + REGION, TRAVEL_ORIGIN=ORIGIN,
               TRAVEL_PASSWORD_SHA256=digest(password.encode()))
    if found:
        current = fc('GET', '/' + FUNCTION)
        if current.get('environmentVariables') != env:
            raise RuntimeError('已存在不同配置或密码的旅行函数，未更改')
        triggers = fc('GET', '/' + FUNCTION + '/triggers').get('triggers', [])
        if triggers:
            if len(triggers) != 1 or triggers[0]['triggerName'] != TRIGGER:
                raise RuntimeError('已有其他触发器，未更改')
            return endpoint()
    config = basic_config(password)
    if not found:
        rt = runtime()
        code = package(ref)
        print('创建旅行专属角色和函数…')
        arn = create_role()
        time.sleep(5)
        fc('POST', '', dict(**rt, functionName=FUNCTION, role=arn, memorySize=512,
                            cpu=0.35, diskSize=512, instanceConcurrency=8, internetAccess=True,
                            timeout=60, environmentVariables=env, code=dict(zipFile=code)))
    for _ in range(20):
        if fc('GET', '/' + FUNCTION).get('state') == 'Active':
            break
        time.sleep(3)
    else:
        raise RuntimeError('旅行函数尚未就绪')
    fc('POST', '/' + FUNCTION + '/triggers', dict(triggerName=TRIGGER, triggerType='http',
                                                 qualifier='LATEST', triggerConfig=json.dumps(config)))
    return endpoint()


def endpoint():
    trigger = fc('GET', f'/{FUNCTION}/triggers/{TRIGGER}')
    raw = trigger['triggerConfig']
    config = json.loads(raw) if isinstance(raw, str) else raw
    if config.get('authType', '').lower() != 'basic':
        raise RuntimeError('触发器没有 Basic 认证，已停止')
    url = trigger['httpTrigger']['urlInternet']
    if url.startswith('http://'):
        url = 'https://' + url[7:]
    if not re.fullmatch(r'https://[a-z0-9-]+\.cn-hongkong\.fcapp\.run/?', url):
        raise RuntimeError('请核对香港函数 HTTPS 地址')
    return url


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def verify(url, password):
    opener = urllib.request.build_opener(NoRedirect)
    auth = 'Basic ' + base64.b64encode(f'{USER}:{password}'.encode()).decode()

    def request(target, method, headers, data=None):
        req = urllib.request.Request(target, data=data, method=method,
                                     headers={'Origin': ORIGIN, **headers})
        with opener.open(req, timeout=30) as res:
            if res.headers.get('Access-Control-Allow-Origin') != ORIGIN:
                raise RuntimeError('跨域来源检查失败')
            return res.read()

    def preflight(target, method, headers):
        request(target, 'OPTIONS', {'Access-Control-Request-Method': method,
                                   'Access-Control-Request-Headers': headers})

    def api(**kwargs):
        data = json.dumps(kwargs).encode()
        return json.loads(request(url, 'POST', {'Content-Type': 'application/json',
                                                'Authorization': auth}, data))

    def signed(result):
        target = result['signed']
        if not target.startswith(f'https://{BUCKET}.oss-{REGION}.aliyuncs.com/travel-journal/v1/'):
            raise RuntimeError('签名地址未指向旅行桶')
        return target

    preflight(url, 'POST', 'authorization,content-type')
    try:
        request(url, 'POST', {'Content-Type': 'application/json'}, b'{"action":"current"}')
    except urllib.error.HTTPError as err:
        if err.code not in (401, 403):
            raise
    else:
        raise RuntimeError('匿名请求未被拒绝，停止验证')
    api(action='current')
    # Write a tiny, deterministic probe. No commit, so it never appears as a trip.
    probe = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
    image = dict(id='pixel', blob=dict(hash=digest(probe), size=len(probe), type='image/png'))
    entry = dict(id='test', time='10:00', note='手帐连通性测试', photos=[image])
    trip = dict(id='probe', place='曼谷', title='存储验证', longitude=100.5, latitude=13.75,
                days=[dict(id='day', date='2026-01-01', entries=[entry])])
    note = json.dumps(dict(schemaVersion=3, records=[trip]), ensure_ascii=False).encode()
    for kind, mime, data in [('media', 'image/png', probe), ('snapshot', 'application/json', note)]:
        key = digest(data)
        upload = api(action='upload', kind=kind, hash=key, size=len(data), type=mime)
        if not upload.get('exists'):
            target = signed(upload)
            preflight(target, 'PUT', 'content-type,x-oss-forbid-overwrite')
            request(target, 'PUT', {'Content-Type': mime, 'x-oss-forbid-overwrite': 'true'}, data)
        target = signed(api(action='download', kind=kind, hash=key))
        if request(target, 'GET', {}) != data:
            raise RuntimeError('OSS 读回内容不一致')
        print(kind, '读回校验通过')


def main(ref):
    os.umask(0o077)
    if not sys.stdin.isatty():
        raise RuntimeError('请在交互式终端设置手帐密码')
    password = getpass.getpass('新手帐管理密码（24–128 位，大写、小写、数字和 !@#$%^&* 中的符号） ')
    if not re.fullmatch(r'[a-zA-Z0-9!@#$%^&*()]{24,128}', password) or not all(
            re.search(pattern, password) for pattern in ('[A-Z]', '[a-z]', '[0-9]', '[!@#$%^&*()]')):
        raise ValueError('密码格式不符合要求')
    if password != getpass.getpass('再次输入手帐管理密码 '):
        raise ValueError('两次密码不一致')
    with tempfile.TemporaryDirectory() as stage:
        os.chdir(stage)
        url = provision(ref, password)
        print('旅行函数地址', url)
        verify(url, password)
        print('验证通过。请只提供上面的 HTTPS 地址，不要发送密码。')


if __name__ == '__main__':
    try:
        main(sys.argv[1])
    except urllib.error.HTTPError as exc:
        sys.exit(f'服务验证失败，HTTP {exc.code}。请检查触发器和存储权限。')
    except (RuntimeError, ValueError, KeyError, OSError, subprocess.CalledProcessError) as exc:
        sys.exit(f'部署停止，{exc}')
