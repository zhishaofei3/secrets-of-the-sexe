import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMP_DIR = path.join(__dirname, 'temp');
const OUTPUT_DIR = path.join(__dirname, 'output');

if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

function splitSentences(text) {
  const sentences = text
    .split(/[。！？.!?\n]+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
  return sentences;
}

function getAudioDuration(audioPath) {
  return new Promise((resolve, reject) => {
    const cmd = `ffprobe -v error -select_streams a:0 -show_entries stream=duration -of csv=p=0 "${audioPath}"`;
    exec(cmd, (err, stdout, stderr) => {
      if (err) {
        console.warn('获取音频时长失败，使用默认值 3 秒');
        resolve(3);
      } else {
        const duration = parseFloat(stdout.trim());
        if (isNaN(duration) || duration < 0.5) {
          console.warn('音频时长解析失败，使用默认值 3 秒');
          resolve(3);
        } else {
          resolve(duration);
        }
      }
    });
  });
}

function generateAudioWithPython(text, outputPath) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'generate_audio.py');
    
    const textPath = path.join(TEMP_DIR, `audio_text_${Date.now()}.txt`);
    fs.writeFileSync(textPath, text);
    
    const cmd = `python3 "${scriptPath}" "$(cat "${textPath}")" "${outputPath}"`;
    
    console.log('Generating audio...');
    
    exec(cmd, (err, stdout, stderr) => {
      fs.unlinkSync(textPath);
      
      if (err) {
        console.error('Audio generation error:', stderr);
        reject(err);
      } else {
        resolve(outputPath);
      }
    });
  });
}

function generateImage(text, outputPath) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'generate_image.py');
    
    const textPath = path.join(TEMP_DIR, `image_text_${Date.now()}.txt`);
    fs.writeFileSync(textPath, text);
    
    const cmd = `python3 "${scriptPath}" "$(cat "${textPath}")" "${outputPath}"`;
    
    exec(cmd, (err, stdout, stderr) => {
      fs.unlinkSync(textPath);
      
      if (err) {
        console.error('Python error:', stderr);
        reject(err);
      } else {
        resolve(outputPath);
      }
    });
  });
}

function mergeAudios(audioPaths, outputPath) {
  return new Promise((resolve, reject) => {
    const listFile = path.join(TEMP_DIR, 'audio-concat-list.txt');
    const listContent = audioPaths.map(p => `file '${p.replace(/'/g, "\\'")}'`).join('\n');
    fs.writeFileSync(listFile, listContent);
    
    const cmd = `ffmpeg -y -f concat -safe 0 -i "${listFile}" -c:a aac -b:a 192k "${outputPath}"`;
    
    exec(cmd, (err, stdout, stderr) => {
      fs.unlinkSync(listFile);
      if (err) {
        console.error('音频合并错误:', stderr);
        reject(err);
      } else {
        resolve(outputPath);
      }
    });
  });
}

function createContinuousVideo(testMp4Path, audioPath, overlays, outputPath) {
  return new Promise((resolve, reject) => {
    let filterParts = [];
    let inputs = ['-i', testMp4Path, '-i', audioPath];
    let lastOutput = '[0:v]';
    
    for (let i = 0; i < overlays.length; i++) {
      const overlay = overlays[i];
      inputs.push('-i', overlay.imagePath);
      const inputIndex = i + 2;
      const start = overlay.start.toFixed(2);
      const end = overlay.end.toFixed(2);
      const outputLabel = i < overlays.length - 1 ? `[v${i}]` : '';
      
      filterParts.push(`${lastOutput}[${inputIndex}:v]overlay=0:0:enable='between(t,${start},${end})'${outputLabel}`);
      
      if (i < overlays.length - 1) {
        filterParts.push(';');
        lastOutput = `[v${i}]`;
      }
    }
    
    const filterComplex = filterParts.join('');
    
    const cmd = `ffmpeg -y -stream_loop -1 ${inputs.map(p => `"${p}"`).join(' ')} -filter_complex "${filterComplex}" -map 1:a -t ${overlays[overlays.length - 1].end.toFixed(2)} -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest "${outputPath}"`;
    
    console.log('生成完整连续视频...');
    console.log('滤镜:', filterComplex);
    
    exec(cmd, (err, stdout, stderr) => {
      if (err) {
        console.error('FFmpeg 完整视频生成错误:', stderr);
        reject(err);
      } else {
        resolve(outputPath);
      }
    });
  });
}

function cleanupTempFiles() {
  if (fs.existsSync(TEMP_DIR)) {
    const files = fs.readdirSync(TEMP_DIR);
    files.forEach(file => {
      const filePath = path.join(TEMP_DIR, file);
      fs.unlinkSync(filePath);
    });
  }
}

async function generateVideo(text, outputFilename = 'output.mp4') {
  try {
    console.log('开始处理...');
    cleanupTempFiles();

    const sentences = splitSentences(text);
    console.log(`共 ${sentences.length} 句`);

    const audioPaths = [];
    const imagePaths = [];
    const durations = [];
    
    let currentTime = 0;
    
    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      console.log(`处理第 ${i + 1}/${sentences.length} 句: ${sentence.substring(0, 30)}...`);
      
      const audioPath = path.join(TEMP_DIR, `audio-${i}.mp3`);
      await generateAudioWithPython(sentence, audioPath);
      audioPaths.push(audioPath);
      
      const duration = await getAudioDuration(audioPath);
      durations.push(duration);
      console.log('  音频时长:', duration.toFixed(2), '秒');
      
      const imagePath = path.join(TEMP_DIR, `image-${i}.png`);
      await generateImage(sentence, imagePath);
      imagePaths.push(imagePath);
    }
    
    // 构建时间轴
    const overlays = [];
    currentTime = 0;
    for (let i = 0; i < sentences.length; i++) {
      overlays.push({
        imagePath: imagePaths[i],
        start: currentTime,
        end: currentTime + durations[i]
      });
      currentTime += durations[i];
    }
    
    // 合并音频
    console.log('合并音频...');
    const mergedAudioPath = path.join(TEMP_DIR, 'merged-audio.m4a');
    await mergeAudios(audioPaths, mergedAudioPath);
    
    // 生成最终视频
    const testMp4Path = path.join(__dirname, 'test.mp4');
    const outputPath = path.join(OUTPUT_DIR, outputFilename);
    
    await createContinuousVideo(testMp4Path, mergedAudioPath, overlays, outputPath);

    console.log(`视频已生成: ${outputPath}`);
    return outputPath;
  } catch (error) {
    console.error('生成视频时出错:', error);
    throw error;
  }
}

const sampleText = `性爱健康科普知识。
性健康是身心健康的重要组成部分。
了解性知识有助于建立健康的亲密关系。
沟通是美好性关系的基础。`;

generateVideo(sampleText, 'sex-education.mp4').catch(console.error);

export { generateVideo, splitSentences };
