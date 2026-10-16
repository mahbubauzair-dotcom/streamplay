#!/usr/bin/env python3
"""StreamPlay SEO & Pipeline - Final Delivery Report (body PDF, ReportLab).
Cover is generated separately via html2poster.js (Template 07 Crystal Blue) and merged with pypdf.
"""
import os
import sys

PDF_SKILL_DIR = "/home/z/my-project/skills/pdf"
sys.path.insert(0, os.path.join(PDF_SKILL_DIR, "scripts"))

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.pdfmetrics import registerFontFamily
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (CondPageBreak, KeepTogether, Paragraph,
                                SimpleDocTemplate, Spacer, Table, TableStyle)

FONT_DIR = "/usr/share/fonts"
pdfmetrics.registerFont(TTFont("NotoSerifSC", f"{FONT_DIR}/truetype/noto-serif-sc/NotoSerifSC-Regular.ttf"))
pdfmetrics.registerFont(TTFont("NotoSerifSC-Bold", f"{FONT_DIR}/truetype/noto-serif-sc/NotoSerifSC-Bold.ttf"))
pdfmetrics.registerFont(TTFont("FreeSerif", f"{FONT_DIR}/truetype/freefont/FreeSerif.ttf"))
pdfmetrics.registerFont(TTFont("FreeSerif-Bold", f"{FONT_DIR}/truetype/freefont/FreeSerifBold.ttf"))
pdfmetrics.registerFont(TTFont("FreeSerif-Italic", f"{FONT_DIR}/truetype/freefont/FreeSerifItalic.ttf"))
pdfmetrics.registerFont(TTFont("FreeSerif-BoldItalic", f"{FONT_DIR}/truetype/freefont/FreeSerifBoldItalic.ttf"))
pdfmetrics.registerFont(TTFont("DejaVuSans", f"{FONT_DIR}/truetype/dejavu/DejaVuSansMono.ttf"))
registerFontFamily("NotoSerifSC", normal="NotoSerifSC", bold="NotoSerifSC-Bold")
registerFontFamily("FreeSerif", normal="FreeSerif", bold="FreeSerif-Bold",
                   italic="FreeSerif-Italic", boldItalic="FreeSerif-BoldItalic")
registerFontFamily("DejaVuSans", normal="DejaVuSans", bold="DejaVuSans")

from pdf import install_font_fallback  # noqa: E402
install_font_fallback()

# -- Crystal Blue (Template 07) fixed body palette --
PAGE_BG = colors.HexColor("#f5f8fc")
SECTION_BG = colors.HexColor("#edf2f9")
CARD_BG = colors.HexColor("#e4ecf5")
TABLE_STRIPE = colors.HexColor("#eef3fa")
HEADER_FILL = colors.HexColor("#1a4a7a")
BORDER = colors.HexColor("#c0d0e2")
ACCENT = colors.HexColor("#2d7ab3")
TEXT_PRIMARY = colors.HexColor("#142840")
TEXT_MUTED = colors.HexColor("#5a7a96")

MARGIN = 1.0 * inch
PAGE_W, PAGE_H = A4
AVAIL_W = PAGE_W - 2 * MARGIN
AVAIL_H = PAGE_H - 2 * MARGIN
DOC_TITLE = "StreamPlay SEO & Pipeline - Final Delivery Report"

body = ParagraphStyle("Body", fontName="FreeSerif", fontSize=10.5, leading=17,
                      alignment=TA_LEFT, textColor=TEXT_PRIMARY, spaceBefore=0, spaceAfter=10)
h1 = ParagraphStyle("H1", fontName="FreeSerif", fontSize=18, leading=24, textColor=TEXT_PRIMARY,
                    spaceBefore=18, spaceAfter=8)
h2 = ParagraphStyle("H2", fontName="FreeSerif", fontSize=14, leading=20, textColor=TEXT_PRIMARY,
                    spaceBefore=14, spaceAfter=6)
th = ParagraphStyle("TH", fontName="FreeSerif", fontSize=10, leading=13, textColor=colors.white,
                    alignment=TA_LEFT)
td = ParagraphStyle("TD", fontName="FreeSerif", fontSize=9.5, leading=13, textColor=TEXT_PRIMARY,
                    alignment=TA_LEFT)
td_mono = ParagraphStyle("TDmono", fontName="DejaVuSans", fontSize=8.5, leading=12,
                         textColor=TEXT_PRIMARY, alignment=TA_LEFT)
stat_style = ParagraphStyle("StatBig", fontName="FreeSerif", fontSize=20, leading=24,
                            textColor=ACCENT, alignment=TA_CENTER)
