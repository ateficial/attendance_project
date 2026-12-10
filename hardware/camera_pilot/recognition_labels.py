from functools import lru_cache
from math import ceil
from pathlib import Path
import re

import arabic_reshaper
from bidi.algorithm import get_display
from PIL import Image, ImageDraw, ImageFont, features


FONT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "assets" / "fonts" / "Amiri-Regular.ttf"
ARABIC = re.compile(r"[\u0600-\u08ff]")
HEIGHT = 56
PADDING = 9
COLUMN_GAP = 15
MAX_LABEL_WIDTH = 490


def display_details(student):
    return {key: " ".join(str(student.get(key) or "").split()) for key in ("name", "level", "major")}


class RecognitionLabels:
    def __init__(self, np):
        self.np = np
        self.title_font = ImageFont.truetype(str(FONT), 24)
        self.level_font = ImageFont.truetype(str(FONT), 19)
        self.native_shaping = features.check_feature("raqm")

    def shaped(self, value):
        if self.native_shaping or not ARABIC.search(value):
            return value
        return get_display(arabic_reshaper.reshape(value))

    def fit(self, value, font, available):
        shaped = self.shaped(value)
        if font.getlength(shaped) <= available:
            return shaped
        while value and font.getlength(self.shaped(value + "…")) > available:
            value = value[:-1]
        return self.shaped(value.rstrip() + "…") if value else ""

    @lru_cache(maxsize=256)
    def panel(self, name, level, major, box_width, frame_width):
        left_width = max(ceil(self.title_font.getlength(self.shaped(name))),
                         ceil(self.level_font.getlength(self.shaped(level))))
        right_width = ceil(self.title_font.getlength(self.shaped(major)))
        gap = COLUMN_GAP if right_width else 0
        needed = left_width + gap + right_width + 2 * PADDING
        width = min(frame_width, max(MAX_LABEL_WIDTH, box_width), max(box_width, needed))
        interior = width - 2 * PADDING - gap
        right_space = min(right_width, max(interior - left_width, int(interior * 0.42)))
        left_space = interior - right_space

        image = Image.new("RGB", (width, HEIGHT), (14, 26, 23))
        draw = ImageDraw.Draw(image)
        draw.rectangle((0, HEIGHT - 2, width - 1, HEIGHT - 1), fill=(120, 220, 100))
        draw.text((PADDING, 7 if level else 18), self.fit(name, self.title_font, left_space),
                  font=self.title_font, fill=(247, 251, 248), anchor="lt")
        if level:
            draw.text((PADDING, 33), self.fit(level, self.level_font, left_space),
                      font=self.level_font, fill=(174, 222, 183), anchor="lt")
        if major:
            draw.text((width - PADDING, 19), self.fit(major, self.title_font, right_space),
                      font=self.title_font, fill=(247, 251, 248), anchor="rt")
        return self.np.asarray(image)[:, :, ::-1]

    def draw(self, frame, face, details):
        frame_height, frame_width = frame.shape[:2]
        if frame_height < HEIGHT or frame_width < 40:
            return
        x, y, width, _ = map(int, face[:4])
        left = min(frame_width - 1, max(0, x))
        right = max(left + 1, min(frame_width, x + width))
        name = details.get("name") or "Recognized"
        level = f"Level {details['level']}" if details.get("level") else ""
        major = details.get("major", "")
        panel = self.panel(name, level, major, right - left, frame_width)
        panel_width = panel.shape[1]
        panel_x = min(max(0, (left + right - panel_width) // 2), frame_width - panel_width)
        panel_y = min(max(32, y - HEIGHT - 3), frame_height - HEIGHT)
        frame[panel_y:panel_y + HEIGHT, panel_x:panel_x + panel_width] = panel
