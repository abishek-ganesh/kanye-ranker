#!/usr/bin/env python3
"""Builds the site icons from assets/goat.jpeg. Needs Pillow (pip install pillow).

The crop is the goat's head because the whole animal is unreadable at the 16 to
28px where browser tabs and Google show the icon.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
HEAD = (178, 14, 292, 128)

photo = Image.open(ROOT / 'assets/goat.jpeg').convert('RGB').crop(HEAD)


def square(size):
    return photo.resize((size, size), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.2, 60, 2))


def circle(size):
    mask = Image.new('L', (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    icon = square(size).convert('RGBA')
    icon.putalpha(mask.resize((size, size), Image.LANCZOS))
    return icon


circle(192).save(ROOT / 'assets/goat_circle.png', optimize=True)
# iOS paints transparent corners black and rounds the icon itself, so this one is square.
square(180).save(ROOT / 'assets/goat_touch.png', optimize=True)
circle(192).save(ROOT / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