label_style = ParagraphStyle("StatLabel", fontName="FreeSerif", fontSize=8.5, leading=11,
                             textColor=TEXT_MUTED, alignment=TA_CENTER)
caption = ParagraphStyle("Caption", fontName="FreeSerif", fontSize=8.5, leading=12,
                         textColor=TEXT_MUTED, alignment=TA_CENTER, spaceBefore=3, spaceAfter=6)

MAX_KEEP = PAGE_H * 0.4

def safe_keep(elements):
    total = 0
    for el in elements:
        w, h = el.wrap(AVAIL_W, PAGE_H)
        total += h
    if total <= MAX_KEEP:
        return [KeepTogether(elements)]
    if len(elements) >= 2:
        return [KeepTogether(elements[:2])] + list(elements[2:])
    return list(elements)

def heading(story, text, style, threshold=0.25):
    story.append(CondPageBreak(AVAIL_H * threshold))
    story.append(Paragraph(f"<b>{text}</b>", style))

def para(story, text):
    story.append(Paragraph(text, body))

def make_table(headers, rows, ratios, mono_cols=()):
    widths = [r * AVAIL_W for r in ratios]
    assert abs(sum(ratios) - 1.0) < 0.001
    data = [[Paragraph(f"<b>{c}</b>", th) for c in headers]]
    for row in rows:
        cells = []
        for i, c in enumerate(row):
            cells.append(Paragraph(c, td_mono if i in mono_cols else td))
        data.append(cells)
    t = Table(data, colWidths=widths, hAlign="CENTER", repeatRows=1)
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), HEADER_FILL),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    for i in range(1, len(data)):
        style.append(("BACKGROUND", (0, i), (-1, i), colors.white if i % 2 == 1 else TABLE_STRIPE))
    t.setStyle(TableStyle(style))
    return t

def callout_row(items):
    box_w = (AVAIL_W - 24) / 3.0
    cells = []
    for big, small in items:
        inner = Table([[Paragraph(f"<b>{big}</b>", stat_style)], [Paragraph(small, label_style)]],
                      colWidths=[box_w])
        inner.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), CARD_BG),
            ("BOX", (0, 0), (-1, -1), 1, ACCENT),
            ("TOPPADDING", (0, 0), (-1, 0), 9),
            ("BOTTOMPADDING", (0, 1), (-1, 1), 9),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ]))
        cells.append(inner)
    wrap = Table([cells], colWidths=[box_w + 8] * 3, hAlign="CENTER")
    wrap.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]))
    return wrap

def on_page(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(PAGE_BG)
    canvas.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)
    canvas.setFont("FreeSerif", 7.5)
    canvas.setFillColor(TEXT_MUTED)
    canvas.drawString(MARGIN, PAGE_H - 0.55 * inch, DOC_TITLE)
    canvas.setStrokeColor(ACCENT)
    canvas.setLineWidth(1.2)
    canvas.line(MARGIN, PAGE_H - 0.62 * inch, PAGE_W - MARGIN, PAGE_H - 0.62 * inch)
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.5)
    canvas.line(MARGIN, 0.62 * inch, PAGE_W - MARGIN, 0.62 * inch)
    canvas.setFont("FreeSerif", 7.5)
    canvas.drawString(MARGIN, 0.45 * inch, "Playbeat Digital")
    canvas.drawRightString(PAGE_W - MARGIN, 0.45 * inch, str(doc.page))
    canvas.restoreState()

def build(path):
    doc = SimpleDocTemplate(path, pagesize=A4, leftMargin=MARGIN, rightMargin=MARGIN,
                            topMargin=0.95 * inch, bottomMargin=0.85 * inch,
                            title=DOC_TITLE, author="Z.ai", creator="Z.ai",
                            subject="SEO end-to-end delivery, pipeline and Supabase status")
    s = []
    return doc, s

doc, story = build("/tmp/sp_body.pdf")

# 1. Executive summary
heading(story, "1. Executive Summary", h1)
para(story, "This report closes out the StreamPlay SEO end-to-end program and records the exact, "
            "verified state of the delivery pipeline as of 17 October 2026. The complete SEO "
            "section behind /admin/seo was finished on the feat/seo-end-to-end branch, reviewed on "
            "a persistent Vercel preview, merged to main as commit c6f90d6, and pushed to GitHub. "
            "The push itself triggered the Vercel Git integration, which built and released the "
            "change to production automatically, confirming that auto-deployment is now an "
            "operating fact rather than a plan.")
