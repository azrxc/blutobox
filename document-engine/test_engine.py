import io
import os
import unittest
import fitz
from fastapi.testclient import TestClient
from pypdf import PdfReader
from main import app
os.environ["DOCUMENT_ENGINE_SECRET"]="test-secret"
client=TestClient(app)
def sample():
    with fitz.open() as doc:
        page=doc.new_page();page.insert_text((72,100),"Test secret text")
        return doc.tobytes()
def convert(tool,payload=None,options="{}",filename="sample.pdf"):
    return client.post("/convert",headers={"Authorization":"Bearer test-secret"},data={"tool":tool,"options":options},files={"file":(filename,payload or sample())})
class EngineTests(unittest.TestCase):
    def test_compress_repair(self):
        for tool in ["compress-pdf","repair-pdf"]:
            response=convert(tool);self.assertEqual(response.status_code,200,response.text[:300])
            with fitz.open("pdf",response.content) as doc:self.assertIn("Test secret",doc[0].get_text())
    def test_protect_unlock(self):
        protected=convert("protect-pdf",options='{"password":"secure-test"}')
        self.assertEqual(protected.status_code,200,protected.text[:300])
        reader=PdfReader(io.BytesIO(protected.content));self.assertTrue(reader.is_encrypted)
        unlocked=convert("unlock-pdf",protected.content,'{"password":"secure-test"}')
        self.assertEqual(unlocked.status_code,200,unlocked.text[:300])
        self.assertFalse(PdfReader(io.BytesIO(unlocked.content)).is_encrypted)
    def test_redact(self):
        response=convert("redact-pdf",options='{"text":"secret"}')
        self.assertEqual(response.status_code,200,response.text[:300])
        with fitz.open("pdf",response.content) as doc:self.assertNotIn("secret",doc[0].get_text())
    def test_pptx(self):
        response=convert("pdf-to-powerpoint");self.assertEqual(response.status_code,200,response.text[:300])
        from pptx import Presentation
        self.assertEqual(len(Presentation(io.BytesIO(response.content)).slides),1)
    def test_unauthorized(self):
        response=client.post("/convert",data={"tool":"repair-pdf","options":"{}"},files={"file":("sample.pdf",sample())})
        self.assertEqual(response.status_code,401)
if __name__=="__main__":unittest.main()
