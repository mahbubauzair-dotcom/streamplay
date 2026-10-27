#!/usr/bin/env python3
"""Build contact sheets from extracted video frames for fast vision analysis."""
from PIL import Image, ImageDraw, ImageFont
import glob, os

FRAMES = sorted(glob.glob('/home/z/my-project/frames/f_*.jpg'))
OUT = '/home/z/my-project/frames'
PER_SHEET = 8  # 2 cols x 4 rows
COLS, ROWS = 2, 4
TW, TH = 640, 360  # tile size

try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
except Exception:
    font = ImageFont.load_default()

sheets = []
for si in range(0, len(FRAMES), PER_SHEET):
    batch = FRAMES[si:si + PER_SHEET]
    sheet = Image.new('RGB', (COLS * TW + (COLS + 1) * 4, ROWS * TH + (ROWS + 1) * 4), (10, 10, 10))
    d = ImageDraw.Draw(sheet)
    for i, fp in enumerate(batch):
        im = Image.open(fp).resize((TW, TH), Image.LANCZOS)
        col, row = i % COLS, i // COLS
        x = 4 + col * (TW + 4)
        y = 4 + row * (TH + 4)
        sheet.paste(im, (x, y))
        # label with frame number = timestamp (fps=1/5 => frame n = (n-1)*5 sec)
        n = int(os.path.basename(fp).split('_')[1].split('.')[0])
        ts = (n - 1) * 5
        d.rectangle([x + 4, y + 4, x + 110, y + 34], fill=(208, 15, 59))
        d.text((x + 10, y + 8), f"{ts:03d}s", fill='white', font=font)
    out = f'{OUT}/sheet_{len(sheets)+1}.jpg'
    sheet.save(out, quality=82)
    sheets.append(out)
    print(out, f'{len(batch)} frames, times {(int(os.path.basename(batch[0]).split("_")[1].split(".")[0])-1)*5}s-{(int(os.path.basename(batch[-1]).split("_")[1].split(".")[0])-1)*5}s')
print('DONE', len(sheets), 'sheets')
