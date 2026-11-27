"""Read-only HTTP checks for the targeted BestSchool release."""
import hashlib,json
from pathlib import Path
import httpx
ROOT=Path(__file__).resolve().parents[1]
record=json.loads((ROOT/'output/homework-deployment/production-deployment.json').read_text())
client=httpx.Client(base_url='https://bestschool.app',timeout=30,follow_redirects=True,headers={'Cache-Control':'no-cache'})
checks=[]
for path,expected in record['published_files'].items():
 if not path.startswith('frontend/'): continue
 relative=path.removeprefix('frontend/')
 response=client.get('/'+relative)
 assert response.status_code==200,(relative,response.status_code)
 assert hashlib.sha256(response.content).hexdigest()==expected,'Published HTML differs: '+relative
 checks.append(relative)
for path,expected in record['manifest']['sha256'].items():
 if not path.startswith('assets/'):continue
 response=client.get('/'+path)
 assert response.status_code==200,(path,response.status_code)
 assert hashlib.sha256(response.content).hexdigest()==expected,'Published asset differs: '+path
 checks.append(path)
assert client.get('/api/setup/status').status_code==200
assert client.get('/api/assignment-tracker/classwise').status_code==401
assert client.put('/api/assignment-tracker/parent/tracker/0/feedback',json={'notes':'Unauthenticated deployment check'}).status_code==401
print(f'PASS: {len(checks)} production pages/assets match checksums; API healthy; homework and feedback require authentication')
(ROOT/'output/homework-deployment/http-verification.json').write_text(json.dumps({'base_url':'https://bestschool.app','checked_files':checks,'api_health':True,'homework_auth_required':True,'feedback_auth_required':True},indent=2))
