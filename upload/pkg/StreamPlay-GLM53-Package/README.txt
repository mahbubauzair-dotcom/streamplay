STREAMPLAY — GLM 5.3 HANDOFF

1. Give GLM 5.3 this entire ZIP and connect the correct existing StreamPlay repository.
2. Copy the contents of GLM53-PROMPT.md into your GLM conversation.
3. Ask GLM to implement the integration and provide a reviewable branch/PR.

CONTENTS
StreamPlay-Final.html: complete standalone visual preview; open in a browser.
GLM53-PROMPT.md: full implementation instructions.
source/: editable template and portable Python preview builder.
assets/: title artwork and supplied brand board.
references/: original screenshots, header, original HTML and footer/legal pack.

The preview includes six hero slides, six homepage sections, integrated header and footer. Its demo catalogue is not a replacement for the production library. Legal pages are drafts with unresolved placeholders. Live site already has PWA configuration; reuse it. This ZIP does not contain the live application's repository, database or video streams and does not change the live website.

OPTIONAL PREVIEW REBUILD
From the unzipped package directory run:
python3 source/build_html.py
This regenerates StreamPlay-Final.html using the local assets.

VERIFICATION STATUS
Preview JS syntax and simulated DOM interaction checks passed during creation. Actual browser rendering of the standalone final HTML was not completed in this environment. Live PWA manifest, icons and service-worker source were checked separately; actual device installation/offline playback was not tested.
