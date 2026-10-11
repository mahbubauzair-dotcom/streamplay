#!/usr/bin/env python3
"""sRGB -> OKLCH conversion for StreamPlay brand palette + theme token candidates."""

def srgb_to_oklch(hex_color: str):
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i:i+2], 16) / 255 for i in (0, 2, 4))

    def lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = lin(r), lin(g), lin(b)

    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b

    l_, m_, s_ = l ** (1/3), m ** (1/3), s ** (1/3)
    L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_
    a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_
    b2 = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_

    import math
    C = math.sqrt(a * a + b2 * b2)
    H = math.degrees(math.atan2(b2, a)) % 360
    return L, C, H

colors = {
    "E5093A (primary red)": "E5093A",
    "C20442 (crimson)":     "C20442",
    "890712 (deep red)":    "890712",
    "101722 (navy tile)":   "101722",
    "0B0F17 (navy darker)": "0B0F17",
    "0D1320 (bg candidate)":"0D1320",
    "151D2B (card cand.)":  "151D2B",
    "1A2332 (popover cand.)":"1A2332",
    "FF3D5E (light red)":   "FF3D5E",
    "CECBD4 (gray)":        "CECBD4",
}
for name, hx in colors.items():
    L, C, H = srgb_to_oklch(hx)
    print(f"#{hx}  {name:24s} oklch({L:.3f} {C:.3f} {H:.1f})")
