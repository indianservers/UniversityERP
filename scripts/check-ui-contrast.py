"""Check explicit solid CSS foreground/background pairs (not a browser contrast audit).
Run with --fix to darken the foreground or a bright button background to 4.7:1.
Gradients, transparency, inheritance and hidden states require browser review.
"""
import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'frontend'
COLOR = re.compile(r'(?<![-\w])color\s*:\s*([^;!}]+)', re.I)
BACKGROUND = re.compile(r'(?<![-\w])background(?:-color)?\s*:\s*([^;!}]+)', re.I)
RULE = re.compile(r'([^{}]+)\{([^{}]+)\}')


def rgb(value):
    value = value.strip().lower()
    if re.fullmatch(r'#[0-9a-f]{3}', value):
        return tuple(int(char * 2, 16) / 255 for char in value[1:])
    if re.fullmatch(r'#[0-9a-f]{6}', value):
        return tuple(int(value[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return {'white': (1, 1, 1), 'black': (0, 0, 0)}.get(value)


def luminance(color):
    return sum(weight * (value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4)
               for value, weight in zip(color, (.2126, .7152, .0722)))


def ratio(first, second):
    light, dark = sorted((luminance(first), luminance(second)), reverse=True)
    return (light + .05) / (dark + .05)


def darken(color, against):
    for percent in range(100, -1, -1):
        candidate = tuple(round(value * percent / 100 * 255) / 255 for value in color)
        if ratio(candidate, against) >= 4.7:
            return '#' + ''.join(f'{round(value * 255):02x}' for value in candidate)
    return '#000000'


def check_css(css, path, fix, problems):
    def process(match):
        selector, body = match.groups()
        foregrounds, backgrounds = list(COLOR.finditer(body)), list(BACKGROUND.finditer(body))
        if not foregrounds or not backgrounds:
            return match.group()
        foreground, background = foregrounds[-1], backgrounds[-1]
        fg, bg = rgb(foreground[1]), rgb(background[1])
        if fg is None or bg is None or ratio(fg, bg) >= 4.5:
            return match.group()
        problems.append((str(path.relative_to(ROOT)), re.sub(r'\s+', ' ', selector.strip())[-95:], round(ratio(fg, bg), 2)))
        if not fix:
            return match.group()
        if luminance(fg) > .85 and luminance(bg) < .8:
            target, replacement = background, darken(bg, fg)
        else:
            target, replacement = foreground, darken(fg, bg)
        start, end = target.span(1)
        body = body[:start] + replacement + body[end:]
        return selector + '{' + body + '}'
    return RULE.sub(process, css)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fix', action='store_true')
    args = parser.parse_args()
    problems, count = [], 0
    for path in sorted(ROOT.rglob('*')):
        if path.suffix not in ('.html', '.css') or any(part in ('node_modules', 'dist', 'vendor') for part in path.parts):
            continue
        count += 1
        source = path.read_text(encoding='utf-8')
        if path.suffix == '.html':
            updated = re.sub(r'(<style[^>]*>)(.*?)(</style>)', lambda m: m[1] + check_css(m[2], path, args.fix, problems) + m[3], source, flags=re.S)
        else:
            updated = check_css(source, path, args.fix, problems)
        if updated != source:
            path.write_text(updated, encoding='utf-8')
    for path, selector, contrast in problems:
        print(f'{path}: {contrast}:1 - {selector}')
    print(f'{count} source files checked; {len(problems)} explicit low-contrast pairs {"fixed" if args.fix else "found"}.')
    return 0 if args.fix or not problems else 1


if __name__ == '__main__':
    raise SystemExit(main())
