import json
import os
import re
import shutil
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import numpy as np
import pysbd
import soundfile as sf
import torch

# Đảm bảo eSpeak NG được nạp trên Windows
espeak_path = r"C:\Program Files\eSpeak NG"
if os.path.exists(espeak_path) and espeak_path not in os.environ.get("PATH", ""):
    os.environ["PATH"] += os.pathsep + espeak_path

# Chuẩn hóa TTS_HOME để tránh Coqui TTS (trainer.io) tự động nối thêm "\tts" gây lỗi nhân đôi đường dẫn
tts_home = os.environ.get("TTS_HOME")
if tts_home:
    clean_tts_home = tts_home.rstrip(r"\/")
    if os.path.basename(clean_tts_home).lower() == "tts":
        os.environ["TTS_HOME"] = os.path.dirname(clean_tts_home)
elif os.path.exists(r"D:\model\audio\tts"):
    os.environ["TTS_HOME"] = r"D:\model\audio"

from TTS.api import TTS

try:
    from vieneu import Vieneu
    HAS_VIENEU = True
except ImportError:
    HAS_VIENEU = False

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

AVAILABLE_MODELS = [
    {
        "name": "vieneu/v3-turbo",
        "description": "VieNeu-TTS v3 Turbo - 48kHz Tiếng Việt tự nhiên (25+ giọng: Ngọc Huyền, Hải Đăng, Mai Anh...)",
        "is_multi_speaker": True,
        "is_multi_lingual": False,
    },
    {
        "name": "tts_models/en/vctk/vits",
        "description": "109 giọng nam/nữ tiếng Anh (chất lượng cao)",
        "is_multi_speaker": True,
        "is_multi_lingual": False,
    },
    {
        "name": "tts_models/en/ljspeech/vits",
        "description": "Giọng nữ tiếng Anh đơn giọng (nhẹ, nhanh)",
        "is_multi_speaker": False,
        "is_multi_lingual": False,
    },
    {
        "name": "tts_models/en/ljspeech/fast_pitch",
        "description": "Mô hình FastPitch tiếng Anh",
        "is_multi_speaker": False,
        "is_multi_lingual": False,
    },
    {
        "name": "tts_models/multilingual/multi-dataset/your_tts",
        "description": "Mô hình đa ngôn ngữ, hỗ trợ Voice Cloning nhẹ",
        "is_multi_speaker": True,
        "is_multi_lingual": True,
    },
    {
        "name": "tts_models/multilingual/multi-dataset/xtts_v2",
        "description": "Mô hình XTTS v2 cao cấp nhất (16+ ngôn ngữ, Voice Cloning)",
        "is_multi_speaker": True,
        "is_multi_lingual": True,
    },
]


