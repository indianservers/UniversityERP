import base64
import json
import unittest
from pathlib import Path
from fastapi import HTTPException
from certificate_design import validate_design, validate_template_body

class CertificateDesignTests(unittest.TestCase):
    def design(self, objects=None):
        return {'schema':'certificate-studio','version':1,'width':1123,'height':794,'pages':[{'objects':objects or []}]}

    def test_all_twelve_builtins_are_complete_editable_documents(self):
        rows = json.loads(Path(__file__).with_name('certificate_builtin_designs.json').read_text(encoding='utf-8'))
        self.assertEqual(len(rows), 12)
        self.assertEqual(len({r['builtin_key'] for r in rows}), 12)
        for certificate_type in ('study', 'conduct', 'bonafide', 'transfer'):
            matches = [row for row in rows if row['certificate_type'] == certificate_type + '_certificate']
            self.assertEqual(len(matches), 3)
            self.assertEqual({r['doc']['style'] for r in matches}, {'Classic Formal', 'Modern Minimal', 'Elegant Border'})
        for row in rows:
            validate_design(row['doc'])
            content = json.dumps(row['doc'])
            self.assertIn('{{name}}', content)
            self.assertIn('{{admission_no}}', content)
            self.assertIn('{{certificate_no}}', content)
            self.assertIn('{{issue_date}}', content)
            self.assertGreater(len(row['doc']['pages'][0]['objects']), 10)
            self.assertEqual(row['orientation'], 'portrait' if row['certificate_type'] == 'transfer_certificate' else 'landscape')

    def test_canvas_document_roundtrip(self):
        doc=self.design([{'type':'Textbox','text':'{{name}} <literal student value>'}])
        body='<!--CERTIFICATE_STUDIO_V1:'+base64.b64encode(json.dumps(doc).encode()).decode()+'--><svg></svg>'
        validate_template_body(body)

    def test_legacy_html_remains_supported(self):
        validate_template_body('<p>Existing certificate {{name}}</p>')

    def test_remote_and_svg_assets_are_rejected(self):
        for src in ['https://example.org/logo.png','file:///private.png','blob:temporary','data:image/svg+xml;base64,PHN2Zz4=']:
            with self.subTest(src=src), self.assertRaises(HTTPException):
                validate_design(self.design([{'type':'Image','src':src}]))

    def test_spoofed_image_type_is_rejected(self):
        with self.assertRaises(HTTPException):
            validate_design(self.design([{'type':'Image','src':'data:image/png;base64,'+base64.b64encode(b'<svg>bad</svg>').decode()}]))

    def test_page_and_object_limits(self):
        for doc in [dict(self.design(),pages=[]),dict(self.design(),width=-1),self.design([{'type':'unknown'}])]:
            with self.assertRaises(HTTPException):
                validate_design(doc)

    def test_invalid_document_encoding(self):
        with self.assertRaises(HTTPException):
            validate_template_body('<!--CERTIFICATE_STUDIO_V1:broken--><svg>')

if __name__=='__main__':
    unittest.main()
