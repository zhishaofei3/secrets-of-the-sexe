#!/usr/bin/env python3
import sys
import json
from PIL import Image, ImageDraw, ImageFont

def generate_image_with_config(config_file):
    with open(config_file, 'r', encoding='utf-8') as f:
        config = json.load(f)
    
    text = config['text']
    output_path = config['outputPath']
    width = config['width']
    height = config['height']
    font_size = config['fontSize']
    box_width = config['boxWidth']
    box_height = config['boxHeight']
    position_x = config['positionX']
    position_y = config['positionY']
    
    img = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    
    font_path = None
    possible_fonts = [
        '/System/Library/Fonts/PingFang.ttc',
        '/System/Library/Fonts/STHeiti Light.ttc',
        '/System/Library/Fonts/Hiragino Sans GB.ttc',
        '/Library/Fonts/Arial Unicode.ttf',
    ]
    
    font = None
    for fp in possible_fonts:
        try:
            font = ImageFont.truetype(fp, font_size)
            font_path = fp
            break
        except:
            continue
    
    if font is None:
        print('使用默认字体')
        font = ImageFont.load_default()
    
    draw = ImageDraw.Draw(img)
    
    max_chars = int(box_width / (font_size * 0.8))
    if max_chars < 3:
        max_chars = 3
    
    lines = []
    current_line = ''
    for char in text:
        current_line += char
        if len(current_line) >= max_chars:
            lines.append(current_line)
            current_line = ''
    if current_line:
        lines.append(current_line)
    
    line_spacing = 1.2
    total_text_height = len(lines) * font_size * line_spacing
    text_y_start = position_y + (box_height - total_text_height) / 2
    
    draw.rectangle([position_x, position_y, position_x + box_width, position_y + box_height],
                  fill=(0, 0, 0, 200))
    
    y = text_y_start
    for line in lines:
        bbox = draw.textbbox((0, 0), line, font=font)
        text_width = bbox[2] - bbox[0]
        x = position_x + (box_width - text_width) / 2
        draw.text((x, y), line, fill='white', font=font)
        y += font_size * line_spacing
    
    img.save(output_path, 'PNG')
    print(f'图像已保存到: {output_path}')

if __name__ == '__main__':
    if len(sys.argv) >= 2:
        generate_image_with_config(sys.argv[1])