def format_time_srt(seconds: float) -> str:
    millis = int(round((seconds % 1) * 1000))
    if millis >= 1000:
        seconds += 1
        millis = 0
    total_seconds = int(seconds)
    secs = total_seconds % 60
    mins = (total_seconds // 60) % 60
    hours = total_seconds // 3600
    return f"{hours:02d}:{mins:02d}:{secs:02d},{millis:03d}"


def parse_srt_time(time_str: str) -> float:
    """Chuyển đổi chuỗi mốc thời gian SRT (HH:MM:SS,mmm) thành giây float."""
    parts = time_str.strip().replace(",", ".").split(":")
    if len(parts) == 3:
        try:
            return float(parts[0]) * 3600 + float(parts[1]) * 60 + float(parts[2])
        except ValueError:
            return 0.0
    return 0.0


def convert_wav_to_mp3(wav_path: str, mp3_path: str, bitrate: str = "128k") -> bool:
    """Nén file WAV thành MP3 bằng FFmpeg."""
    try:
        cmd = [
            "ffmpeg", "-y", "-i", str(wav_path),
            "-codec:a", "libmp3lame", "-b:a", bitrate,
            str(mp3_path)
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return res.returncode == 0
    except Exception as e:
        print(f"[FFmpeg Convert Error]: {e}")
        return False


def convert_mp3_to_wav(mp3_path: str, wav_path: str, sample_rate: int = 48000) -> bool:
    """Chuyển đổi MP3 sang WAV bằng FFmpeg."""
    try:
        cmd = [
            "ffmpeg", "-y", "-i", str(mp3_path),
            "-ar", str(sample_rate), "-ac", "1",
            str(wav_path)
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return res.returncode == 0
    except Exception as e:
        print(f"[FFmpeg Convert Error]: {e}")
        return False


def concat_mp3_files(mp3_paths: List[str], output_mp3_path: str) -> bool:
    """Ghép nhiều file MP3 thành một file MP3 duy nhất siêu nhanh qua FFmpeg Concat Demuxer."""
    if not mp3_paths:
        return False
    if len(mp3_paths) == 1:
        shutil.copy2(mp3_paths[0], output_mp3_path)
        return True

    parent_dir = Path(output_mp3_path).parent
    list_file = parent_dir / f"concat_{uuid.uuid4().hex[:8]}.txt"
    try:
        with open(list_file, "w", encoding="utf-8") as f:
            for p in mp3_paths:
                escaped = str(Path(p).resolve()).replace("'", "'\\''")
                f.write(f"file '{escaped}'\n")

        cmd = [
            "ffmpeg", "-y", "-f", "concat", "-safe", "0",
            "-i", str(list_file), "-c", "copy",
            str(output_mp3_path)
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return res.returncode == 0
    except Exception as e:
        print(f"[FFmpeg Concat Error]: {e}")
        return False
    finally:
        if list_file.exists():
            try:
                list_file.unlink()
            except Exception:
                pass


def get_audio_duration(file_path: str) -> float:
    """Lấy thời lượng âm thanh tính bằng giây từ file mp3 hoặc wav."""
    try:
        cmd = [
            "ffprobe", "-v", "error", "-show_entries",
            "format=duration", "-of", "default=noprint_wrappers=1:nokey=1",
            str(file_path)
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode == 0 and res.stdout.strip():
            return float(res.stdout.strip())
    except Exception:
        pass
    try:
        info = sf.info(file_path)
        return float(info.duration)
    except Exception:
        return 0.0


def group_sentences_into_chunks(sentences: List[str], chunk_size_words: int = 2500) -> List[List[str]]:
    """
    Chia danh sách câu thành các phân đoạn (chunks) dựa trên số từ ước lượng.
    Giữ nguyên ranh giới câu, không bao giờ ngắt dở câu.
    """
    chunks: List[List[str]] = []
    current_chunk: List[str] = []
    current_words = 0

    for sent in sentences:
        words_in_sent = len(sent.split())
        if current_words + words_in_sent > chunk_size_words and current_chunk:
            chunks.append(current_chunk)
            current_chunk = [sent]
            current_words = words_in_sent
        else:
            current_chunk.append(sent)
            current_words += words_in_sent

    if current_chunk:
        chunks.append(current_chunk)

    return chunks if chunks else [sentences]


class TTSEngine:
    def __init__(self):
        self.device = DEVICE
        self.loaded_models: Dict[str, Any] = {}
        print(f"[*] Khởi tạo TTS Engine trên thiết bị: {self.device.upper()}")

    def get_available_models(self) -> List[Dict[str, Any]]:
        result = []
        for m in AVAILABLE_MODELS:
            result.append({**m, "is_downloaded": m["name"] in self.loaded_models})
        return result

    def load_model(self, model_name: str):
        if model_name in self.loaded_models:
            return self.loaded_models[model_name]

        if model_name.startswith("vieneu"):
            if not HAS_VIENEU:
                raise ImportError("Thư viện vieneu chưa được cài đặt. Vui lòng cài đặt qua pip install vieneu.")
            print(f"[*] Nạp mô hình VieNeu-TTS ({model_name}) vào {self.device.upper()}...")
            vieneu = Vieneu(device=self.device)
            self.loaded_models[model_name] = vieneu
            print(f"[✓] Đã nạp thành công mô hình VieNeu-TTS")
            return vieneu

        print(f"[*] Nạp mô hình {model_name} vào {self.device.upper()}...")
        tts = TTS(model_name=model_name, progress_bar=False).to(self.device)
        self.loaded_models[model_name] = tts
        print(f"[✓] Đã nạp thành công mô hình {model_name}")
        return tts

    def get_speakers(self, model_name: str) -> List[str]:
        if model_name.startswith("vieneu"):
            engine_inst = self.load_model(model_name)
            preset_voices = engine_inst.list_preset_voices()
            return [voice_id for label, voice_id in preset_voices]

        tts = self.load_model(model_name)
        if not tts.is_multi_speaker or not tts.speakers:
            return []
        clean_speakers = [s.strip() for s in tts.speakers if s and s.strip()]
        return clean_speakers

    def split_sentences(self, text: str, language: str = "en") -> List[str]:
        lang_code = language.split("-")[0] if language else "en"
        if lang_code in ["vi", "vie"]:
            raw_sentences = re.split(r'(?<=[.!?…\n])\s+', text)
            sentences = [s.strip() for s in raw_sentences if s.strip()]
            return sentences if sentences else [text.strip()]

        try:
            seg = pysbd.Segmenter(language=lang_code, clean=False)
            sentences = seg.segment(text)
        except Exception:
            sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+', text) if s.strip()]
        return [s.strip() for s in sentences if s.strip()]

    def _synthesize_sentence_batch(
        self,
        sentences: List[str],
        model_name: str,
        speaker: Optional[str] = None,
        language: Optional[str] = None,
        pause_duration: float = 0.25,
        sentence_offset: int = 0,
        time_offset: float = 0.0,
        progress_callback: Optional[Callable[[int], None]] = None,
        is_cancelled: Optional[Callable[[], bool]] = None,
    ) -> Tuple[np.ndarray, List[str], int, float]:
        """
        Synthesizes a list of sentences into audio array and SRT lines.
        Returns: (audio_array, srt_lines, sample_rate, chunk_duration)
        """
        if model_name.startswith("vieneu"):
            vieneu = self.load_model(model_name)
            sample_rate = getattr(vieneu, "sample_rate", 48_000)
            voice = speaker.strip() if speaker and speaker.strip() else "Ngọc Huyền"
            if "—" in voice:
                voice = voice.split("—")[0].replace("⭐", "").strip()

            audio_segments = []
            srt_lines = []
            current_time = time_offset
            silence_padding = np.zeros(int(sample_rate * pause_duration), dtype=np.float32)

            for i, sentence in enumerate(sentences):
                if is_cancelled and is_cancelled():
                    raise InterruptedError("Tác vụ đã bị hủy bởi người dùng.")

                wav = vieneu.infer(sentence, voice=voice)
                wav_arr = np.array(wav, dtype=np.float32)

                duration = len(wav_arr) / sample_rate
                start_time = current_time
                end_time = start_time + duration

                seq_num = sentence_offset + i + 1
                srt_lines.append(f"{seq_num}")
                srt_lines.append(f"{format_time_srt(start_time)} --> {format_time_srt(end_time)}")
                srt_lines.append(sentence)
                srt_lines.append("")

                audio_segments.append(wav_arr)
                if i < len(sentences) - 1:
                    audio_segments.append(silence_padding)
                    current_time = end_time + pause_duration
                else:
                    current_time = end_time

                if progress_callback:
                    progress_callback(sentence_offset + i + 1)

            full_audio = np.concatenate(audio_segments) if audio_segments else np.zeros(0, dtype=np.float32)
            chunk_duration = current_time - time_offset
            return full_audio, srt_lines, sample_rate, chunk_duration

        # Standard Coqui TTS
        tts = self.load_model(model_name)
        sample_rate = tts.synthesizer.output_sample_rate
        kwargs = {}
        if tts.is_multi_speaker and speaker:
            kwargs["speaker"] = speaker
        if tts.is_multi_lingual and language:
            kwargs["language"] = language

        audio_segments = []
        srt_lines = []
        current_time = time_offset
        silence_padding = np.zeros(int(sample_rate * pause_duration), dtype=np.float32)

        for i, sentence in enumerate(sentences):
            if is_cancelled and is_cancelled():
                raise InterruptedError("Tác vụ đã bị hủy bởi người dùng.")

            wav = tts.tts(text=sentence, **kwargs)
            wav_arr = np.array(wav, dtype=np.float32)

            duration = len(wav_arr) / sample_rate
            start_time = current_time
            end_time = start_time + duration

            seq_num = sentence_offset + i + 1
            srt_lines.append(f"{seq_num}")
            srt_lines.append(f"{format_time_srt(start_time)} --> {format_time_srt(end_time)}")
            srt_lines.append(sentence)
            srt_lines.append("")

            audio_segments.append(wav_arr)
            if i < len(sentences) - 1:
                audio_segments.append(silence_padding)
                current_time = end_time + pause_duration
            else:
                current_time = end_time

            if progress_callback:
                progress_callback(sentence_offset + i + 1)

        full_audio = np.concatenate(audio_segments) if audio_segments else np.zeros(0, dtype=np.float32)
        chunk_duration = current_time - time_offset
        return full_audio, srt_lines, sample_rate, chunk_duration

    def synthesize_to_files(
        self,
        text: str,
        output_wav_path: str,
        output_srt_path: str,
        output_mp3_path: Optional[str] = None,
        model_name: str = "vieneu/v3-turbo",
        speaker: Optional[str] = None,
        language: Optional[str] = None,
        pause_duration: float = 0.25,
        enable_chunking: bool = False,
        chunk_size_words: int = 2500,
        task_id: Optional[str] = None,
        progress_callback: Optional[Callable[[int, int, int, int], None]] = None,
        is_cancelled: Optional[Callable[[], bool]] = None,
    ) -> Tuple[float, List[Dict[str, Any]]]:
        """
        Hàm chính điều phối TTS:
        1. Nếu enable_chunking=True: Tự động chia nhỏ theo chunk, render từng phần ra MP3 checkpoint, rồi ghép lại bằng FFmpeg.
        2. Nếu enable_chunking=False: Render toàn bộ một mạch, sau đó convert sang MP3.
        Trả về: (total_duration, chunks_info_list)
        """
        sentences = self.split_sentences(text, language="vi" if model_name.startswith("vieneu") else (language or "en"))
        if not sentences:
            sentences = [text.strip()]

        total_sentences = len(sentences)
        chunks_info: List[Dict[str, Any]] = []

        # Nếu không bật chunking hoặc tổng số câu quá ngắn (dưới 1.500 từ)
        total_words = sum(len(s.split()) for s in sentences)
        if not enable_chunking or total_words < 1200:
            def single_progress(cur: int):
                if progress_callback:
                    progress_callback(cur, total_sentences, 1, 1)

            audio_arr, srt_lines, sample_rate, duration = self._synthesize_sentence_batch(
                sentences=sentences,
                model_name=model_name,
                speaker=speaker,
                language=language,
                pause_duration=pause_duration,
                sentence_offset=0,
                time_offset=0.0,
                progress_callback=single_progress,
                is_cancelled=is_cancelled,
            )

            # Lưu WAV
            sf.write(output_wav_path, audio_arr, sample_rate)

            # Lưu SRT
            with open(output_srt_path, "w", encoding="utf-8") as f:
                f.write("\n".join(srt_lines))

            # Convert sang MP3 nếu có đường dẫn MP3
            if output_mp3_path:
                convert_wav_to_mp3(output_wav_path, output_mp3_path)

            chunks_info.append({
                "chunk_index": 1,
                "sentences_count": total_sentences,
                "duration_seconds": round(duration, 2),
                "status": "completed",
            })
            return duration, chunks_info

        # --- CHUNKING PIPELINE VỚI CHECKPOINT & MP3 AUTO-CONCAT ---
        chunk_groups = group_sentences_into_chunks(sentences, chunk_size_words=chunk_size_words)
        total_chunks = len(chunk_groups)
        print(f"[*] Kịch bản {total_words} từ ({total_sentences} câu) được chia thành {total_chunks} phân đoạn (chunks).")

        chunks_dir = Path(output_wav_path).parent / f"{task_id or 'tts'}_chunks"
        chunks_dir.mkdir(parents=True, exist_ok=True)

        chunk_mp3_files: List[str] = []
        master_srt_lines: List[str] = []
        cumulative_time = 0.0
        sentences_processed = 0

        for c_idx, chunk_sentences in enumerate(chunk_groups):
            if is_cancelled and is_cancelled():
                raise InterruptedError("Tác vụ đã bị hủy bởi người dùng.")

            chunk_num = c_idx + 1
            chunk_wav = chunks_dir / f"chunk_{chunk_num}.wav"
            chunk_mp3 = chunks_dir / f"chunk_{chunk_num}.mp3"
            chunk_srt = chunks_dir / f"chunk_{chunk_num}.srt"
            chunk_meta = chunks_dir / f"chunk_{chunk_num}.json"

            chunk_duration = 0.0

            # 1. Checkpoint verification: Bỏ qua nếu chunk này đã render hoàn tất trước đó
            if chunk_mp3.exists() and chunk_mp3.stat().st_size > 1000 and chunk_srt.exists() and chunk_meta.exists():
                try:
                    with open(chunk_meta, "r", encoding="utf-8") as mf:
                        meta_data = json.load(mf)
                        chunk_duration = meta_data.get("duration", 0.0)

                    # Đọc nội dung SRT đã lưu
                    with open(chunk_srt, "r", encoding="utf-8") as sf_file:
                        saved_srt = sf_file.read()
                        if saved_srt.strip():
                            master_srt_lines.append(saved_srt.strip())

                    cumulative_time += chunk_duration
                    sentences_processed += len(chunk_sentences)
                    chunk_mp3_files.append(str(chunk_mp3))

                    chunks_info.append({
                        "chunk_index": chunk_num,
                        "sentences_count": len(chunk_sentences),
                        "duration_seconds": round(chunk_duration, 2),
                        "status": "cached",
                    })

                    if progress_callback:
                        progress_callback(sentences_processed, total_sentences, chunk_num, total_chunks)

                    print(f"[✓] Phân đoạn {chunk_num}/{total_chunks} đã có sẵn (checkpoint), bỏ qua render.")
                    continue
                except Exception as ex:
                    print(f"[!] Lỗi đọc checkpoint chunk {chunk_num}, sẽ render lại: {ex}")

            # 2. Render phân đoạn mới
            def chunk_progress(cur_total: int):
                if progress_callback:
                    progress_callback(cur_total, total_sentences, chunk_num, total_chunks)

            c_audio_arr, c_srt_lines, sample_rate, c_duration = self._synthesize_sentence_batch(
                sentences=chunk_sentences,
                model_name=model_name,
                speaker=speaker,
                language=language,
                pause_duration=pause_duration,
                sentence_offset=sentences_processed,
                time_offset=cumulative_time,
                progress_callback=chunk_progress,
                is_cancelled=is_cancelled,
            )

            # Lưu WAV tạm cho chunk
            sf.write(str(chunk_wav), c_audio_arr, sample_rate)

            # Nén WAV thành MP3 cho chunk
            convert_wav_to_mp3(str(chunk_wav), str(chunk_mp3))

            # Xóa file WAV tạm của chunk để tiết kiệm ổ đĩa
            try:
                chunk_wav.unlink(missing_ok=True)
            except Exception:
                pass

            # Lưu SRT của chunk
            chunk_srt_text = "\n".join(c_srt_lines)
            with open(chunk_srt, "w", encoding="utf-8") as csf:
                csf.write(chunk_srt_text)

            # Lưu metadata của chunk
            with open(chunk_meta, "w", encoding="utf-8") as cmf:
                json.dump({"chunk": chunk_num, "duration": c_duration, "sentences": len(chunk_sentences)}, cmf)

            if chunk_srt_text.strip():
                master_srt_lines.append(chunk_srt_text.strip())

            cumulative_time += c_duration
            sentences_processed += len(chunk_sentences)
            chunk_mp3_files.append(str(chunk_mp3))

            chunks_info.append({
                "chunk_index": chunk_num,
                "sentences_count": len(chunk_sentences),
                "duration_seconds": round(c_duration, 2),
                "status": "completed",
            })

            if progress_callback:
                progress_callback(sentences_processed, total_sentences, chunk_num, total_chunks)

        # 3. Ghép tất cả các chunk MP3 thành file master MP3 duy nhất
        final_mp3 = output_mp3_path if output_mp3_path else str(Path(output_wav_path).with_suffix(".mp3"))
        print(f"[*] Đang ghép nối {len(chunk_mp3_files)} phân đoạn MP3 thành file tổng...")
        concat_mp3_files(chunk_mp3_files, final_mp3)

        # Tạo file WAV từ MP3 tổng để tương thích ngược với các chức năng yêu cầu WAV
        if output_wav_path:
            convert_mp3_to_wav(final_mp3, output_wav_path)

        # Lưu master SRT
        with open(output_srt_path, "w", encoding="utf-8") as msf:
            msf.write("\n\n".join(master_srt_lines))

        print(f"[✓] Đã tạo thành công Audio ({round(cumulative_time, 1)}s) & SRT cho toàn bộ {total_chunks} phân đoạn.")
        return cumulative_time, chunks_info


engine = TTSEngine()
