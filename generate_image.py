#!/usr/bin/env python3
import sys
from PIL import Image, ImageDraw, ImageFont

def generate_image(text, output_path, width=352, height=288, font_size=20, 
                   font_color='white', bg_color='transparent'):
    # 创建透明背景图像
    img = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # 尝试加载中文字体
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
    
    # 分行文本
    max_chars = 10
    lines = []
    current_line = ''
    for char in text:
        if len(current_line) >= max_chars:
            lines.append(current_line)
            current_line = char
        else:
            current_line += char
    if current_line:
        lines.append(current_line)
    
    # 计算文本框位置
    line_spacing = 1.3
    total_height = len(lines) * font_size * line_spacing
    y_start = (height - total_height) / 2
    
    # 绘制半透明黑底文本框
    box_left = 10
    box_right = width - 10
    box_top = max(0, y_start - font_size * 0.3)
    box_bottom = min(height, y_start + total_height + font_size * 0.3)
    draw.rectangle([box_left, box_top, box_right, box_bottom], 
                   fill=(0, 0, 0, 200))
    
    # 绘制每一行文字
    y = y_start
    for line in lines:
        bbox = draw.textbbox((0, 0), line, font=font)
        text_width = bbox[2] - bbox[0]
        x = (width - text_width) / 2
        draw.text((x, y), line, fill=font_color, font=font)
        y += font_size * line_spacing
    
    # 保存
    img.save(output_path, 'PNG')
    print(f'图像已保存到: {output_path}')

if __name__ == '__main__':
    text = sys.argv[1]
    output_path = sys.argv[2]
    generate_image(text, output_path)