para(story, "Production at stream.playbeatdigital.store now serves approved page copy, unique "
            "server-rendered metadata for every catalogue page, a canonical-route strategy for the "
            "SPA, a full metadata editor with persistence, honest Search Console states, resumable "
            "technical audits, and an 8,826-URL sitemap. Playback, authentication, the PWA and the "
            "IPTV pool were spot-checked after release and remained intact. Supabase was verified "
            "table by table: all seven SEO tables exist and the credential-free, additive migration "
            "the owner executed earlier is live and in use by the application.")
story.append(Spacer(1, 6))
story.append(callout_row([("8,824", "Catalogue pages in the metadata inventory"),
                          ("8,826", "URLs in the production sitemap"),
                          ("161 / 161", "Tests passing on the release branch")]))
story.append(Spacer(1, 12))

# 2. Pipeline status
heading(story, "2. Delivery Pipeline Status", h1)
para(story, "The repository now has a single source of truth: GitHub main equals the production "
            "release. The feature branch was fast-forward merged with no rebase and no force push, "
            "so history remains linear and reviewable. The Vercel project has been Git-linked to "
            "mahbubauzair-dotcom/streamplay with main configured as the production branch, which "
            "means every future push to main releases to production without any manual step, and "
            "every future branch push produces its own preview deployment.")
para(story, "The release deployment referenced below was not created by hand. It appeared in the "
            "deployment list seconds after the merge reached GitHub and built from the git source "
            "directly, which is the strongest possible proof that the automated pipeline works. "
            "The preview alias remains available for any further SEO work before it reaches main.")
story.append(Spacer(1, 6))
story.append(make_table(
    ["Component", "State", "Reference"],
    [
        ["GitHub main", "Pushed (fast-forward)", "44e4c1b to c6f90d6"],
        ["Feature branch", "Merged, retained", "feat/seo-end-to-end"],
        ["Vercel Git link", "Active, production branch main", "project streamplay"],
        ["Production deploy", "READY, auto-triggered", "dpl_9AWe4pkgujqzzHL224uU247CGyH7"],
        ["Preview alias", "READY", "streamplay-git-feat-seo-end-to-end-branify.vercel.app"],
        ["Local secrets", "Stored outside all repositories", "/home/z/.secrets/streamplay-tokens"],
    ],
    [0.21, 0.34, 0.45]))
story.append(Paragraph("Table 1. Verified pipeline components and their references.", caption))
story.append(Spacer(1, 8))

# 3. Production verification
heading(story, "3. Production Verification Results", h1)
para(story, "Every check below was executed against the live production domain after the "
            "auto-deployment reached READY. The checks cover server-rendered metadata, indexability "
            "rules, the admin gate, and the integrity of the entertainment features that the SEO "
            "work was required to preserve. Nothing in this table was inferred from a build log; "
            "each row is an observed HTTP response from the running site.")
story.append(Spacer(1, 6))
story.append(make_table(
    ["Check", "Observed result", "Verdict"],
    [
        ["Home page title (SSR)", "StreamPlay | Discover Movies, Series & Live TV", "Pass"],
        ["Series detail metadata", "S.W.A.T (2017) - Series & Episodes | StreamPlay", "Pass"],
        ["My List / account pages", "noindex, nofollow present", "Pass"],
        ["Admin panel /admin/seo", "HTTP 200 behind admin token", "Pass"],
        ["Admin API without token", "HTTP 401, configured: true", "Pass"],
        ["Sitemap", "8,826 URLs served", "Pass"],
        ["Playback route /watch", "HTTP 200", "Pass"],
        ["Movie detail page", "HTTP 200", "Pass"],
        ["Secret scan on served HTML", "No credentials found", "Pass"],
    ],
    [0.30, 0.50, 0.20]))
story.append(Paragraph("Table 2. Live checks executed on stream.playbeatdigital.store after release.", caption))
story.append(Spacer(1, 8))

# 4. SEO section
heading(story, "4. What the SEO Section Now Includes", h1)
para(story, "The metadata inventory enumerates 8,824 eligible pages: 1,459 movies, 5,599 series, "
            "1,748 live channels, 13 category pages and 5 landing pages. Every row shows its "
            "effective title, description, focus keyword, source, canonical target and robots "
            "state, and can be searched, filtered and paginated. Opening a row exposes the editor "
            "with live character counts, duplicate warnings and labelled search and social "
            "previews. Saving an override persists it in Supabase, revalidates the public page "
            "immediately, and is distinguishable at a glance from generated metadata; resetting "
            "removes the override cleanly.")
