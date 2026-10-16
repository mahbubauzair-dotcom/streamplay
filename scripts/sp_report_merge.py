#!/usr/bin/env python3
"""Merge Template 07 cover with the report body -> single final PDF."""
from pypdf import PdfReader, PdfWriter

A4_W, A4_H = 595.28, 841.89

def normalize(page):
    w, h = float(page.mediabox.width), float(page.mediabox.height)
    if abs(w - A4_W) > 0.1 or abs(h - A4_H) > 0.1:
        page.scale_to(A4_W, A4_H)
        page.mediabox.lower_left = (0, 0)
        page.mediabox.upper_right = (A4_W, A4_H)
    return page

writer = PdfWriter()
writer.add_page(normalize(PdfReader("/tmp/sp_cover.pdf").pages[0]))
for p in PdfReader("/tmp/sp_body.pdf").pages:
    writer.add_page(normalize(p))
writer.add_metadata({
    "/Title": "StreamPlay SEO & Pipeline - Final Delivery Report",
    "/Author": "Z.ai",
    "/Creator": "Z.ai",
    "/Subject": "SEO end-to-end delivery, pipeline and Supabase status",
})
out = "/home/z/my-project/download/streamplay-final-report.pdf"
with open(out, "wb") as f:
    writer.write(f)
print("merged:", out)
