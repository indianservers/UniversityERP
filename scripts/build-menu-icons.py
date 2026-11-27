"""Build the ERP menu SVG sprite from the vendored ISC-licensed Lucide vectors."""
from pathlib import Path
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / 'frontend/index.html'
ICONS = ROOT / 'frontend/vendor/icons/lucide/icons'
OUT = ROOT / 'frontend/public/assets/menu/menu-icons.svg'
MAP = {
 'arrow-right':'arrow-right','folder-lock':'folder-lock','funnel-simple':'notebook-pen','house-simple':'house','printer':'printer','trend-up':'trending-up',
 'service-hand':'hand-heart','parent-portal':'heart-handshake','collection-coins':'database','planning-clock':'calendar-clock',
 'cloud':'cloud','files':'files',
 'student':'graduation-cap','currency-inr':'indian-rupee','exam':'clipboard-check',
 'calendar-check':'calendar-check','chalkboard-teacher':'contact-round','chat-circle-dots':'messages-square',
 'users':'users-round','squares-four':'layout-grid','gear-six':'settings','user-plus':'user-round-plus',
 'clipboard-text':'clipboard-list','note-pencil':'square-pen','address-book':'database',
 'magnifying-glass':'search','address-book-tabs':'users-round','chart-bar':'chart-no-axes-column-increasing',
 'users-four':'layers','identification-card':'contact','bed':'bed-double','certificate':'award',
 'chat-teardrop-text':'headset','file-text':'file-text','chart-line-up':'chart-no-axes-combined',
 'file-search':'clipboard-check','chart-pie-slice':'chart-pie','sliders-horizontal':'sliders-horizontal',
 'credit-card':'credit-card','pencil-line':'sliders-horizontal','medal':'medal','ticket':'tickets',
 'list-checks':'clipboard-check','chart-line':'chart-no-axes-column-increasing','cube':'box',
 'brain':'cpu','user-focus':'scan-face','calendar-blank':'calendar-days','calendar-dots':'calendar-clock',
 'fingerprint':'fingerprint','bus':'bus','paper-plane-tilt':'send','airplane-tilt':'send',
 'megaphone-simple':'megaphone','whatsapp-logo':'message-circle','telegram-logo':'send',
 'stack':'layers','chat-circle-text':'mail','notebook':'notebook-text','plugs-connected':'radio-tower',
 'device-mobile':'smartphone','device-mobile-speaker':'message-square-text','user-gear':'user-round-cog',
 'sign-in':'log-in','wallet':'hand-coins','package':'package-open','shopping-cart-simple':'shopping-cart',
 'receipt':'receipt-text','buildings':'landmark','identification-badge':'contact-round',
 'calendar-plus':'calendar-plus','pencil-simple-line':'ticket','database':'database','file-xls':'file-spreadsheet',
 'file-zip':'shield-check','arrows-left-right':'arrow-right-left','wrench-screwdriver':'wrench',
 'bug-beetle':'file-code','shield-check':'layers','warning-octagon':'rotate-cw','wrench':'database-zap',
 'book-open':'book-open','book-open-text':'book-open','briefcase':'briefcase-business',
}
s = PAGE.read_text(encoding='utf-8')
a = s.index('<nav class="simple-module-menu"')
b = s.index('</nav>',a)+len('</nav>')
menu=s[a:b]
# Safe to regenerate without nesting SVG wrappers.
menu=re.sub(r'<i class="ph (ph-[^" ]+) menu-vector" aria-hidden="true"><svg.*?</svg></i>',r'<i class="ph \1"></i>',menu,flags=re.S)
# Group artwork can differ from the individual page's icon.
for original, replacement, title in [('certificate','service-hand','Services'),('users','parent-portal','Portal'),('currency-inr','collection-coins','Collection'),('calendar-blank','planning-clock','Planning')]:
 menu=menu.replace(f'<i class="ph ph-{original}"></i> {title}</div>',f'<i class="ph ph-{replacement}"></i> {title}</div>')
keys=sorted(set(re.findall(r'<i class="ph ph-([^" ]+)"></i>',menu)))
missing=[k for k in keys if k not in MAP]
assert not missing, missing
symbols=[]
for key in keys:
 source=ICONS / (MAP[key]+'.svg')
 assert source.exists(), source
 raw=source.read_text(encoding='utf-8')
 body=raw[raw.index('>',raw.index('<svg'))+1:raw.rindex('</svg>')].strip()
 symbols.append(f'<symbol id="{key}" viewBox="0 0 24 24">{body}</symbol>')
OUT.parent.mkdir(parents=True,exist_ok=True)
OUT.write_text('<!-- Menu vectors derived from lucide-static v0.511.0, ISC license. -->\n<svg xmlns="http://www.w3.org/2000/svg">\n'+ '\n'.join(symbols)+'\n</svg>\n',encoding='utf-8')
ET.parse(OUT)
menu=re.sub(r'<i class="ph ph-([^" ]+)"></i>',lambda m:f'<i class="ph ph-{m[1]} menu-vector" aria-hidden="true"><svg class="menu-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false"><use href="/assets/menu/menu-icons.svg#{m[1]}"/></svg></i>',menu)
s=s[:a]+menu+s[b:]
if 'href="menu-reference.css"' not in s:
 s=s.replace('</head>','<link rel="stylesheet" href="menu-reference.css">\n</head>',1)
PAGE.write_text(s,encoding='utf-8')
print(f'Generated {len(keys)} SVG symbols and updated menu icons.')