para(story, "Dynamic titles follow the approved editorial patterns, including year omission when "
            "unknown and the Series & Episodes suffix only when episode data exists. Hash-based "
            "application routes are never treated as SEO pages; instead they carry real record "
            "metadata and a canonical pointing at the clean route, so search engines consolidate "
            "signals on one address per title. Private surfaces such as My List and the admin "
            "section are usable yet excluded from indexing. The audit engine crawls with "
            "approved-origin restrictions and resumable batches, the Search Console tab reports "
            "honest not-configured states until credentials are provided, and all fabricated "
            "scores and comparisons that existed in the old dashboard were removed.")
story.append(Spacer(1, 8))

# 5. Supabase
heading(story, "5. Supabase State", h1)
para(story, "All seven SEO tables were verified through the REST interface with the public anon "
            "key, returning HTTP 200 on each. The two tables added by the owner-run migration "
            "(seo_metadata_overrides and seo_settings) back the editor and the module settings, and "
            "the application reports the override store as available. Row Level Security is enabled "
            "on every table and each route that touches them re-checks the admin token server-side, "
            "so no credential or write path is exposed to anonymous visitors. Authentication "
            "providers are unchanged: Google sign-in and email confirmation are on, matching the "
            "configuration verified earlier.")
story.append(Spacer(1, 6))
story.append(make_table(
    ["Table", "Purpose", "Status"],
    [
        ["seo_metadata_overrides", "Manual per-URL metadata", "200, in use"],
        ["seo_settings", "GSC property, verification token", "200, in use"],
        ["seo_scans", "One row per audit run", "200"],
        ["seo_issues", "Severity-ranked audit findings", "200"],
        ["seo_pages", "Per-URL crawl metrics", "200"],
        ["seo_gsc_tokens", "Server-side OAuth refresh tokens", "200"],
        ["seo_gsc_snapshots", "Cached Search Console snapshots", "200"],
    ],
    [0.30, 0.50, 0.20]))
story.append(Paragraph("Table 3. Supabase SEO tables verified via REST (HTTP 200 on each).", caption))
story.append(Spacer(1, 8))

# 6. Search Console setup
heading(story, "6. Search Console - Remaining Owner Setup", h1)
para(story, "The Search Console features are real but dormant by design until credentials exist; "
            "the panel says not configured rather than pretending otherwise. Two integration paths "
            "are supported. The recommended path is OAuth: in Google Cloud Console, enable the "
            "Search Console API, create an OAuth client of type Web application, and register the "
            "exact redirect address https://stream.playbeatdigital.store/api/admin/seo/gsc/callback. "
            "Then set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Vercel for all three "
            "environments and connect the property from the admin panel. The alternative path is a "
            "service account supplied as GSC_SERVICE_ACCOUNT_B64, which suits scheduled, "
            "unattended reporting.")
para(story, "Property verification is a separate step from connection. For a URL-prefix property, "
            "the panel can serve the Google-provided HTML token file, after which verification is "
            "confirmed in Google's own interface; for a domain property, the DNS TXT record "
            "guidance is shown. The panel never fabricates a verified state, and saving a token "
            "does not by itself mark the property verified. Optional extras that unlock further "
            "panels include PAGESPEED_API_KEY for lab performance data. No secret values are "
            "recorded in this document, only environment variable names.")
story.append(Spacer(1, 8))

# 7. Operations
heading(story, "7. Operations, Security and Rollback", h1)
para(story, "Owner-provided Vercel and GitHub tokens are stored in a protected file outside every "
            "repository, with directory and file permissions restricted, and they are used "
            "transiently per command rather than embedded in remotes or scripts. A scan of served "
            "production HTML for token patterns found nothing, which is expected since all secrets "
            "live in Vercel environment variables and are never inlined into public pages. If a "
            "release ever needs to be undone, the Vercel dashboard offers an instant rollback to "
            "the previous production deployment, and because the pipeline is Git-driven, a revert "
            "commit on main is the durable way to roll code back.")
para(story, "The in-chat preview sandbox used during development restarts its server on every "
            "session, so the durable preview is the Vercel branch alias listed in Table 1. Any "
            "future request of the form push and deploy can therefore be satisfied by a plain git "
            "push to main, and the production site will update automatically. This document, "
            "together with the earlier SEO delivery report in the download folder, gives the owner "
            "a complete, truthful picture of what is live, what remains optional, and how to "
            "operate each part safely.")
story.append(Spacer(1, 10))

doc.build(story, onFirstPage=on_page, onLaterPages=on_page)
print("body built:", os.path.getsize("/tmp/sp_body.pdf"), "bytes")
