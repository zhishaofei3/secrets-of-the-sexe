import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/videos', express.static(__dirname));
app.use('/download', express.static(path.join(__dirname, 'output')));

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

function generateImage(text, outputPath, settings) {
    return new Promise((resolve, reject) => {
        const scriptPath = path.join(__dirname, 'generate_image_config.py');
        const config = {
            text,
            outputPath,
            width: 352,
            height: 288,
            fontSize: settings.fontSize || 20,
            boxWidth: settings.boxWidth || 300,
            boxHeight: settings.boxHeight || 80,
            positionX: settings.positionX || 26,
            positionY: settings.positionY || 104
        };
        
        const configPath = path.join(TEMP_DIR, `config_${Date.now()}.json`);
        fs.writeFileSync(configPath, JSON.stringify(config));
        
        const cmd = `python3 "${scriptPath}" "${configPath}"`;
        
        exec(cmd, (err, stdout, stderr) => {
            fs.unlinkSync(configPath);
            
            if (err) {
                console.error('Image generation error:', stderr);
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

async function generateVideoFromSettings(settings) {
    const outputFilename = `output_${Date.now()}.mp4`;
    const outputPath = path.join(OUTPUT_DIR, outputFilename);
    
    console.log('开始处理...');
    
    const sentences = splitSentences(settings.textContent);
    console.log(`共 ${sentences.length} 句`);
    
    const audioPaths = [];
    const imagePaths = [];
    const durations = [];
    
    for (let i = 0; i < sentences.length; i++) {
        const sentence = sentences[i];
        console.log(`处理第 ${i + 1}/${sentences.length} 句: ${sentence.substring(0, 30)}...`);
        
        const audioPath = path.join(TEMP_DIR, `audio_${Date.now()}_${i}.mp3`);
        await generateAudioWithPython(sentence, audioPath);
        audioPaths.push(audioPath);
        
        const duration = await getAudioDuration(audioPath);
        durations.push(duration);
        console.log('  音频时长:', duration.toFixed(2), '秒');
        
        const imagePath = path.join(TEMP_DIR, `image_${Date.now()}_${i}.png`);
        await generateImage(sentence, imagePath, settings);
        imagePaths.push(imagePath);
    }
    
    const overlays = [];
    let currentTime = 0;
    for (let i = 0; i < sentences.length; i++) {
        overlays.push({
            imagePath: imagePaths[i],
            start: currentTime,
            end: currentTime + durations[i]
        });
        currentTime += durations[i];
    }
    
    console.log('合并音频...');
    const mergedAudioPath = path.join(TEMP_DIR, `merged_${Date.now()}.m4a`);
    await mergeAudios(audioPaths, mergedAudioPath);
    
    const testMp4Path = path.join(__dirname, settings.backgroundVideo || 'test.mp4');
    await createContinuousVideo(testMp4Path, mergedAudioPath, overlays, outputPath);
    
    console.log(`视频已生成: ${outputPath}`);
    
    audioPaths.forEach(p => fs.existsSync(p) && fs.unlinkSync(p));
    imagePaths.forEach(p => fs.existsSync(p) && fs.unlinkSync(p));
    fs.existsSync(mergedAudioPath) && fs.unlinkSync(mergedAudioPath);
    
    return outputFilename;
}

app.post('/generate', async (req, res) => {
    try {
        const settings = req.body;
        const filename = await generateVideoFromSettings(settings);
        res.json({ success: true, filename });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: error.message });
    }
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public/index.html'));
});

app.listen(PORT, () => {
    console.log(`🚀 服务器已启动: http://localhost:${PORT}`);
    console.log(`📁 访问该地址即可使用视频生成器！`);
});
