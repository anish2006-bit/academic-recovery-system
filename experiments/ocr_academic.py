"""Synthetic Windows OCR check on clean printed material."""
import base64,json,subprocess
from difflib import SequenceMatcher
from pathlib import Path
from backend.test_ocr import scanned_pdf
from backend.pdf import extract_pages

SAMPLES={
    "lecture":"Momentum is mass times velocity.",
    "exam":"Q2. Find the acceleration. [5 marks]",
    "units":"Velocity = 12.5 m/s",
    "powers":"E = mc²",
    "calculus":"∫ x² dx = x³/3 + C",
    "symbols":"Δv = 3.2 × 10⁻³ m/s",
}
SCRIPT="""
Add-Type -AssemblyName System.Drawing
$bitmap=[Drawing.Bitmap]::new(1200,300)
$graphics=[Drawing.Graphics]::FromImage($bitmap)
$graphics.Clear([Drawing.Color]::White)
$label=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))
$graphics.DrawString($label,[Drawing.Font]::new('Cambria Math',42),[Drawing.Brushes]::Black,20,90)
$memory=[IO.MemoryStream]::new()
$bitmap.Save($memory,[Drawing.Imaging.ImageFormat]::Jpeg)
[Convert]::ToBase64String($memory.ToArray())
"""

def evaluate()->list[dict]:
    rows=[]
    for kind,expected in SAMPLES.items():
        jpeg=base64.b64decode(subprocess.check_output(["powershell.exe","-NoProfile","-NonInteractive","-Command",SCRIPT],input=base64.b64encode(expected.encode()),timeout=30))
        page=extract_pages(scanned_pdf(jpeg),ocr=True)[1]
        actual=page.text.strip()
        rows.append(dict(kind=kind,expected=expected,actual=actual,exact=expected==actual,similarity=SequenceMatcher(None,expected,actual).ratio(),page=page.page))
    return rows

if __name__=="__main__":
    output=Path(__file__).parent/"results"/"ocr_academic.json"
    output.write_text(json.dumps(evaluate(),indent=2),encoding="utf8")
