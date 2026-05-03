#!/usr/bin/env python3
import sys
import os
import subprocess
import tempfile

def generate_audio(text, output_path):
    try:
        print("Using macOS say command...")
        
        # Create temp file for text
        with tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False, encoding='utf-8') as f:
            f.write(text)
            temp_text_path = f.name
        
        # Generate aiff first
        temp_aiff = output_path.replace('.mp3', '.aiff')
        
        # Use say with file input (correct voice name is Tingting!)
        cmd = ['say', '-v', 'Tingting', '-f', temp_text_path, '-o', temp_aiff]
        result = subprocess.run(cmd, capture_output=True, text=True)
        
        if result.returncode != 0:
            print(f"say command error: {result.stderr}")
            # Try another voice (Meijia not Mei-Jia)
            cmd = ['say', '-v', 'Meijia', '-f', temp_text_path, '-o', temp_aiff]
            result = subprocess.run(cmd, capture_output=True, text=True)
            if result.returncode !=0:
                raise Exception("Both voices failed")
        
        # Convert to mp3 using ffmpeg (smaller and better compatibility)
        cmd_ffmpeg = [
            'ffmpeg', '-y', '-i', temp_aiff, 
            '-codec:a', 'libmp3lame', '-b:a', '192k',
            output_path
        ]
        
        result_ffmpeg = subprocess.run(cmd_ffmpeg, capture_output=True, text=True)
        if result_ffmpeg.returncode !=0:
            print(f"FFmpeg error: {result_ffmpeg.stderr}")
            # If ffmpeg fails, just rename aiff to mp3
            import shutil
            shutil.copy(temp_aiff, output_path)
        
        # Cleanup temp files
        if os.path.exists(temp_text_path):
            os.unlink(temp_text_path)
        if os.path.exists(temp_aiff) and os.path.exists(output_path):
            os.unlink(temp_aiff)
        
        print("Audio generated!")
        return True
        
    except Exception as e:
        print(f"Error: {e}")
        return False

if __name__ == "__main__":
    text = sys.argv[1]
    output_path = sys.argv[2]
    
    success = generate_audio(text, output_path)
    if not success:
        sys.exit(1)
