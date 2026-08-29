from pypdf import PdfReader
from pathlib import Path

path = Path(r"c:\Users\Metaminds lap 5\Downloads\Workhall_SEO_Audit_Report_Risk_Focused.pdf")
out = Path(__file__).resolve().parents[1] / "public" / "report-assets"
out.mkdir(parents=True, exist_ok=True)

reader = PdfReader(str(path))
count = 0
for pi, page in enumerate(reader.pages):
    res = page.get("/Resources")
    if not res:
        continue
    xobj = res.get("/XObject")
    if not xobj:
        continue
    xobj = xobj.get_object()
    for name in xobj:
        obj = xobj[name].get_object()
        if obj.get("/Subtype") != "/Image":
            continue
        data = obj.get_data()
        filt = obj.get("/Filter")
        ext = "bin"
        if filt == "/DCTDecode":
            ext = "jpg"
        elif filt == "/FlateDecode":
            ext = "png"
        elif isinstance(filt, list) and "/DCTDecode" in filt:
            ext = "jpg"
        safe_name = str(name).replace("/", "")
        fp = out / f"page{pi + 1}_{safe_name}.{ext}"
        fp.write_bytes(data)
        print(
            fp.name,
            len(data),
            "filter",
            filt,
            "w",
            obj.get("/Width"),
            "h",
            obj.get("/Height"),
        )
        count += 1

print("total", count)
